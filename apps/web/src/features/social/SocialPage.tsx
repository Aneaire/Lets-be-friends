import { activeMentionQuery, arrangeCommentThreads, NOTIFICATION_HIGHLIGHT_MS, pollValidationError, stabilizeFeedOrder, withoutLeadingReplyMention, type CommentThreadPosition, type FeedInstrumentationAction } from '@lets-be-friends/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import { SignInButton, useAuth } from '@clerk/react'
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { Heart, ImagePlus, ListChecks, MessageCircle, Send, User } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { Avatar } from '../../design-system/atoms/Avatar'
import { ConfirmationDialog } from '../../design-system/molecules/Dialog'
import { InfiniteScrollTrigger } from '../../design-system/molecules/InfiniteScrollTrigger'
import { CommentActionsMenu } from './CommentActionsMenu'
import { CommentBubble } from './CommentBubble'
import { MentionText } from './MentionText'
import { PostActionBar } from './PostActionBar'
import { SocialLightbox } from './SocialLightbox'
import { SocialPostCard } from './SocialPostCard'
import { usePostNotificationMute } from './usePostNotificationMute'
import { discardRegisteredUploads, mediaKind, uploadPostMedia, type SelectedMedia } from './postMediaUpload'
import { PollCard } from './PollCard'
import { MentionField } from './MentionField'
import { PostComposerDialog, type PostComposerMode } from './PostComposerDialog'
import type { PollDraft } from './PollComposer'
import { ReviewFeedCard } from './ReviewFeedCard'
import { ShareDialog } from './ShareDialog'
import { SharedPostEmbed, SharedReviewEmbed } from './SharedEmbeds'
import { shareTargetUrl } from './shareLinks'
import { CurrentCircleRailCard } from '../circles/CurrentCircleRailCard'
import { FriendayHowItWorksRail, FriendayIdeas, FriendayMobileSummary, FriendaySafetyRail } from './FriendayGuide';
import { describeConvexError } from '../../lib/convexErrors'

type FeedItem = NonNullable<FunctionReturnType<typeof api.social.feedPage>>['page'][number]
type FeedPostItem = Extract<FeedItem, { kind: 'post' }>
type FeedPost = FeedPostItem['post']
type PostComment = NonNullable<FunctionReturnType<typeof api.social.commentPage>>['page'][number]
type FeedFilter = 'for_you' | 'following' | 'saved'

/**
 * Feed impression positions must stay within the 0 to 99 contract window no
 * matter how many paginated rows are loaded. Positions stay page-relative by
 * wrapping the loaded index, so item 100 maps back to 0 instead of failing
 * validation and silently dropping the impression.
 */
export function toFeedImpressionPosition(loadedIndex: number) {
  if (!Number.isFinite(loadedIndex) || loadedIndex < 0) return 0
  return Math.floor(loadedIndex) % 100
}

