import {
  bookingEligibility,
  canBookCompanion,
  hasConfiguredCompanionHourlyRate,
  hasCurrentUnifiedAcceptance,
  maximumCompanionActivityCategories,
  validateActivityCategories,
  validateCompanionHourlyRateCentavos,
} from '@lets-be-friends/shared'
import { paginationOptsValidator } from 'convex/server'
import { mutation, query } from './_generated/server'
import type { Doc } from './_generated/dataModel'
import { ConvexError, v } from 'convex/values'
import { getViewer, requireViewer, writeAudit } from './lib'
import { hasCurrentIdentityApproval, isIdentityVerificationReason } from './identityVerification'
import { findNearbyCompanionLocations, syncCompanionLocation } from './companionLocations'
import { isHiddenByPreference, requireNotBlocked } from './safety'
import { validateWeeklyAvailabilityOrThrow, weeklyAvailabilityValidator } from './availabilityRules'

const nearbyRadiusOptions = [5, 10, 25, 50, 100] as const
const MAX_EXPLORE_PAGE_SIZE = 50

export const listExploreDirectory = query({
  // Mobile-compatible array shape. Bounded to one page so directory reads
  // never scan every user. Web Explore uses listExploreDirectoryPage and web
  // header search uses searchDirectory.
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx)
    const users = await ctx.db.query('users').take(MAX_EXPLORE_PAGE_SIZE)
    const visibleUsers = []
    for (const user of users) {
      const entry = await buildDirectoryEntry(ctx, viewer, user)
      if (entry) visibleUsers.push(entry)
    }
    return visibleUsers.sort((a, b) => a.displayName.localeCompare(b.displayName))
  },
})

export const listExploreDirectoryPage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    if (!Number.isSafeInteger(args.paginationOpts.numItems) || args.paginationOpts.numItems < 1 || args.paginationOpts.numItems > MAX_EXPLORE_PAGE_SIZE) {
      throw new ConvexError(`Explore pages can include 1 to ${MAX_EXPLORE_PAGE_SIZE} people`)
    }
    const viewer = await getViewer(ctx)
    // Ordered by the display-name index so accumulated pages keep a stable
    // global alphabetical order. No in-memory resorting here: resorting a
    // single page would break the global order across cursors.
    const result = await ctx.db.query('users')
      .withIndex('by_display_name')
      .order('asc')
      .paginate(args.paginationOpts)
    const visibleUsers = []

    for (const user of result.page) {
      const entry = await buildDirectoryEntry(ctx, viewer, user)
      if (entry) visibleUsers.push(entry)
    }

    return {
      ...result,
      page: visibleUsers,
    }
  },
})

const MAX_HEADER_SEARCH_RESULTS = 6
const MAX_HEADER_SEARCH_TERM = 24

export const searchDirectory = query({
  args: { search: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const limit = Math.min(Math.max(Math.floor(args.limit ?? MAX_HEADER_SEARCH_RESULTS), 1), MAX_HEADER_SEARCH_RESULTS)
    const term = args.search.trim().toLowerCase().replace(/^@+/, '')
    if (!term || term.length > MAX_HEADER_SEARCH_TERM) return []
    const viewer = await getViewer(ctx)
    const [usernameMatches, displayNameMatches] = await Promise.all([
      ctx.db.query('users')
        .withIndex('by_username', (q) => q.gte('username', term).lt('username', `${term}\uffff`))
        .take(limit * 2),
      ctx.db.query('users')
        .withSearchIndex('search_display_name', (q) => q.search('displayName', term))
        .take(limit * 2),
    ])
    const seen = new Set<string>()
    const visibleUsers = []
    for (const user of [...usernameMatches, ...displayNameMatches]) {
      const key = String(user._id)
      if (seen.has(key)) continue
      seen.add(key)
      const entry = await buildDirectoryEntry(ctx, viewer, user)
      if (entry) visibleUsers.push(entry)
      if (visibleUsers.length >= limit) break
    }
    return visibleUsers.sort((a, b) => a.displayName.localeCompare(b.displayName))
  },
})

