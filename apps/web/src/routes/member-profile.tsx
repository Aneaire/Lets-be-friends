import { SignInButton, useAuth } from '@clerk/react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery } from 'convex/react'
import { ArrowLeft, Heart, User } from 'lucide-react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { OpenableImage } from '../design-system/molecules/OpenableImage'
import { ProfileContentPanel } from '../features/profile/ProfileContentPanel'
import { usePostNotificationMute } from '../features/social/usePostNotificationMute'

export const Route = createFileRoute('/member-profile')({
  validateSearch: (search: Record<string, unknown>): { userId?: string } => (
    typeof search.userId === 'string' ? { userId: search.userId } : {}
  ),
  component: MemberProfilePage,
})

type MemberPost = NonNullable<ReturnType<typeof useQuery<typeof api.social.byUser>>>[number]

function MemberProfilePage() {
  const navigate = useNavigate()
  const { userId } = Route.useSearch()
  const { isSignedIn } = useAuth()
  const profile = useQuery(api.users.publicProfile, userId ? { userId: userId as Id<'users'> } : 'skip')
  const posts = useQuery(api.social.byUser, profile?._id ? { userId: profile._id } : 'skip') as MemberPost[] | undefined
  const toggleFollow = useMutation(api.social.toggleFollow)
  const toggleLikePost = useMutation(api.social.toggleLike)
  const toggleSavePost = useMutation(api.social.toggleSavePost)
  const editPost = useMutation(api.social.editPost)
  const deletePost = useMutation(api.social.deletePost)
  const createPost = useMutation(api.social.createPost)
  const voteOnPoll = useMutation(api.social.voteOnPoll)
  const report = useMutation(api.reports.create)
  const { isPostMuted, togglePostMute } = usePostNotificationMute(Boolean(isSignedIn))

  if (!userId) return <UnavailableProfile detail="Choose someone from Explore first." />
  if (profile === undefined) return <main className="marketing-page"><div className="empty-state">Loading profile...</div></main>
  if (profile === null) return <UnavailableProfile detail="This profile is no longer available." />

  const followLabel = profile.following ? `Unfollow ${profile.displayName}` : `Follow ${profile.displayName}`
  const followButton = (
    <button
      type="button"
      className="discover-follow-icon"
      data-active={profile.following}
      disabled={profile.isViewer}
      onClick={isSignedIn && !profile.isViewer ? () => void toggleFollow({ userId: profile._id }) : undefined}
      aria-label={followLabel}
      title={followLabel}
    >
      <Heart size={17} fill={profile.following ? 'currentColor' : 'none'} aria-hidden="true" />
    </button>
  )

  return (
    <main className="profile-page member-profile-page">
      <Link to="/nearby" className="member-profile-back"><ArrowLeft size={15} aria-hidden="true" />Explore people</Link>
      <section className="panel member-profile-card">
        <div className="member-profile-photo" aria-hidden={profile.profileImageUrl ? undefined : true}>
          {profile.profileImageUrl
            ? <OpenableImage src={profile.profileImageUrl} alt={`${profile.displayName} profile photo`} />
            : <User aria-hidden="true" />}
        </div>
        <div className="member-profile-copy">
          <div className="member-profile-heading">
            <div>
              <h1 className="text-h1">{profile.displayName}</h1>
              {profile.username && <p className="text-meta mt-1">@{profile.username}</p>}
            </div>
            {profile.isViewer ? <Link to="/profile" className="btn btn-self btn-sm">Edit profile</Link> : isSignedIn ? followButton : <SignInButton mode="modal">{followButton}</SignInButton>}
          </div>
          <span className="trust-chip" data-state={profile.identityVerified ? 'verified' : 'awaiting'}>
            <span className="trust-chip-dot" aria-hidden="true" />
            {profile.identityVerified ? 'Identity checked' : 'Not identity checked'}
          </span>
          <p className="member-profile-bio">{profile.bio || 'This person has not added a bio yet.'}</p>
          {profile.thingsToKnow && (
            <div className="member-profile-interests">
              <p className="eyebrow">Things you should know about me</p>
              <p className="member-profile-bio mt-1">{profile.thingsToKnow}</p>
            </div>
          )}
          {profile.onboardingCategories.length > 0 && (
            <div className="member-profile-interests">
              <p className="eyebrow">Interested in</p>
              <ul>{profile.onboardingCategories.map((category) => <li key={category}>{category}</li>)}</ul>
            </div>
          )}
        </div>
      </section>
      <ProfileContentPanel
        className="mt-6"
        ownerName={profile.displayName}
        ownerImageUrl={profile.profileImageUrl}
        posts={posts}
        reviews={null}
        emptyPostsDescription="This member has not shared a post yet."
        unavailableReviewsTitle="Reviews are not available for this member profile."
        unavailableReviewsDescription="Reviews appear when a member has an approved Companion profile."
        onLikePost={isSignedIn ? (post) => toggleLikePost({ postId: post._id as Id<'posts'> }) : undefined}
        onSavePost={isSignedIn ? (post) => toggleSavePost({ postId: post._id as Id<'posts'> }) : undefined}
        onEditPost={isSignedIn ? (post, body) => editPost({ postId: post._id as Id<'posts'>, body }) : undefined}
        onDeletePost={isSignedIn ? (post) => deletePost({ postId: post._id as Id<'posts'> }) : undefined}
        onReportPost={isSignedIn ? (post) => report({ targetType: 'post', targetId: post._id, reason: 'Post needs safety review' }) : undefined}
        onVotePoll={isSignedIn ? (post, optionId) => voteOnPoll({ postId: post._id as Id<'posts'>, optionId }) : undefined}
        onSharePostToFeed={isSignedIn ? async (post, message) => { await createPost({ body: message, sharedPostId: post._id as Id<'posts'> }) } : undefined}
        isPostNotificationsMuted={isSignedIn ? (post) => isPostMuted(post._id) : undefined}
        onTogglePostNotifications={isSignedIn ? (post) => togglePostMute(post._id) : undefined}
        onOpenPostComments={(post) => void navigate({ to: '/social', search: { postId: post._id } })}
      />
    </main>
  )
}

function UnavailableProfile({ detail }: { detail: string }) {
  return <main className="marketing-page"><h1 className="text-h1">Profile unavailable</h1><p className="lede mt-2">{detail}</p><Link to="/nearby" className="btn btn-neutral btn-sm mt-5">Back to Explore</Link></main>
}