export function SocialPage({ postId, commentId, compose }: { postId?: string; commentId?: string; compose?: string }) {
  const { isSignedIn } = useAuth()
  const navigate = useNavigate()
  const viewer = useQuery(api.users.viewer)
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('for_you')
  const {
    results: feedResults,
    status: feedStatus,
    loadMore: loadMoreFeed,
  } = usePaginatedQuery(api.social.feedPage, viewer ? { filter: feedFilter } : 'skip', { initialNumItems: 20 })
  const feedItems = feedResults as FeedItem[] | undefined
  const requestedPost = useQuery(api.social.requestedPost, postId ? { postId } : 'skip') as FeedPost | null | undefined
  const mediaUsage = useQuery(api.social.mediaUploadUsage)
  const createPost = useMutation(api.social.createPost)
  const editPost = useMutation(api.social.editPost)
  const deletePost = useMutation(api.social.deletePost)
  const createComment = useMutation(api.social.createComment)
  const editComment = useMutation(api.social.editComment)
  const deleteComment = useMutation(api.social.deleteComment)
  const toggleCommentLike = useMutation(api.social.toggleCommentLike)
  const generatePostMediaUploadUrl = useMutation(api.social.generatePostMediaUploadUrl)
  const registerPostMediaUpload = useMutation(api.social.registerPostMediaUpload)
  const discardPostMediaUpload = useMutation(api.social.discardPostMediaUpload)
  const toggleSave = useMutation(api.social.toggleSavePost)
  const toggleLike = useMutation(api.social.toggleLike)
  const voteOnPoll = useMutation(api.social.voteOnPoll)
  const toggleReviewLike = useMutation(api.reviews.toggleLike)
  const toggleReviewSave = useMutation(api.reviews.toggleSave)
  const recordFeedImpressions = useMutation(api.social.recordFeedImpressions)
  const recordFeedAction = useMutation(api.social.recordFeedAction)
  const report = useMutation(api.reports.create)
  const { isPostMuted, togglePostMute } = usePostNotificationMute(Boolean(viewer))
  const feedSessionId = useRef(`feed-${Date.now()}-${Math.random().toString(36).slice(2)}`)
  const impressedItemKeys = useRef(new Set<string>())
  const recordedActionKeys = useRef(new Set<string>())
  const setNotice = useCallback((message: string) => toast.success(message), [])
  const [error, setError] = useState('')
  const [posting, setPosting] = useState(false)
  const [composerBody, setComposerBody] = useState('')
  const [composerMode, setComposerMode] = useState<PostComposerMode | null>(null)

  // The mobile Create action deep-links here with a fresh token so the media
  // composer opens immediately, including on a second tap after closing it.
  useEffect(() => {
    if (compose) setComposerMode('media')
  }, [compose])

  const closeComposer = () => {
    setComposerMode(null)
    if (!compose) return
    // Drop the token so returning to Home later does not reopen the dialog.
    void navigate({
      to: '/social',
      search: (previous) => {
        const next = { ...previous }
        delete next.compose
        return next
      },
      replace: true,
    })
  }

  const mediaLimit = mediaUsage?.limit ?? 5
  const remainingUploads = mediaUsage?.remaining ?? mediaLimit
  const serverFeedItems = useMemo(() => feedItems && requestedPost && !feedItems.some((item) => item.kind === 'post' && String(item.post._id) === String(requestedPost._id))
    ? [{ kind: 'post' as const, itemKey: `post:${requestedPost._id}`, source: 'recent' as const, reason: 'Opened from your notification', post: requestedPost }, ...feedItems]
    : feedItems, [feedItems, requestedPost])

  // Ranking reads the viewer's own reactions and the posts' counters, so a like
  // re-ranks the query that produced the list and the appreciated post jumps
  // toward the top. Keep the order already on screen: only items the member has
  // not seen take a new slot, so a fresh post still arrives at the top and the
  // next page still arrives at the bottom.
  const feedOrder = useRef<{ filter: FeedFilter; keys: string[] }>({ filter: feedFilter, keys: [] })
  const displayedFeedItems = useMemo(() => {
    if (!serverFeedItems) return undefined
    const previousKeys = feedOrder.current.filter === feedFilter ? feedOrder.current.keys : []
    return stabilizeFeedOrder(serverFeedItems, previousKeys, (item) => item.itemKey)
  }, [serverFeedItems, feedFilter])

  useEffect(() => {
    feedOrder.current = {
      filter: feedFilter,
      keys: (displayedFeedItems ?? []).map((item) => item.itemKey),
    }
  }, [displayedFeedItems, feedFilter])

  useEffect(() => {
    if (!viewer || !displayedFeedItems) return
    const newItems = displayedFeedItems
      .map((item, position) => ({ item, position }))
      .filter(({ item }) => !impressedItemKeys.current.has(`${feedFilter}:${item.itemKey}`))
    newItems.forEach(({ item }) => impressedItemKeys.current.add(`${feedFilter}:${item.itemKey}`))
    for (let index = 0; index < newItems.length; index += 20) {
      void recordFeedImpressions({
        sessionId: feedSessionId.current,
        surface: feedFilter,
        items: newItems.slice(index, index + 20).map(({ item, position }) => ({
          itemKey: item.itemKey,
          itemType: item.kind,
          source: item.source,
          position: toFeedImpressionPosition(position),
        })),
      }).catch(() => undefined)
    }
  }, [displayedFeedItems, feedFilter, recordFeedImpressions, viewer])

  const recordAction = (item: FeedItem, action: FeedInstrumentationAction) => {
    if (!viewer) return
    const key = `${feedFilter}:${item.itemKey}:${action}`
    if (recordedActionKeys.current.has(key)) return
    recordedActionKeys.current.add(key)
    void recordFeedAction({
      sessionId: feedSessionId.current,
      surface: feedFilter,
      itemKey: item.itemKey,
      itemType: item.kind,
      source: item.source,
      action,
    }).catch(() => undefined)
  }

  // The inline composer posts the text on its own. Media and polls compose in
  // the dialog, which hands the finished draft back here to publish.
  const postNow = async (input: { body: string; media: SelectedMedia[]; poll?: PollDraft }) => {
    const body = input.body.trim()
    if (!body && input.media.length === 0 && !input.poll) return
    setPosting(true)
    setError('')
    let mediaUploadIds: Id<'postMediaUploads'>[] = []
    try {
      mediaUploadIds = await uploadPostMedia(
        input.media,
        generatePostMediaUploadUrl,
        registerPostMediaUpload,
        discardPostMediaUpload,
      )
      await createPost({
        body,
        mediaUploadIds: mediaUploadIds.length > 0 ? mediaUploadIds : undefined,
        poll: input.poll ? { question: input.poll.question, options: input.poll.options } : undefined,
      })
      setComposerBody('')
      setNotice('Post shared.')
    } catch (postError) {
      await discardRegisteredUploads(mediaUploadIds, discardPostMediaUpload)
      throw postError
    } finally {
      setPosting(false)
    }
  }

  return (
    <main className="social-page social-page-with-rails">
      <aside className="frienday-rail frienday-rail-left" aria-label="Your circles and Frienday guide">
        {viewer ? <CurrentCircleRailCard /> : null}
        <FriendayHowItWorksRail />
      </aside>
      <section className="social-timeline" aria-label="Home feed">
        <header className="social-timeline-header">
          <div>
            <h1 className="text-h1">Home</h1>
            <p className="text-meta">Everyday help, useful ideas, and people worth connecting with.</p>
          </div>
          <Link to="/nearby" className="btn btn-social-quiet btn-sm">Explore Companions</Link>
        </header>

        <FriendayMobileSummary />

        <div className="social-feed-tabs" role="tablist" aria-label="Social feed">
          {(['for_you', 'following', 'saved'] as const).map((filter) => (
            <button
              key={filter}
              type="button"
              role="tab"
              aria-selected={feedFilter === filter}
              className="social-feed-tab"
              data-active={feedFilter === filter}
              disabled={filter !== 'for_you' && !viewer}
              title={filter !== 'for_you' && !viewer ? 'Sign in to use this feed' : undefined}
              onClick={() => {
                setError('')
                setFeedFilter(filter)
              }}
            >
              {filter === 'for_you' ? 'For you' : filter[0].toUpperCase() + filter.slice(1)}
            </button>
          ))}
        </div>

        {error && (
          <div className="notice notice-danger social-notice" role="alert">
            <span className="notice-icon">!</span>
            <span>{error}</span>
          </div>
        )}

        {isSignedIn ? (
          <>
          <form
            className="social-composer"
            onSubmit={async (event) => {
              event.preventDefault()
              try {
                await postNow({ body: composerBody, media: [] })
              } catch (postError) {
                setError(postError instanceof Error ? describeConvexError(postError) : 'Post could not be shared.')
              }
            }}
          >
            <Avatar name={viewer?.displayName ?? 'You'} src={viewer?.profileImageUrl} size="large" decorative />
            <div className="social-composer-body">
              <div className="social-composer-intents">
                <strong>Share an update</strong>
                <Link to="/nearby" className="social-inline-link">Find help or company</Link>
              </div>
              <MentionField
                value={composerBody}
                onChange={setComposerBody}
                name="body"
                className="social-composer-input"
                maxLength={1000}
                placeholder="What could feel easier or better together?"
                ariaLabel="Create a post"
                multiline
                emoji
              />
              <div className="social-composer-toolbar">
                <div className="social-upload-actions">
                  <button
                    type="button"
                    className="social-icon-button"
                    onClick={() => setComposerMode('media')}
                    disabled={remainingUploads === 0}
                    aria-label="Add photos or video"
                    title="Add photos or video"
                  >
                    <ImagePlus size={18} />
                  </button>
                  <button
                    type="button"
                    className="social-icon-button"
                    onClick={() => setComposerMode('poll')}
                    aria-label="Add a poll"
                    title="Add a poll"
                  >
                    <ListChecks size={18} />
                  </button>
                  <span className="text-meta">{remainingUploads} of {mediaLimit} daily media uploads left</span>
                </div>
                <button disabled={posting} className="btn btn-social btn-sm">
                  <Send size={14} />
                  {posting ? 'Posting...' : 'Post'}
                </button>
              </div>
            </div>
          </form>
          <PostComposerDialog
            open={composerMode !== null}
            mode={composerMode ?? 'media'}
            onClose={closeComposer}
            body={composerBody}
            onBodyChange={setComposerBody}
            authorName={viewer?.displayName ?? 'You'}
            authorImageUrl={viewer?.profileImageUrl}
            mediaLimit={mediaLimit}
            remainingUploads={remainingUploads}
            onPost={postNow}
          />
          </>
        ) : (
          <div className="social-signin">
            <p className="empty-state-title">Sign in to post, comment, save, or follow.</p>
            <SignInButton mode="modal">
              <button className="btn btn-self btn-sm mt-2">Sign in</button>
            </SignInButton>
          </div>
        )}

        {feedFilter === 'for_you' && <FriendayIdeas />}

        {feedStatus === 'LoadingFirstPage' && <SocialTimelineSkeleton />}
        {displayedFeedItems && displayedFeedItems.length === 0 && feedStatus !== 'LoadingFirstPage' && feedFilter !== 'for_you' && (
          <div className="empty-state social-feed-empty">
            <p className="empty-state-title">No {feedFilter} posts yet.</p>
            <p className="text-meta">Posts in your {feedFilter} feed will appear here.</p>
          </div>
        )}
        {displayedFeedItems && displayedFeedItems.length > 0 && (
          <div className="social-feed">
            {displayedFeedItems.map((item) => {
              if (item.kind === 'companion') {
                return <CompanionRecommendationCard key={item.itemKey} item={item} onOpen={() => recordAction(item, 'open_companion')} />
              }
              if (item.kind === 'guidance') {
                return <GuidanceCard key={item.itemKey} item={item} onOpen={() => recordAction(item, 'open_guidance')} />
              }
              if (item.kind === 'review') {
                const review = item.review
                const openReviewDetail = () => {
                  recordAction(item, 'open_review')
                  if (review.companionProfileId) {
                    void navigate({
                      to: '/companion-profile',
                      search: {
                        companionProfileId: String(review.companionProfileId),
                        reviewId: String(review._id),
                      },
                    })
                  }
                }
                return (
                  <ReviewFeedCard
                    key={item.itemKey}
                    review={review}
                    viewerReady={Boolean(viewer)}
                    onLike={() => {
                      void toggleReviewLike({ reviewId: review._id })
                      recordAction(item, 'like')
                    }}
                    onSave={() => {
                      void toggleReviewSave({ reviewId: review._id })
                      recordAction(item, 'save')
                    }}
                    onOpen={openReviewDetail}
                    onShareToFeed={async (message) => {
                      await createPost({ body: message, sharedReviewId: review._id })
                      recordAction(item, 'share')
                      setNotice('Review shared to your feed.')
                    }}
                  />
                )
              }
              const post = item.post
              return (
                <PostRow
                  key={item.itemKey}
                  post={post}
                  focusComments={postId === String(post._id)}
                  focusCommentId={postId === String(post._id) ? commentId : undefined}
                  viewerReady={Boolean(viewer)}
                  onComment={async (body, parentCommentId) => {
                    await createComment({ postId: post._id, body, parentCommentId })
                    recordAction(item, 'comment')
                    setNotice(parentCommentId ? 'Reply added.' : 'Comment added.')
                  }}
                  onEdit={async (body) => {
                    await editPost({ postId: post._id, body })
                    setNotice('Post updated.')
                  }}
                  onDelete={async () => {
                    await deletePost({ postId: post._id })
                    setNotice('Post deleted.')
                  }}
                  onLike={async () => {
                    await toggleLike({ postId: post._id })
                    recordAction(item, 'like')
                  }}
                  onSave={async () => {
                    await toggleSave({ postId: post._id })
                    recordAction(item, 'save')
                    setNotice(post.saved ? 'Post removed from saved.' : 'Post saved.')
                  }}
                  onReport={async () => {
                    await report({ targetType: 'post', targetId: post._id, reason: 'Post needs safety review' })
                    recordAction(item, 'report')
                    setNotice('Report sent to safety review.')
                  }}
                  notificationsMuted={isPostMuted(post._id)}
                  onToggleNotificationsMuted={async () => {
                    await togglePostMute(post._id)
                  }}
                  onEditComment={async (commentId, body) => {
                    await editComment({ commentId, body })
                    setNotice('Comment updated.')
                  }}
                  onDeleteComment={async (commentId) => {
                    await deleteComment({ commentId })
                    setNotice('Comment deleted.')
                  }}
                  onLikeComment={async (commentId) => {
                    await toggleCommentLike({ commentId })
                  }}
                  onReportComment={async (commentId) => {
                    await report({ targetType: 'comment', targetId: commentId, reason: 'Comment needs safety review' })
                    recordAction(item, 'report_comment')
                    setNotice('Comment report sent to safety review.')
                  }}
                  onVotePoll={async (optionId) => {
                    await voteOnPoll({ postId: post._id, optionId })
                  }}
                  onShareToFeed={async (message) => {
                    await createPost({ body: message, sharedPostId: post._id })
                    recordAction(item, 'share')
                    setNotice('Post shared to your feed.')
                  }}
                />
              )
            })}
          </div>
        )}
        <InfiniteScrollTrigger
          status={feedStatus}
          onLoadMore={() => loadMoreFeed(20)}
          loadingLabel="Loading more posts..."
          className="social-feed-load-more"
        />
      </section>
      <aside className="frienday-rail frienday-rail-right" aria-label="Frienday safety">
        <FriendaySafetyRail />
      </aside>
    </main>
  )
}