async function buildDirectoryEntry(ctx: any, viewer: Doc<'users'> | null, user: Doc<'users'>) {
      if (user.suspended) return null
      if (viewer && viewer._id !== user._id && await isHiddenByPreference(ctx, viewer._id, user._id)) return null

      const companion = await ctx.db
        .query('companionProfiles')
        .withIndex('by_user', (q: any) => q.eq('userId', user._id))
        .first()
      const isLiveCompanion = companion?.status === 'approved' && hasCurrentIdentityApproval(user)
      const [profileImage, followedUser] = await Promise.all([
        profileImageUrl(ctx, user),
        viewer ? ctx.db.query('follows').withIndex('by_pair', (q: any) => q.eq('followerId', viewer._id).eq('followingId', user._id)).first() : null,
      ])

      return isLiveCompanion ? {
        ...publicCompanionProfile(companion),
        _id: companion._id,
        userId: user._id,
        kind: 'companion' as const,
        username: user.username,
        displayName: user.displayName,
        profileImageUrl: profileImage,
        bio: user.bio,
        bookable: hasConfiguredCompanionHourlyRate(companion.hourlyRateCentavos),
        verified: true,
        viewerCanBook: canBookCompanion(viewer ? String(viewer._id) : null, String(user._id)),
        viewerBookingEligibility: bookingEligibility(
          viewer ? String(viewer._id) : null,
          viewer?.verificationStatus,
          String(user._id),
          viewer ? hasCurrentIdentityApproval(viewer) : false,
        ),
        following: Boolean(followedUser),
      } : {
        _id: user._id,
        userId: user._id,
        kind: 'member' as const,
        username: user.username,
        displayName: user.displayName,
        profileImageUrl: profileImage,
        bio: user.bio,
        intro: user.bio ?? 'A member of the Let\'s Be Friends community.',
        city: 'Member',
        mode: 'online' as const,
        strengths: [],
        categories: user.onboardingCategories ?? [],
        rating: 0,
        reviewCount: 0,
        bookable: false,
        verified: hasCurrentIdentityApproval(user),
        viewerCanBook: false,
        viewerBookingEligibility: viewer?._id === user._id ? 'own_profile' as const : undefined,
        following: Boolean(followedUser),
      }
}

export const listApproved = query({
  args: {
    latitude: v.optional(v.number()),
    longitude: v.optional(v.number()),
    radiusKm: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const origin = validateNearbyOrigin(args)
    const viewer = await getViewer(ctx)
    const radiusKm = args.radiusKm ?? 25
    const withDistance = origin
      ? await indexedNearbyCompanions(ctx, origin, radiusKm)
      : (await ctx.db.query('companionProfiles').withIndex('by_status', (q) => q.eq('status', 'approved')).collect())
          .map((companion) => ({ companion, distanceKm: undefined }))

    withDistance
      .sort((a, b) => {
        if (!origin) return b.companion.rating - a.companion.rating
        if (a.companion.mode === 'online' && b.companion.mode !== 'online') return 1
        if (b.companion.mode === 'online' && a.companion.mode !== 'online') return -1
        return (a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY)
      })

    const results = await Promise.all(withDistance.map(async ({ companion, distanceKm }) => {
      const user = await ctx.db.get(companion.userId)
      if (!user || user.suspended || !hasCurrentIdentityApproval(user)) return null
      if (viewer && viewer._id !== user._id && await isHiddenByPreference(ctx, viewer._id, user._id)) return null
      const [profileImage, savedProfile, followedUser] = await Promise.all([
        profileImageUrl(ctx, user),
        viewer ? ctx.db.query('savedProfiles').withIndex('by_pair', (q) => q.eq('userId', viewer._id).eq('companionProfileId', companion._id)).first() : null,
        viewer ? ctx.db.query('follows').withIndex('by_pair', (q) => q.eq('followerId', viewer._id).eq('followingId', companion.userId)).first() : null,
      ])
      return {
        ...publicCompanionProfile(companion),
        username: user.username,
        displayName: user.displayName,
        profileImageUrl: profileImage,
        bio: user.bio,
        distanceKm: typeof distanceKm === 'number' ? Math.round(distanceKm * 10) / 10 : undefined,
        latitude: typeof companion.approximateLatitude === 'number' ? roundCoordinate(companion.approximateLatitude) : undefined,
        longitude: typeof companion.approximateLongitude === 'number' ? roundCoordinate(companion.approximateLongitude) : undefined,
        _id: companion._id,
        bookable: hasConfiguredCompanionHourlyRate(companion.hourlyRateCentavos),
        viewerCanBook: canBookCompanion(viewer ? String(viewer._id) : null, String(companion.userId)),
        viewerBookingEligibility: bookingEligibility(
          viewer ? String(viewer._id) : null,
          viewer?.verificationStatus,
          String(companion.userId),
          viewer ? hasCurrentIdentityApproval(viewer) : false,
        ),
        saved: Boolean(savedProfile),
        following: Boolean(followedUser),
      }
    }))
    return results.filter((companion) => companion !== null)
  },
})

