import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { SignInButton, useAuth } from '@clerk/react'
import { useMutation, useQuery } from 'convex/react'
import { useCallback, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { api } from '../../convex/_generated/api'
import { User } from 'lucide-react'
import { formatPhp } from '@lets-be-friends/shared'
import type { Id } from '../../convex/_generated/dataModel'
import { OpenableImage } from '../design-system/molecules/OpenableImage'
import { BookingDialog, type ApprovedCompanionOption } from '../features/booking/BookingDialog'
import { ProfileContentPanel } from '../features/profile/ProfileContentPanel';
import { ProfileOptionsMenu } from '../features/safety/ProfileOptionsMenu';
import { usePostNotificationMute } from '../features/social/usePostNotificationMute';
import { describeConvexError } from '../lib/convexErrors'

const NO_DISCOVERY_COMPANIONS: ApprovedCompanionOption[] = []

export const Route = createFileRoute('/companion-profile')({
  validateSearch: (search: Record<string, unknown>): { companionProfileId?: string; reviewId?: string; commentId?: string } => ({
    ...(typeof search.companionProfileId === 'string' ? { companionProfileId: search.companionProfileId } : {}),
    ...(typeof search.commentId === 'string' ? { commentId: search.commentId } : {}),
    ...(typeof search.reviewId === 'string' ? { reviewId: search.reviewId } : {}),
  }),
  component: CompanionProfilePage,
})

type CompanionProfile = NonNullable<ReturnType<typeof useQuery<typeof api.companions.getPublic>>>
type CompanionReview = NonNullable<ReturnType<typeof useQuery<typeof api.reviews.forCompanion>>>[number]
type CompanionPost = NonNullable<ReturnType<typeof useQuery<typeof api.social.byUser>>>[number]

function CompanionProfilePage() {
  const { companionProfileId, reviewId, commentId } = Route.useSearch()
  const navigate = useNavigate()
  const { isSignedIn } = useAuth()
  const companion = useQuery(api.companions.getPublic, companionProfileId ? { companionProfileId: companionProfileId as Id<'companionProfiles'> } : 'skip') as CompanionProfile | null | undefined
  const reviews = useQuery(api.reviews.forCompanion, companionProfileId ? { companionProfileId: companionProfileId as Id<'companionProfiles'> } : 'skip') as CompanionReview[] | undefined
  const requestedReview = useQuery(api.reviews.requested, reviewId ? { reviewId: reviewId as Id<'reviews'>, commentId: commentId as Id<'reviewComments'> | undefined } : 'skip') as CompanionReview | null | undefined
  const displayedReviews = useMemo(() => {
    if (!reviews) return reviews
    if (!requestedReview || String(requestedReview.companionProfileId) !== companionProfileId) return reviews
    return [requestedReview, ...reviews.filter((review) => review._id !== requestedReview._id)]
  }, [reviews, requestedReview, companionProfileId])
  const posts = useQuery(api.social.byUser, companion?.userId ? { userId: companion.userId } : 'skip') as CompanionPost[] | undefined
  const toggleSaveProfile = useMutation(api.companions.toggleSaveProfile)
  const toggleFollow = useMutation(api.social.toggleFollow)
  const toggleLikePost = useMutation(api.social.toggleLike)
  const toggleSavePost = useMutation(api.social.toggleSavePost)
  const toggleSaveReview = useMutation(api.reviews.toggleSave)
  const toggleLikeReview = useMutation(api.reviews.toggleLike)
  const createReviewComment = useMutation(api.reviews.createComment)
  const deleteReviewComment = useMutation(api.reviews.deleteComment)
  const createPost = useMutation(api.social.createPost)
  const editPost = useMutation(api.social.editPost)
  const deletePost = useMutation(api.social.deletePost)
  const voteOnPoll = useMutation(api.social.voteOnPoll)
  const report = useMutation(api.reports.create)
  const startConversation = useMutation(api.conversations.start)
  const createDraft = useMutation(api.bookings.createDraft)
  const { isPostMuted, togglePostMute } = usePostNotificationMute(Boolean(isSignedIn))
  const [notice, setNotice] = useState('')
  const [messageError, setMessageError] = useState('')
  const [startingMessage, setStartingMessage] = useState(false)
  const [bookingDialogOpen, setBookingDialogOpen] = useState(false)
  const bookingTriggerRef = useRef<HTMLButtonElement>(null)
  const closeBookingDialog = useCallback(() => setBookingDialogOpen(false), [])

  if (!companionProfileId) {
    return (
      <main className="marketing-page">
        <h1 className="text-h1 mt-2">Choose someone from Explore first.</h1>
        <Link to="/nearby" className="btn btn-social btn-sm mt-5">Explore people</Link>
      </main>
    )
  }

  if (companion === undefined) return <main className="marketing-page"><div className="empty-state">Loading profile...</div></main>
  if (companion === null) {
    return (
      <main className="marketing-page">
        <h1 className="text-h1 mt-2">Profile is not available.</h1>
        <p className="lede mt-2">This profile may still be in review or no longer be available.</p>
        <Link to="/nearby" className="btn btn-neutral btn-sm mt-5">Back to Explore</Link>
      </main>
    )
  }

  const profile = companion

  async function followCompanion() {
    try {
      await toggleFollow({ userId: profile.userId })
      setNotice(profile.following ? 'Member unfollowed.' : 'Member followed.')
    } catch (error) {
      setMessageError(error instanceof Error ? describeConvexError(error) : 'Following could not be updated.')
    }
  }

  async function saveCompanionProfile() {
    try {
      await toggleSaveProfile({ companionProfileId: profile._id })
      setNotice(profile.saved ? 'Profile removed from saved.' : 'Profile saved.')
    } catch (error) {
      setMessageError(error instanceof Error ? describeConvexError(error) : 'The saved profile could not be updated.')
    }
  }

  async function reportCompanionProfile() {
    try {
      await report({ targetType: 'profile', targetId: profile._id, reason: 'Profile needs safety review' })
      setNotice('Report sent to safety review.')
    } catch (error) {
      setMessageError(error instanceof Error ? describeConvexError(error) : 'The report could not be sent.')
    }
  }

  return (
    <main className="profile-page companion-profile-page">
      {(notice || messageError) && (
        <div className={messageError ? 'notice notice-danger mb-6' : 'notice notice-success mb-6'}>
          <span className="notice-icon">{messageError ? '!' : '✓'}</span>
          <span>{messageError || notice}</span>
        </div>
      )}

      <section className="panel companion-profile-hero mb-8">
        <div className="companion-profile-overview">
          <div className="companion-profile-main">
            <div className="companion-profile-identity">
              <ProfilePhoto imageUrl={companion.profileImageUrl} name={companion.displayName} size="lg" />
              <div className="min-w-0">
                <h1 className="text-h1 companion-profile-name">{companion.displayName}</h1>
                {companion.username && <p className="text-meta mt-1">@{companion.username}</p>}
                <div className="worklist-row-meta mt-1">
                  <span>{companion.city}</span>
                  <span className="dot" aria-hidden="true" />
                  <span>{formatMode(companion.mode)}</span>
                  <span className="dot" aria-hidden="true" />
                  <span>
                    <span className="companion-profile-rating-star" aria-hidden="true">★</span>{' '}
                    {companion.rating.toFixed(1)} · {companion.reviewCount} {companion.reviewCount === 1 ? 'review' : 'reviews'}
                  </span>
                </div>
              </div>
              {isSignedIn && companion.viewerBookingEligibility !== 'own_profile' ? (
                <div className="companion-profile-overflow">
                  <ProfileOptionsMenu
                    userId={companion.userId}
                    displayName={companion.displayName}
                    following={companion.following}
                    saved={companion.saved}
                    onToggleFollow={followCompanion}
                    onToggleSave={saveCompanionProfile}
                    onReport={reportCompanionProfile}
                    onNotice={setNotice}
                    onError={setMessageError}
                  />
                </div>
              ) : null}
            </div>
            <p className="companion-profile-intro">{companion.intro}</p>
            {companion.bio && <p className="companion-profile-bio">{companion.bio}</p>}
            {companion.thingsToKnow && (
              <div className="mt-4">
                <p className="eyebrow">Things you should know about me</p>
                <p className="companion-profile-bio mt-1">{companion.thingsToKnow}</p>
              </div>
            )}
          </div>

          <aside className="companion-profile-decision" aria-label={`Plan with ${companion.displayName}`}>
            <p className="companion-profile-trust">Identity checked and approved.</p>
            {companion.hourlyRateCentavos !== undefined ? (
              <p className="companion-profile-rate">
                <span className="companion-profile-rate-label">Hourly rate</span>
                <strong className="tabular">{formatPhp(companion.hourlyRateCentavos)}</strong>
                <span>per hour. Your final booking total includes the service fee.</span>
              </p>
            ) : (
              <p className="text-meta">This legacy profile must set a listed hourly rate before receiving member-wallet booking requests.</p>
            )}
            <div className="companion-profile-actions">
              {companion.viewerBookingEligibility === 'own_profile' ? (
                <>
                  <span className="status-pill" data-tone="self">Your profile</span>
                  <Link to="/become-companion" className="btn btn-self btn-sm companion-profile-edit-action">Edit Companion profile</Link>
                </>
              ) : (
                <>
                  <CompanionBookingAction
                    eligibility={companion.viewerBookingEligibility}
                    bookable={companion.bookable}
                    dialogOpen={bookingDialogOpen}
                    triggerRef={bookingTriggerRef}
                    onBook={() => setBookingDialogOpen(true)}
                  />
                  {isSignedIn ? (
                    <button
                      type="button"
                      disabled={startingMessage}
                      onClick={async () => {
                        setStartingMessage(true)
                        setMessageError('')
                        try {
                          const conversationId = await startConversation({ otherUserId: companion.userId })
                          await navigate({ to: '/messages', search: { conversationId } })
                        } catch (error) {
                          setMessageError(error instanceof Error ? describeConvexError(error) : 'Conversation could not be opened.')
                          setStartingMessage(false)
                        }
                      }}
                      className="btn btn-social btn-sm"
                    >
                      {startingMessage ? 'Opening…' : 'Message'}
                    </button>
                  ) : (
                    <SignInButton mode="modal">
                      <button className="btn btn-self btn-sm">Sign in to save</button>
                    </SignInButton>
                  )}
                </>
              )}
            </div>
          </aside>
        </div>

        <div className="companion-profile-fit-grid">
          <div>
            <p className="eyebrow">Strengths</p>
            <h2 className="text-h3 mt-1">What {companion.firstName} can offer</h2>
            <div className="flex flex-wrap gap-2 mt-3">
              {companion.strengths.map((strength) => <span key={strength} className="chip" data-selected="true">{strength}</span>)}
            </div>
          </div>
          <div>
            <p className="eyebrow">Everyday help and activities</p>
            <h2 className="text-h3 mt-1">What you could do together</h2>
            <div className="flex flex-wrap gap-2 mt-3">
              {companion.categories.map((category) => <span key={category} className="chip">{category}</span>)}
            </div>
          </div>
          <div>
            <p className="eyebrow">Boundaries</p>
            <h2 className="text-h3 mt-1">What keeps it comfortable</h2>
            {companion.boundaries.length > 0 ? (
              <ul className="profile-boundary-list mt-3">
                {companion.boundaries.map((boundary) => <li key={boundary}>{boundary}</li>)}
              </ul>
            ) : (
              <p className="text-meta mt-3">No additional boundaries listed.</p>
            )}
          </div>
        </div>
      </section>

      <ProfileContentPanel
        ownerName={companion.displayName}
        ownerImageUrl={companion.profileImageUrl}
        posts={posts}
        reviews={displayedReviews}
        focusedReviewId={reviewId}
        focusedCommentId={commentId}
        rating={companion.rating}
        reviewCount={companion.reviewCount}
        emptyPostsDescription="This member has not shared a post yet."
        emptyReviewsDescription="Reviews will appear here after members complete plans together."
        onLikeReview={isSignedIn ? (review) => toggleLikeReview({ reviewId: review._id as Id<'reviews'> }) : undefined}
        onCommentReview={isSignedIn ? (review, body) => createReviewComment({ reviewId: review._id as Id<'reviews'>, body }) : undefined}
        onDeleteReviewComment={isSignedIn ? (review, commentId) => deleteReviewComment({ commentId: commentId as Id<'reviewComments'> }) : undefined}
        onShareReviewToFeed={isSignedIn ? async (review, message) => {
          await createPost({ body: message, sharedReviewId: review._id as Id<'reviews'> })
          setNotice('Review shared to your feed.')
        } : undefined}
        onLikePost={isSignedIn ? (post) => toggleLikePost({ postId: post._id as Id<'posts'> }) : undefined}
        onSavePost={isSignedIn ? (post) => toggleSavePost({ postId: post._id as Id<'posts'> }) : undefined}
        onEditPost={isSignedIn ? (post, body) => editPost({ postId: post._id as Id<'posts'>, body }) : undefined}
        onDeletePost={isSignedIn ? (post) => deletePost({ postId: post._id as Id<'posts'> }) : undefined}
        onReportPost={isSignedIn ? (post) => report({ targetType: 'post', targetId: post._id, reason: 'Post needs safety review' }) : undefined}
        onVotePoll={isSignedIn ? (post, optionId) => voteOnPoll({ postId: post._id as Id<'posts'>, optionId }) : undefined}
        onSharePostToFeed={isSignedIn ? async (post, message) => {
          await createPost({ body: message, sharedPostId: post._id as Id<'posts'> })
          setNotice('Post shared to your feed.')
        } : undefined}
        isPostNotificationsMuted={isSignedIn ? (post) => isPostMuted(post._id) : undefined}
        onTogglePostNotifications={isSignedIn ? (post) => togglePostMute(post._id) : undefined}
        onOpenPostComments={(post) => void navigate({ to: '/social', search: { postId: post._id } })}
        reviewAction={(review) => isSignedIn ? (
          <button
            type="button"
            onClick={async () => {
              await toggleSaveReview({ reviewId: review._id as Id<'reviews'> })
              setNotice(review.saved ? 'Rating removed from saved.' : 'Rating saved.')
            }}
            className="btn btn-neutral btn-sm"
          >
            {review.saved ? 'Saved rating' : 'Save rating'}
          </button>
        ) : null}
      />

      {bookingDialogOpen && (
        <BookingDialog
          createDraft={createDraft}
          companions={NO_DISCOVERY_COMPANIONS}
          companionsLoading={false}
          fixedCompanion={companion}
          onClose={closeBookingDialog}
          restoreFocusTo={bookingTriggerRef.current}
          setNotice={setNotice}
        />
      )}
    </main>
  )
}

function CompanionBookingAction({
  eligibility,
  bookable,
  dialogOpen,
  triggerRef,
  onBook,
}: {
  eligibility: 'eligible' | 'sign_in_required' | 'verification_required' | 'own_profile'
  bookable: boolean
  dialogOpen: boolean
  triggerRef: RefObject<HTMLButtonElement | null>
  onBook: () => void
}) {
  if (!bookable) return <span className="status-pill" data-tone="warning">Rate not configured</span>

  if (eligibility === 'eligible') {
    return (
      <button
        ref={triggerRef}
        type="button"
        className="btn btn-social btn-sm"
        aria-haspopup="dialog"
        aria-expanded={dialogOpen}
        aria-controls="booking-dialog"
        onClick={onBook}
      >
        Book a time
      </button>
    )
  }

  if (eligibility === 'verification_required') {
    return (
      <Link
        to="/verify-identity"
        search={{ intent: 'member', returnTo: '/app' }}
        className="btn btn-self btn-sm"
      >
        Verify before booking
      </Link>
    )
  }

  return (
    <SignInButton mode="modal">
      <button type="button" className="btn btn-self btn-sm">Sign in to plan</button>
    </SignInButton>
  )
}

function ProfilePhoto({ imageUrl, name, size }: { imageUrl?: string; name: string; size?: 'lg' }) {
  const className = size === 'lg' ? 'profile-photo profile-photo-lg' : 'profile-photo'
  return (
    <span className={className} aria-hidden={imageUrl ? undefined : true}>
      {imageUrl ? <OpenableImage src={imageUrl} alt={`${name} profile photo`} /> : <User aria-hidden="true" />}
    </span>
  )
}

function formatMode(mode: string) {
  if (mode === 'both') return 'Online and in-person'
  if (mode === 'in_person') return 'In-person'
  return 'Online'
}