function formatSessionMode(mode: string) {
  if (mode === 'both') return 'Online and in-person'
  if (mode === 'in_person') return 'In-person'
  return 'Online'
}

function CompanionRecommendationCard({
  item,
  onOpen,
}: {
  item: Extract<FeedItem, { kind: 'companion' }>
  onOpen: () => void
}) {
  return (
    <aside className="social-reserve-card" aria-label={`Recommended Companion: ${item.companion.displayName}`}>
      <div className="social-reserve-planline"><span>From a good fit to a shared plan</span></div>
      <div className="social-reserve-label">Companion idea</div>
      <div className="social-reserve-head">
        <div>
          <h2 className="text-h3">{item.companion.displayName}</h2>
          <p className="text-meta">{formatSessionMode(item.companion.mode)} · {item.companion.rating.toFixed(1)} from {item.companion.reviewCount} reviews</p>
        </div>
        <Link
          to="/companion-profile"
          search={{ companionProfileId: item.companion._id }}
          className="btn btn-social btn-sm"
          onClick={onOpen}
          aria-label={`View ${item.companion.displayName}'s Companion profile`}
        >
          See their ideas
        </Link>
      </div>
      <p className="social-reserve-copy">{item.companion.intro}</p>
      <p className="social-feed-reason">Because you might like: {item.reason}</p>
      <div className="social-reserve-tags" aria-label="Categories and Strengths">
        {[...item.companion.categories, ...item.companion.strengths].slice(0, 4).map((label) => <span key={label}>{label}</span>)}
      </div>
    </aside>
  )
}