export const getPublic = query({
  args: { companionProfileId: v.id('companionProfiles') },
  handler: async (ctx, args) => {
    const viewer = await getViewer(ctx)
    const companion = await ctx.db.get(args.companionProfileId)
    if (!companion || companion.status !== 'approved') return null
    const user = await ctx.db.get(companion.userId)
    if (!user || user.suspended || !hasCurrentIdentityApproval(user)) return null
    if (viewer && viewer._id !== user._id && await isHiddenByPreference(ctx, viewer._id, user._id)) return null
    return {
      ...publicCompanionProfile(companion),
      username: user.username,
      displayName: user.displayName,
      firstName: user.firstName ?? user.displayName,
      profileImageUrl: await profileImageUrl(ctx, user),
      bio: user.bio,
      thingsToKnow: user.thingsToKnow,
      bookable: hasConfiguredCompanionHourlyRate(companion.hourlyRateCentavos),
      viewerCanBook: canBookCompanion(viewer ? String(viewer._id) : null, String(companion.userId)),
      viewerBookingEligibility: bookingEligibility(
        viewer ? String(viewer._id) : null,
        viewer?.verificationStatus,
        String(companion.userId),
        viewer ? hasCurrentIdentityApproval(viewer) : false,
      ),
      saved: viewer ? Boolean(await ctx.db.query('savedProfiles').withIndex('by_pair', (q) => q.eq('userId', viewer._id).eq('companionProfileId', companion._id)).first()) : false,
      following: viewer ? Boolean(await ctx.db.query('follows').withIndex('by_pair', (q) => q.eq('followerId', viewer._id).eq('followingId', companion.userId)).first()) : false,
    }
  },
})

export const bookingAvailability = query({
  // Explains why a Companion cannot take a new booking. It only separates the
  // one state this product already discloses publicly ("Not identity checked"
  // on a member profile) from generic unavailability, so suspension, blocks,
  // and removals stay private behind the same answer.
  args: { companionProfileId: v.id('companionProfiles') },
  handler: async (ctx, args) => {
    const companion = await ctx.db.get(args.companionProfileId)
    if (!companion || companion.status !== 'approved') return 'unavailable' as const
    const viewer = await getViewer(ctx)
    if (viewer && viewer._id !== companion.userId && await isHiddenByPreference(ctx, viewer._id, companion.userId)) {
      return 'unavailable' as const
    }
    const owner = await ctx.db.get(companion.userId)
    if (!owner || owner.suspended) return 'unavailable' as const
    if (!hasCurrentIdentityApproval(owner)) return 'not_verified' as const
    if (!hasConfiguredCompanionHourlyRate(companion.hourlyRateCentavos)) return 'no_listed_rate' as const
    return 'available' as const
  },
})

