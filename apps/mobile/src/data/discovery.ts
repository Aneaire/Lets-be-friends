import { activityCategories, activityCategoriesMatch, activityCategoryOptions, friendStrengths, matchesSearchQuery, type ActivityCategory, type FriendStrength } from '@lets-be-friends/shared'

import type { DiscoveryCompanionViewModel, SessionMode } from './companionViewModels'

export type DiscoveryFilters = {
  mode: 'all' | SessionMode
  category?: ActivityCategory
  strength?: FriendStrength
  bookableOnly: boolean
}

export const defaultDiscoveryFilters: DiscoveryFilters = {
  mode: 'all',
  bookableOnly: true,
}

export function includeUnavailableCompanions(filters: DiscoveryFilters): DiscoveryFilters {
  return { ...filters, bookableOnly: false }
}

export const maximumPostMediaItems = 5
export const maximumPostImageBytes = 10 * 1024 * 1024
export const maximumPostVideoBytes = 50 * 1024 * 1024

export function postMediaValidationError(candidate: { type?: string | null; mimeType?: string | null; fileSize?: number | null }) {
  const pickerKind = candidate.type === 'image' ? 'image' : candidate.type === 'video' ? 'video' : null
  const mimeKind = candidate.mimeType?.startsWith('image/') ? 'image' : candidate.mimeType?.startsWith('video/') ? 'video' : null
  const kind = pickerKind ?? mimeKind
  if (!kind) return 'Community posts can include photos and videos only.'
  if (pickerKind && mimeKind && pickerKind !== mimeKind) return 'The selected media type could not be verified.'
  if (!candidate.mimeType || !candidate.mimeType.startsWith(`${kind}/`)) return `The selected ${kind === 'image' ? 'photo' : 'video'} type could not be verified.`
  if (typeof candidate.fileSize !== 'number' || !Number.isFinite(candidate.fileSize) || candidate.fileSize < 0) return `The selected ${kind === 'image' ? 'photo' : 'video'} size could not be verified.`
  if (kind === 'image' && candidate.fileSize > maximumPostImageBytes) return 'Photos must be 10 MB or smaller.'
  if (kind === 'video' && candidate.fileSize > maximumPostVideoBytes) return 'Videos must be 50 MB or smaller.'
  return null
}

export function dedupeFeedItems<T extends { itemKey: string }>(items: T[]) {
  return [...new Map(items.map((item) => [item.itemKey, item])).values()]
}

export function dedupeDirectoryEntries<T extends { _id: string }>(entries: T[]) {
  return [...new Map(entries.map((entry) => [String(entry._id), entry])).values()]
}

export function exploreSearchActive(query: string) {
  return query.trim().length > 0
}

export function resolveExploreSource<T extends { _id: string }>(
  directoryEntries: T[],
  searchEntries: T[] | undefined,
  query: string,
) {
  // Server search matches names and usernames beyond the loaded directory
  // pages. The directory pages already in memory still carry Strength,
  // category, and intro matches for the same query, so searching merges both
  // pools before the client filters run. Without an active query, or while
  // search is still loading, the paged directory is the source.
  if (exploreSearchActive(query) && searchEntries !== undefined) {
    return { source: 'search' as const, entries: dedupeDirectoryEntries([...directoryEntries, ...searchEntries]) }
  }
  return { source: 'directory' as const, entries: dedupeDirectoryEntries(directoryEntries) }
}

export const discoveryModes: ReadonlyArray<{ id: DiscoveryFilters['mode']; label: string }> = [
  { id: 'all', label: 'Any format' },
  { id: 'in_person', label: 'In person' },
  { id: 'online', label: 'Online' },
]

export type DiscoveryFilterKey = 'category' | 'strength' | 'mode' | 'availability'

export type DiscoveryFilterToken = {
  key: DiscoveryFilterKey
  label: string
}

/**
 * The filters that are worth showing as removable tokens. The default
 * "Bookable only" state and the default session format are not active
 * choices, so they never add chrome at rest.
 */
export function activeDiscoveryFilterTokens(filters: DiscoveryFilters): DiscoveryFilterToken[] {
  const tokens: DiscoveryFilterToken[] = []
  if (filters.category) tokens.push({ key: 'category', label: filters.category })
  if (filters.strength) tokens.push({ key: 'strength', label: filters.strength })
  if (filters.mode !== 'all') {
    tokens.push({
      key: 'mode',
      label: discoveryModes.find((mode) => mode.id === filters.mode)?.label ?? 'Session format',
    })
  }
  if (!filters.bookableOnly) tokens.push({ key: 'availability', label: 'Include unavailable' })
  return tokens
}

export function discoveryFilterBadgeCount(filters: DiscoveryFilters) {
  return activeDiscoveryFilterTokens(filters).length
}

export function removeDiscoveryFilter(filters: DiscoveryFilters, key: DiscoveryFilterKey): DiscoveryFilters {
  if (key === 'category') return { ...filters, category: undefined }
  if (key === 'strength') return { ...filters, strength: undefined }
  if (key === 'mode') return { ...filters, mode: 'all' }
  return { ...filters, bookableOnly: true }
}

export const discoveryCategories = activityCategories
export const discoveryStrengths = friendStrengths

export function discoveryCategoryOptions(companions: ReadonlyArray<Pick<DiscoveryCompanionViewModel, 'categories'>>) {
  return activityCategoryOptions(...companions.map((companion) => companion.categories))
}

export const featuredCategories: ActivityCategory[] = [
  'Good company',
  'Coffee and meals',
  'Explore the city',
  'Study and coworking',
]

export function filterDiscoveryCompanions(
  companions: DiscoveryCompanionViewModel[],
  query = '',
  filters: DiscoveryFilters = defaultDiscoveryFilters,
) {
  return companions.filter((companion) => {
    if (filters.bookableOnly && !companion.bookable) return false
    if (filters.mode !== 'all' && !companion.sessionModes.includes(filters.mode)) return false
    if (filters.category && !companion.categories.some((category) => activityCategoriesMatch(category, filters.category!))) return false
    if (filters.strength && !companion.strengths.includes(filters.strength)) return false
    return matchesSearchQuery(query, [
      companion.name,
      companion.location,
      companion.intro,
      ...companion.categories,
      ...companion.strengths,
    ])
  })
}

export function activeDiscoveryFilterCount(filters: DiscoveryFilters) {
  return discoveryFilterBadgeCount(filters)
}

export function nearbySearchOptionsLabel(radiusKm: number, query: string, filters: DiscoveryFilters) {
  const activeOptionCount = activeDiscoveryFilterCount(filters) + Number(Boolean(query.trim()))
  const activeOptions = activeOptionCount === 1 ? '1 active option' : `${activeOptionCount} active options`
  return `Open nearby search options. ${radiusKm} km radius. ${activeOptions}.`
}