function GuidanceCard({
  item,
  onOpen,
}: {
  item: Extract<FeedItem, { kind: 'guidance' }>
  onOpen: () => void
}) {
  return (
    <aside className="social-reserve-card social-guidance-card" aria-label="Let's Be Friends guidance">
      <div className="social-reserve-label">A helpful next step</div>
      <h2 className="text-h3">{item.title}</h2>
      <p className="social-reserve-copy">{item.body}</p>
      <p className="social-feed-reason">Why you’re seeing this: {item.reason}</p>
      <Link to={item.actionHref} className="btn btn-neutral btn-sm" onClick={onOpen}>{item.actionLabel}</Link>
    </aside>
  )
}

const SKELETON_VARIANTS: Array<'image' | 'text'> = ['image', 'text', 'image', 'text', 'image']

function SocialTimelineSkeleton() {
  return (
    <div className="social-feed" aria-label="Loading posts">
      {SKELETON_VARIANTS.map((variant, index) => (
        <article className="social-post skeleton-row" aria-hidden="true" key={index}>
          <span className="skeleton skeleton-avatar skeleton-avatar-lg" />
          <div className="social-post-body skeleton-stack">
            <span className="skeleton skeleton-line skeleton-line-title" />
            <span className="skeleton skeleton-line skeleton-line-meta" />
            <span className="skeleton skeleton-line skeleton-line-body" />
            <span className="skeleton skeleton-line skeleton-line-short" />
            {variant === 'image' && <span className="skeleton skeleton-media" />}
            <div className="social-action-bar">
              <span className="skeleton skeleton-action" />
              <span className="skeleton skeleton-action" />
            </div>
          </div>
        </article>
      ))}
    </div>
  )
}