export const toggleSaveProfile = mutation({
  args: { companionProfileId: v.id('companionProfiles') },
  handler: async (ctx, args) => {
    const viewer = await requireViewer(ctx)
    const companion = await ctx.db.get(args.companionProfileId)
    if (!companion || companion.status !== 'approved') throw new ConvexError('Profile is not available')
    await requireNotBlocked(ctx, viewer._id, companion.userId)
    const existing = await ctx.db.query('savedProfiles').withIndex('by_pair', (q) => q.eq('userId', viewer._id).eq('companionProfileId', args.companionProfileId)).first()
    if (existing) {
      await ctx.db.delete(existing._id)
      await writeAudit(ctx, { actorUserId: viewer._id, action: 'profile.unsaved', targetType: 'companionProfile', targetId: String(args.companionProfileId) })
      return false
    }
    await ctx.db.insert('savedProfiles', { userId: viewer._id, companionProfileId: args.companionProfileId, createdAt: Date.now() })
    await writeAudit(ctx, { actorUserId: viewer._id, action: 'profile.saved', targetType: 'companionProfile', targetId: String(args.companionProfileId) })
    return true
  },
})

export const myApplication = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx)
    if (!viewer) return null
    const companion = await ctx.db.query('companionProfiles').withIndex('by_user', (q) => q.eq('userId', viewer._id)).first()
    if (!companion) return null
    const identityRequests = await ctx.db.query('verificationRequests').withIndex('by_user', (q) => q.eq('userId', viewer._id)).collect()
    const identityVerification = identityRequests
      .filter((request) => isIdentityVerificationReason(request.reason))
      .sort((a, b) => {
        if (a.isCurrent === true && b.isCurrent !== true) return -1
        if (b.isCurrent === true && a.isCurrent !== true) return 1
        return b.updatedAt - a.updatedAt
      })[0]
    return {
      ...companion,
      displayName: viewer.displayName,
      profileImageUrl: await profileImageUrl(ctx, viewer),
      bio: viewer.bio,
      identityEligible: hasCurrentIdentityApproval(viewer),
      identityVerification: identityVerification ? {
        _id: identityVerification._id,
        personaStatus: identityVerification.personaStatus,
        personaDecision: identityVerification.personaDecision ?? 'unknown',
        adminStatus: identityVerification.adminStatus,
      } : null,
    }
  },
})

const BIO_MAX_LENGTH = 500
const THINGS_TO_KNOW_MAX_LENGTH = 500
const INTRO_MAX_LENGTH = 500
const EARNING_MOTIVATION_MAX_LENGTH = 1000

export const submitApplication = mutation({
  args: {
    intro: v.string(),
    city: v.string(),
    strengths: v.array(v.string()),
    categories: v.array(v.string()),
    boundaries: v.array(v.string()),
    mode: v.union(v.literal('online'), v.literal('in_person'), v.literal('both')),
    hourlyRateCentavos: v.number(),
    applicationNote: v.optional(v.string()),
    bio: v.optional(v.string()),
    thingsToKnow: v.optional(v.string()),
    earningMotivation: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const viewer = await requireViewer(ctx)
    const now = Date.now()
    validateCompanionHourlyRateCentavos(args.hourlyRateCentavos)
    const categoryResult = validateActivityCategories(args.categories, maximumCompanionActivityCategories)
    if (!categoryResult.ok) throw new ConvexError(categoryResult.message)
    const bio = args.bio?.trim() ? args.bio.trim() : undefined
    if (bio !== undefined && bio.length > BIO_MAX_LENGTH) {
      throw new ConvexError(`Tell me about yourself must be ${BIO_MAX_LENGTH} characters or fewer`)
    }
    const thingsToKnow = args.thingsToKnow?.trim() ? args.thingsToKnow.trim() : undefined
    if (thingsToKnow !== undefined && thingsToKnow.length > THINGS_TO_KNOW_MAX_LENGTH) {
      throw new ConvexError(`Things you should know about me must be ${THINGS_TO_KNOW_MAX_LENGTH} characters or fewer`)
    }
    const earningMotivation = args.earningMotivation?.trim() ? args.earningMotivation.trim() : undefined
    if (earningMotivation !== undefined && earningMotivation.length > EARNING_MOTIVATION_MAX_LENGTH) {
      throw new ConvexError(`Earning motivation must be ${EARNING_MOTIVATION_MAX_LENGTH} characters or fewer`)
    }
    const intro = args.intro.trim()
    if (intro.length === 0) throw new ConvexError('Add what work or skills you could share')
    if (intro.length > INTRO_MAX_LENGTH) throw new ConvexError(`Your work or skills note must be ${INTRO_MAX_LENGTH} characters or fewer`)
    const existing = await ctx.db.query('companionProfiles').withIndex('by_user', (q) => q.eq('userId', viewer._id)).first()
    const sourceLatitude = viewer.approximateLatitude ?? existing?.approximateLatitude
    const sourceLongitude = viewer.approximateLongitude ?? existing?.approximateLongitude
    validateCoordinatePair(sourceLatitude, sourceLongitude)
    if (typeof sourceLatitude !== 'number' || typeof sourceLongitude !== 'number') {
      throw new ConvexError('Complete onboarding with an approximate location before applying as a Companion')
    }
    if (!hasCurrentUnifiedAcceptance(viewer)) {
      throw new ConvexError('Accept the current location consent, Terms, Privacy Policy, and identity terms before applying as a Companion')
    }
    const { bio: _bio, thingsToKnow: _thingsToKnow, ...applicationArgs } = args
    // New Companion profiles skip profile review. Identity and safety review is
    // the only review step, and discovery stays hidden until identity is approved.
    const patch = {
      ...applicationArgs,
      intro,
      earningMotivation,
      categories: categoryResult.value,
      displayName: viewer.displayName,
      approximateArea: undefined,
      approximateLatitude: roundCoordinate(sourceLatitude),
      approximateLongitude: roundCoordinate(sourceLongitude),
      status: 'approved' as const,
      rating: existing?.rating ?? 0,
      reviewCount: existing?.reviewCount ?? 0,
      updatedAt: now,
    }
    if (args.bio !== undefined && bio !== viewer.bio) {
      await ctx.db.patch(viewer._id, { bio, updatedAt: now })
    }
    if (args.thingsToKnow !== undefined && thingsToKnow !== viewer.thingsToKnow) {
      await ctx.db.patch(viewer._id, { thingsToKnow, updatedAt: now })
    }
    const companionProfileId = existing
      ? (await ctx.db.patch(existing._id, patch), existing._id)
      : await ctx.db.insert('companionProfiles', { userId: viewer._id, ...patch, createdAt: now })

    const companion = await ctx.db.get(companionProfileId)
    if (!companion) throw new ConvexError('Companion profile was not saved')
    await syncCompanionLocation(ctx, companion, viewer)

    await writeAudit(ctx, {
      actorUserId: viewer._id,
      action: existing ? 'companion_profile.updated' : 'companion_profile.created',
      targetType: 'companionProfile',
      targetId: String(companionProfileId),
      after: { status: 'approved', identityApproved: hasCurrentIdentityApproval(viewer) },
    })
    return { companionProfileId, requiresReview: false }
  },
})

export const updateHourlyRate = mutation({
  args: { hourlyRateCentavos: v.number() },
  handler: async (ctx, args) => {
    const viewer = await requireViewer(ctx)
    const hourlyRateCentavos = validateCompanionHourlyRateCentavos(args.hourlyRateCentavos)
    const companion = await ctx.db.query('companionProfiles').withIndex('by_user', (q) => q.eq('userId', viewer._id)).first()
    if (!companion) throw new ConvexError('Create a Companion profile before setting an hourly rate')
    await ctx.db.patch(companion._id, { hourlyRateCentavos, updatedAt: Date.now() })
    await writeAudit(ctx, {
      actorUserId: viewer._id,
      action: 'companion_profile.hourly_rate_updated',
      targetType: 'companionProfile',
      targetId: String(companion._id),
      before: { hourlyRateCentavos: companion.hourlyRateCentavos },
      after: { hourlyRateCentavos },
    })
    return hourlyRateCentavos
  },
})