export function PostRow({
  post,
  focusComments,
  focusCommentId,
  viewerReady,
  onComment,
  onEdit,
  onDelete,
  onLike,
  onSave,
  onReport,
  notificationsMuted,
  onToggleNotificationsMuted,
  onEditComment,
  onDeleteComment,
  onLikeComment,
  onReportComment,
  onVotePoll,
  onShareToFeed,
}: {
  post: FeedPost
  focusComments: boolean
  focusCommentId?: string
  viewerReady: boolean
  onComment: (body: string, parentCommentId?: Id<'postComments'>) => Promise<void>
  onEdit: (body: string) => Promise<void>
  onDelete: () => Promise<void>
  onLike: () => Promise<void>
  onSave: () => Promise<void>
  onReport: () => Promise<void>
  notificationsMuted?: boolean
  onToggleNotificationsMuted?: () => Promise<void>
  onEditComment: (commentId: Id<'postComments'>, body: string) => Promise<void>
  onDeleteComment: (commentId: Id<'postComments'>) => Promise<void>
  onLikeComment: (commentId: Id<'postComments'>) => Promise<void>
  onReportComment: (commentId: Id<'postComments'>) => Promise<void>
  onVotePoll: (optionId: string) => Promise<void>
  onShareToFeed?: (message: string) => Promise<void>
}) {
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [commenting, setCommenting] = useState(false)
  const [commentError, setCommentError] = useState('')
  const [commentBody, setCommentBody] = useState('')
  const [highlighted, setHighlighted] = useState(false)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const [lightboxShareOpen, setLightboxShareOpen] = useState(false)
  const [lightboxPending, setLightboxPending] = useState('')
  const [lightboxError, setLightboxError] = useState('')
  const { results: comments, status: commentsStatus, loadMore: loadMoreComments } = usePaginatedQuery(
    api.social.commentPage,
    commentsOpen || lightboxIndex !== null ? { postId: post._id } : 'skip',
    { initialNumItems: 20 },
  )
  const threadedComments = useMemo(() => comments ? arrangeCommentThreads(comments) : [], [comments])
  const rowRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!focusComments) return
    // A like opens the post itself. A comment or mention also expands the
    // thread so the target comment can be scrolled into view.
    if (focusCommentId) setCommentsOpen(true)
    requestAnimationFrame(() => rowRef.current?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }))
  }, [focusCommentId, focusComments])

  useEffect(() => {
    if (!focusComments || focusCommentId) {
      setHighlighted(false)
      return
    }
    setHighlighted(true)
    const timer = window.setTimeout(() => setHighlighted(false), NOTIFICATION_HIGHLIGHT_MS)
    return () => window.clearTimeout(timer)
  }, [focusCommentId, focusComments])

  useEffect(() => {
    if (!focusCommentId || commentsStatus === 'LoadingFirstPage') return
    const target = document.getElementById(`comment-${focusCommentId}`)
    if (target) {
      requestAnimationFrame(() => target.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }))
    } else if (commentsStatus === 'CanLoadMore') {
      loadMoreComments(20)
    }
  }, [commentsStatus, focusCommentId, loadMoreComments, comments.length])

  function openLightbox(index: number) {
    setCommentsOpen(true)
    setLightboxIndex(index)
  }

  function handleLightboxLike() {
    void (async () => {
      setLightboxPending('like')
      setLightboxError('')
      try {
        await onLike()
      } catch (likeError) {
        setLightboxError(likeError instanceof Error ? describeConvexError(likeError) : 'Like could not be updated.')
      } finally {
        setLightboxPending('')
      }
    })()
  }

  return (
    <>
      <SocialPostCard
        ref={rowRef}
        id={`post-${post._id}`}
        className={highlighted ? 'notification-target-highlight' : ''}
        tabIndex={focusComments ? -1 : undefined}
        post={post}
        viewerReady={viewerReady}
        commentsOpen={commentsOpen}
        onToggleComments={() => setCommentsOpen((open) => !open)}
        onLike={onLike}
        onSave={viewerReady ? onSave : undefined}
        onEdit={onEdit}
        onDelete={onDelete}
        onReport={onReport}
        notificationsMuted={notificationsMuted}
        onToggleNotificationsMuted={onToggleNotificationsMuted}
        onVotePoll={onVotePoll}
        onShareToFeed={onShareToFeed}
        onOpenMedia={openLightbox}
        comments={commentsOpen ? (
          <div className="social-comments">
            {viewerReady && (
              <form
                className="social-comment-form"
                onSubmit={async (event) => {
                  event.preventDefault()
                  setCommenting(true)
                  setCommentError('')
                  try {
                    const body = commentBody.trim()
                    if (!body) return
                    await onComment(body)
                    setCommentBody('')
                  } catch (error) {
                    setCommentError(error instanceof Error ? describeConvexError(error) : 'Comment could not be added.')
                  } finally {
                    setCommenting(false)
                  }
                }}
              >
                <MentionField
                  value={commentBody}
                  onChange={setCommentBody}
                  name="comment"
                  className="field"
                  maxLength={500}
                  placeholder="Post your comment"
                  ariaLabel="Comment"
                  emoji
                />
                <button disabled={commenting} className="btn btn-social btn-sm">{commenting ? 'Sending...' : 'Comment'}</button>
              </form>
            )}
            {commentError && <p className="text-meta social-comment-error">{commentError}</p>}
            {commentsStatus === 'LoadingFirstPage' ? (
              <p className="text-meta">Loading comments...</p>
            ) : comments.length === 0 ? (
              <p className="text-meta">No comments yet.</p>
            ) : (
              <>
                <div className="social-comment-list">
                  {threadedComments?.map(({ comment, position, isLastReply }) => (
                    <CommentRow
                      key={comment._id}
                      comment={comment}
                      focused={String(comment._id) === focusCommentId}
                      threadPosition={position}
                      isLastReply={isLastReply}
                      viewerReady={viewerReady}
                      onReply={(body) => onComment(body, comment._id)}
                      onLike={() => onLikeComment(comment._id)}
                      onEdit={(body) => onEditComment(comment._id, body)}
                      onDelete={() => onDeleteComment(comment._id)}
                      onReport={() => onReportComment(comment._id)}
                    />
                  ))}
                </div>
                {commentsStatus === 'CanLoadMore' && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm social-comment-load-more"
                    onClick={() => loadMoreComments(20)}
                  >
                    Load more comments
                  </button>
                )}
              </>
            )}
          </div>
        ) : null}
      />
      {lightboxIndex !== null && post.media.length > 0 && (
        <SocialLightbox
          open
          onClose={() => setLightboxIndex(null)}
          title={`Post by ${post.authorDisplayName}`}
          media={post.media.map((item: { kind: 'image' | 'video'; url: string | null }, index: number) => ({
            kind: item.kind,
            url: item.url,
            alt: `Image ${index + 1} shared in this post`,
          }))}
          initialIndex={lightboxIndex}
          details={(
            <div className="social-lightbox-post">
              <div className="social-lightbox-author">
                <Avatar name={post.authorDisplayName} src={post.authorProfileImageUrl} size="large" decorative />
                <div className="min-w-0">
                  <div className="social-lightbox-author-name"><strong>{post.authorDisplayName}</strong></div>
                  <time className="text-meta" dateTime={new Date(post.createdAt).toISOString()}>{formatTime(post.createdAt)}</time>
                </div>
              </div>
              {post.body ? <MentionText body={post.body} mentions={post.mentions} className="ds-post-copy" /> : null}
              {post.poll && <PollCard poll={post.poll} disabled={!viewerReady} onVote={onVotePoll} />}
              <PostActionBar
                liked={post.liked}
                likeCount={post.likeCount}
                commentCount={post.commentCount}
                saved={post.saved}
                commentsOpen
                likeDisabled={!viewerReady || lightboxPending === 'like'}
                showSave={viewerReady}
                onLike={handleLightboxLike}
                onToggleComments={() => setLightboxIndex(null)}
                onSave={onSave}
                onShare={viewerReady && onShareToFeed ? () => setLightboxShareOpen(true) : undefined}
              />
              {lightboxError && <p className="text-meta social-comment-error" role="alert">{lightboxError}</p>}
              {onShareToFeed && (
                <ShareDialog
                  open={lightboxShareOpen}
                  onClose={() => setLightboxShareOpen(false)}
                  title="Share this post"
                  url={shareTargetUrl({ kind: 'post', postId: String(post._id) })}
                  preview={{
                    label: `Post by ${post.authorDisplayName}`,
                    body: post.body ?? '',
                    imageUrl: post.media?.[0]?.url,
                  }}
                  onShareToFeed={onShareToFeed}
                />
              )}
              <div className="social-lightbox-comments">
                {viewerReady && (
                  <form
                    className="social-comment-form"
                    onSubmit={async (event) => {
                      event.preventDefault()
                      setCommenting(true)
                      setCommentError('')
                      try {
                        const body = commentBody.trim()
                        if (!body) return
                        await onComment(body)
                        setCommentBody('')
                      } catch (error) {
                        setCommentError(error instanceof Error ? describeConvexError(error) : 'Comment could not be added.')
                      } finally {
                        setCommenting(false)
                      }
                    }}
                  >
                    <MentionField
                      value={commentBody}
                      onChange={setCommentBody}
                      name="comment-lightbox"
                      className="field"
                      maxLength={500}
                      placeholder="Post your comment"
                      ariaLabel="Comment"
                      emoji
                    />
                    <button disabled={commenting} className="btn btn-social btn-sm">{commenting ? 'Sending...' : 'Comment'}</button>
                  </form>
                )}
                {commentError && <p className="text-meta social-comment-error">{commentError}</p>}
                {commentsStatus === 'LoadingFirstPage' ? (
                  <p className="text-meta">Loading comments...</p>
                ) : comments.length === 0 ? (
                  <p className="text-meta">No comments yet.</p>
                ) : (
                  <>
                    <div className="social-comment-list">
                      {threadedComments?.map(({ comment, position, isLastReply }) => (
                        <CommentRow
                          key={comment._id}
                          comment={comment}
                          focused={String(comment._id) === focusCommentId}
                          threadPosition={position}
                          isLastReply={isLastReply}
                          viewerReady={viewerReady}
                          onReply={(body) => onComment(body, comment._id)}
                          onLike={() => onLikeComment(comment._id)}
                          onEdit={(body) => onEditComment(comment._id, body)}
                          onDelete={() => onDeleteComment(comment._id)}
                          onReport={() => onReportComment(comment._id)}
                        />
                      ))}
                    </div>
                    {commentsStatus === 'CanLoadMore' && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm social-comment-load-more"
                        onClick={() => loadMoreComments(20)}
                      >
                        Load more comments
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        />
      )}
    </>
  )
}

export function CommentRow({
  comment,
  focused = false,
  viewerReady,
  onReply,
  onLike,
  onEdit,
  onDelete,
  onReport,
  threadPosition,
  isLastReply,
}: {
  comment: PostComment
  focused?: boolean
  threadPosition: CommentThreadPosition
  isLastReply: boolean
  viewerReady: boolean
  onReply: (body: string) => Promise<void>
  onLike: () => Promise<void>
  onEdit: (body: string) => Promise<void>
  onDelete: () => Promise<void>
  onReport: () => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [editBody, setEditBody] = useState(comment.body)
  const [replying, setReplying] = useState(false)
  const [replyBody, setReplyBody] = useState('')
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [actionPending, setActionPending] = useState<'delete' | 'edit' | 'like' | 'reply' | 'report' | ''>('')
  const [actionError, setActionError] = useState('')
  const [highlighted, setHighlighted] = useState(false)

  useEffect(() => {
    if (!focused) {
      setHighlighted(false)
      return
    }
    setHighlighted(true)
    const timer = window.setTimeout(() => setHighlighted(false), NOTIFICATION_HIGHLIGHT_MS)
    return () => window.clearTimeout(timer)
  }, [focused])

  function beginEditing() {
    setEditBody(comment.body)
    setActionError('')
    setEditing(true)
  }

  async function reportComment() {
    setActionPending('report')
    setActionError('')
    try {
      await onReport()
    } catch (error) {
      setActionError(error instanceof Error ? describeConvexError(error) : 'Comment could not be reported.')
    } finally {
      setActionPending('')
    }
  }

  function beginReplying() {
    setReplyBody('')
    setActionError('')
    setReplying(true)
  }

  const avatarAction = comment.ownComment ? (
    <Link to="/profile" className="social-comment-avatar-link" aria-label="View your profile">
      <Avatar name={comment.authorDisplayName} src={comment.authorProfileImageUrl} size="small" className="ds-comment-avatar" decorative />
    </Link>
  ) : (
    <Link
      to="/member-profile"
      search={{ userId: comment.authorId }}
      className="social-comment-avatar-link"
      aria-label={`View ${comment.authorDisplayName}'s profile`}
    >
      <Avatar name={comment.authorDisplayName} src={comment.authorProfileImageUrl} size="small" className="ds-comment-avatar" decorative />
    </Link>
  )

  return (
    <CommentBubble
      id={`comment-${comment._id}`}
      className={highlighted ? 'notification-target-highlight' : undefined}
      tabIndex={focused ? -1 : undefined}
      author={comment.authorDisplayName}
      imageUrl={comment.authorProfileImageUrl}
      avatarAction={avatarAction}
      timestamp={formatTime(comment.createdAt)}
      dateTime={new Date(comment.createdAt).toISOString()}
      edited={comment.updatedAt > comment.createdAt}
      threadPosition={threadPosition}
      isLastReply={isLastReply}
      replyContext={comment.parentCommentId && comment.replyToAuthorId ? (
        <span>
          Replying to{' '}
          <Link to="/member-profile" search={{ userId: comment.replyToAuthorId }}>
            {comment.replyToAuthorUsername ? `@${comment.replyToAuthorUsername}` : comment.replyToAuthorDisplayName ?? 'Member'}
          </Link>
        </span>
      ) : undefined}
      actions={viewerReady ? (
        <CommentActionsMenu
          ownedByViewer={comment.ownComment}
          disabled={editing || Boolean(actionPending)}
          onEdit={comment.ownComment ? beginEditing : undefined}
          onDelete={comment.ownComment ? () => setDeleteConfirmOpen(true) : undefined}
          onReport={!comment.ownComment ? () => void reportComment() : undefined}
        />
      ) : undefined}
    >
      <ConfirmationDialog
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        onConfirm={() => {
          setActionPending('delete')
          setActionError('')
          void onDelete()
            .then(() => setDeleteConfirmOpen(false))
            .catch((error) => setActionError(error instanceof Error ? describeConvexError(error) : 'Comment could not be deleted.'))
            .finally(() => setActionPending(''))
        }}
        title="Delete this comment?"
        description="Replies to this comment stay visible. This action cannot be undone."
        confirmLabel="Delete comment"
        busy={actionPending === 'delete'}
      />
      {editing ? (
        <form
          className="social-comment-edit-form"
          onSubmit={async (event) => {
            event.preventDefault()
            setActionPending('edit')
            setActionError('')
            try {
              await onEdit(editBody)
              setEditing(false)
            } catch (error) {
              setActionError(error instanceof Error ? describeConvexError(error) : 'Comment could not be updated.')
            } finally {
              setActionPending('')
            }
          }}
        >
          <MentionField
            value={editBody}
            onChange={setEditBody}
            name="comment-edit"
            className="field"
            maxLength={500}
            placeholder="Update your comment"
            ariaLabel="Edit comment"
            emoji
          />
          <div className="social-comment-edit-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={actionPending === 'edit'}
              onClick={() => {
                setEditing(false)
                setActionError('')
              }}
            >
              Cancel
            </button>
            <button
              className="btn btn-social btn-sm"
              disabled={actionPending === 'edit'}
            >
              {actionPending === 'edit' ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      ) : (
        <MentionText body={withoutLeadingReplyMention(comment.body, comment.replyToAuthorUsername)} mentions={comment.mentions} />
      )}
      {!editing && (
        <div className="social-comment-interactions" aria-label={`Interactions for ${comment.authorDisplayName}'s comment`}>
          {viewerReady && (
            <button
              type="button"
              className="social-comment-interaction"
              onClick={beginReplying}
              disabled={Boolean(actionPending)}
              aria-expanded={replying}
            >
              <MessageCircle size={13} aria-hidden="true" />
              Reply
            </button>
          )}
          <button
            type="button"
            className="social-comment-interaction"
            data-active={comment.liked}
            aria-pressed={comment.liked}
            aria-label={`${comment.liked ? 'Unlike' : 'Like'} ${comment.authorDisplayName}'s comment`}
            disabled={!viewerReady || Boolean(actionPending)}
            onClick={() => {
              setActionPending('like')
              setActionError('')
              void onLike()
                .catch((error) => setActionError(error instanceof Error ? describeConvexError(error) : 'Like could not be updated.'))
                .finally(() => setActionPending(''))
            }}
          >
            <Heart size={13} fill={comment.liked ? 'currentColor' : 'none'} aria-hidden="true" />
            <span>{comment.likeCount > 0 ? comment.likeCount : 'Like'}</span>
          </button>
        </div>
      )}
      {replying && (
        <form
          className="social-comment-reply-form"
          onSubmit={async (event) => {
            event.preventDefault()
            const body = replyBody.trim()
            if (!body) return
            setActionPending('reply')
            setActionError('')
            try {
              await onReply(body)
              setReplying(false)
              setReplyBody('')
            } catch (error) {
              setActionError(error instanceof Error ? describeConvexError(error) : 'Reply could not be added.')
            } finally {
              setActionPending('')
            }
          }}
        >
          <MentionField
            value={replyBody}
            onChange={setReplyBody}
            name={`reply-${comment._id}`}
            className="field"
            maxLength={500}
            placeholder="Write a reply"
            ariaLabel={`Reply to ${comment.authorDisplayName}`}
            autoFocus
            emoji
          />
          <div className="social-comment-edit-actions">
            <button type="button" className="btn btn-ghost btn-sm" disabled={actionPending === 'reply'} onClick={() => setReplying(false)}>Cancel</button>
            <button className="btn btn-social btn-sm" disabled={actionPending === 'reply' || !replyBody.trim()}>{actionPending === 'reply' ? 'Replying...' : 'Reply'}</button>
          </div>
        </form>
      )}
      {actionError && <p className="social-comment-error" role="alert">{actionError}</p>}
    </CommentBubble>
  )
}

function formatTime(timestamp: number) {
  return new Date(timestamp).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
     hour: 'numeric',
    minute: '2-digit',
  })
}