export const updateAvailability = mutation({
  // The signed-in owner shares or clears their own weekly schedule. Missing
  // schedule state is only reachable through legacy records; this mutation always
  // writes an array, so `[]` clearly means configured with no availability.
  args: { weeklyAvailability: weeklyAvailabilityValidator },
  handler: async (ctx, args) => {
    const viewer = await requireViewer(ctx)
    const weeklyAvailability = validateWeeklyAvailabilityOrThrow(args.weeklyAvailability)
    const companion = await ctx.db.query('companionProfiles').withIndex('by_user', (q) => q.eq('userId', viewer._id)).first()
    if (!companion) throw new ConvexError('Create a Companion profile before sharing availability')
    await ctx.db.patch(companion._id, { weeklyAvailability, updatedAt: Date.now() })
    await writeAudit(ctx, {
      actorUserId: viewer._id,
      action: 'companion_profile.availability_updated',
      targetType: 'companionProfile',
      targetId: String(companion._id),
      before: { weeklyAvailability: companion.weeklyAvailability },
      after: { weeklyAvailability },
    })
    return { weeklyAvailability }
  },
})

function validateNearbyOrigin(args: { latitude?: number; longitude?: number; radiusKm?: number }) {
  if (args.radiusKm !== undefined && !nearbyRadiusOptions.includes(args.radiusKm as typeof nearbyRadiusOptions[number])) {
    throw new ConvexError('Radius must be 5, 10, 25, 50, or 100 km')
  }
  validateCoordinatePair(args.latitude, args.longitude)
  if (args.latitude === undefined || args.longitude === undefined) return null
  return { latitude: args.latitude, longitude: args.longitude }
}

function validateCoordinatePair(latitude?: number, longitude?: number) {
  if ((latitude === undefined) !== (longitude === undefined)) {
    throw new ConvexError('Latitude and longitude must be provided together')
  }
  if (latitude === undefined || longitude === undefined) return
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new ConvexError('Latitude must be between -90 and 90')
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new ConvexError('Longitude must be between -180 and 180')
  }
}

function publicCompanionProfile(companion: Doc<'companionProfiles'>) {
  const {
    approximateArea: _approximateArea,
    approximateLatitude: _approximateLatitude,
    approximateLongitude: _approximateLongitude,
    nearbyDiscoveryEnabled: _nearbyDiscoveryEnabled,
    earningMotivation: _earningMotivation,
    ...publicCompanion
  } = companion
  return publicCompanion
}

function roundCoordinate(value: number) {
  return Math.round(value * 100) / 100
}

async function indexedNearbyCompanions(
  ctx: Parameters<typeof findNearbyCompanionLocations>[0],
  origin: { latitude: number; longitude: number },
  radiusKm: number,
) {
  const locations = await findNearbyCompanionLocations(ctx, origin, radiusKm)
  const locatedCompanions = await Promise.all(locations.map(async ({ key, distance }) => ({
    companion: await ctx.db.get(key),
    distanceKm: distance / 1_000,
  })))

  return locatedCompanions.flatMap(({ companion, distanceKm }) => companion
    && companion.status === 'approved'
    ? [{ companion, distanceKm }]
    : [])
}

async function profileImageUrl(ctx: any, user: { profileImageStorageId?: any; profileImageUrl?: string }) {
  if (!user.profileImageStorageId) return user.profileImageUrl
  return await ctx.storage.getUrl(user.profileImageStorageId) ?? user.profileImageUrl
}
