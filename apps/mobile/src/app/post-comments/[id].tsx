import { activeMentionQuery, arrangeCommentThreads, NOTIFICATION_HIGHLIGHT_MS, withoutLeadingReplyMention, type CommentThreadEntry, type CommentThreadPosition } from '@lets-be-friends/shared'
import type { FunctionReturnType } from 'convex/server'
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import { BlurTargetView } from 'expo-blur'
import { router, useLocalSearchParams, type ErrorBoundaryProps } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native'

import { mobileApi, type CommentId, type PostId } from '@/backend/client'
import { commentAnchorIndex, shouldLoadMoreForCommentAnchor } from '@/data/commentNotificationAnchor'
import { formatMessageTimestamp } from '@/data/messageViewModels'
import { ActionButton } from '@/design-system/atoms/ActionButton'
import { AppIcon } from '@/design-system/atoms/AppIcon'
import { Avatar } from '@/design-system/atoms/Avatar'
import { IconButton } from '@/design-system/atoms/IconButton'
import { AppText } from '@/design-system/atoms/Typography'
import { AppHeader } from '@/design-system/molecules/AppHeader'
import { StateView } from '@/design-system/molecules/StateView'
import { Screen, keyboardAvoidingBehavior } from '@/design-system/templates/Screen'
import { ListRowsSkeleton } from '@/design-system/templates/PageSkeleton'
import { EmojiPickerSheet } from '@/features/emoji/EmojiPickerSheet'
import { insertEmojiAtSelection } from '@/features/emoji/insertEmoji'
import { CommentBubble } from '@/features/social/CommentBubble'
import { CommentActionsMenu } from '@/features/social/CommentActionsMenu'
import { MentionBody } from '@/features/social/MentionBody'
import { PostCard } from '@/features/social/PostCard'
import { PostContent } from '@/features/social/PostContent'
import { PostImageViewer, type PostViewerImage } from '@/features/social/PostImageViewer'
import { NativeVideoViewer } from '@/features/media/NativeVideoViewer'
import { openMemberProfile } from '@/features/social/socialNavigation'
import { useAppTheme } from '@/theme/ThemeProvider'

type RequestedPost = NonNullable<FunctionReturnType<typeof mobileApi.social.requestedPost>>
type PostComment = FunctionReturnType<typeof mobileApi.social.commentPage>['page'][number]

export default function PostCommentsScreen() {
  const params = useLocalSearchParams<{ id?: string; commentId?: string }>()
  const postId = typeof params.id === 'string' ? params.id : ''
  const commentId = typeof params.commentId === 'string' ? params.commentId : ''

  if (!postId) {
    return <CommentsState title="Comments are unavailable" action="Return home" onPress={() => router.replace('/')} />
  }

  return <ReadyPostComments postId={postId as PostId} commentId={commentId || undefined} />
}

function ReadyPostComments({ postId, commentId }: { postId: PostId; commentId?: string }) {
  const theme = useAppTheme()
  const post = useQuery(mobileApi.social.requestedPost, { postId: String(postId) })
  const { results: comments, status, loadMore } = usePaginatedQuery(mobileApi.social.commentPage, { postId }, { initialNumItems: 20 })
  const createComment = useMutation(mobileApi.social.createComment)
  const editComment = useMutation(mobileApi.social.editComment)
  const deletePostComment = useMutation(mobileApi.social.deleteComment)
  const toggleCommentLike = useMutation(mobileApi.social.toggleCommentLike)
  const blurTarget = useRef<View>(null)
  const [viewerImage, setViewerImage] = useState<PostViewerImage | null>(null)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [body, setBody] = useState('')
  const [mentionCaret, setMentionCaret] = useState(0)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const mentionToken = activeMentionQuery(body, mentionCaret)
  const mentionSuggestions = useQuery(mobileApi.social.mentionLookup, mentionToken ? { query: mentionToken } : 'skip')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const threadedComments = useMemo(() => arrangeCommentThreads(comments), [comments])
  const listRef = useRef<FlatList<CommentThreadEntry<PostComment>>>(null)
  const [highlightedCommentId, setHighlightedCommentId] = useState<string | null>(null)
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const handledCommentId = useRef<string | null>(null)
  const paginationAttempts = useRef(0)

  useEffect(() => {
    handledCommentId.current = null
    paginationAttempts.current = 0
    setHighlightedCommentId(null)
    if (highlightTimer.current) {
      clearTimeout(highlightTimer.current)
      highlightTimer.current = null
    }
  }, [commentId])

  useEffect(() => () => {
    if (highlightTimer.current) clearTimeout(highlightTimer.current)
  }, [])

  useEffect(() => {
    if (!commentId || handledCommentId.current === commentId) return
    const index = commentAnchorIndex(threadedComments, commentId)
    if (index === -1) {
      // The comment might be on a page that is not loaded yet. Bound the
      // catch-up so an old or deleted comment cannot keep loading forever.
      if (shouldLoadMoreForCommentAnchor({
        commentId,
        index,
        status,
        attempts: paginationAttempts.current,
      })) {
        paginationAttempts.current += 1
        loadMore(20)
      }
      return
    }
    handledCommentId.current = commentId
    const scrollTimer = setTimeout(() => {
      listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 })
      setHighlightedCommentId(commentId)
      AccessibilityInfo.announceForAccessibility('Comment opened from a notification')
    }, 120)
    if (highlightTimer.current) clearTimeout(highlightTimer.current)
    highlightTimer.current = setTimeout(() => setHighlightedCommentId(null), 120 + NOTIFICATION_HIGHLIGHT_MS)
  }, [commentId, loadMore, status, threadedComments])

  function openVideo(url: string) {
    setError('')
    setVideoUrl(url)
  }

  function insertMention(username: string) {
    const before = body.slice(0, mentionCaret).replace(/@[a-z0-9_]*$/i, `@${username} `)
    const next = before + body.slice(mentionCaret)
    setBody(next)
    setMentionCaret(before.length)
  }

  function openEmoji() {
    Keyboard.dismiss()
    setEmojiOpen(true)
  }

  function insertCommentEmoji(emoji: string) {
    const next = insertEmojiAtSelection(body, emoji, mentionCaret, mentionCaret)
    setBody(next.value)
    setMentionCaret(next.caret)
  }

  async function submit() {
    const trimmed = body.trim()
    if (!trimmed || trimmed.length > 500 || busy) return
    setBusy(true)
    setError('')
    try {
      await createComment({ postId, body: trimmed })
      setBody('')
    } catch {
      setError('Your comment could not be posted.')
    } finally {
      setBusy(false)
    }
  }

  const composer = (
    <View style={styles.commentComposer}>
      <TextInput
        accessibilityLabel="Write a comment"
        value={body}
        onChangeText={(value) => { setBody(value); setError(''); setMentionCaret(value.length) }}
        onSelectionChange={(event) => setMentionCaret(event.nativeEvent.selection.start)}
        placeholder="Write a respectful comment"
        placeholderTextColor={theme.colors.textMuted}
        multiline
        maxLength={501}
        style={[styles.commentInput, theme.typography.body, { color: theme.colors.text, borderColor: body.length > 500 ? theme.colors.danger : theme.colors.border, backgroundColor: theme.colors.surfaceRaised }]}
      />
      {mentionToken && mentionSuggestions && mentionSuggestions.length > 0 ? (
        <View style={[styles.mentionMenu, { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceRaised }]}>
          {mentionSuggestions.map((suggestion) => (
            <Pressable
              key={suggestion.userId}
              accessibilityRole="button"
              accessibilityLabel={`Mention ${suggestion.displayName} as ${suggestion.username}`}
              onPress={() => insertMention(suggestion.username)}
              style={({ pressed }) => [styles.mentionOption, pressed && styles.pressed]}
            >
              <Avatar name={suggestion.displayName} size={28} />
              <View style={styles.mentionOptionCopy}>
                <AppText variant="bodyStrong" numberOfLines={1}>{suggestion.displayName}</AppText>
                <AppText variant="caption" color={theme.colors.socialText}>@{suggestion.username}</AppText>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={styles.composerAction}>
        <View style={styles.composerMeta}>
          <IconButton label="Add emoji" icon="happy-outline" tone="neutral" onPress={openEmoji} style={styles.emojiButton} />
          <AppText variant="caption" color={body.length > 500 ? theme.colors.danger : theme.colors.textMuted}>{body.length}/500</AppText>
        </View>
        <ActionButton label={busy ? 'Posting comment' : 'Post comment'} onPress={() => void submit()} disabled={busy || !body.trim() || body.length > 500} intent="social" />
      </View>
      {error ? <AppText accessibilityRole="alert" color={theme.colors.danger}>{error}</AppText> : null}
    </View>
  )

  return (
    <View style={styles.route}>
      <KeyboardAvoidingView style={styles.route} behavior={keyboardAvoidingBehavior(Platform.OS)}>
        <BlurTargetView
          ref={blurTarget}
          importantForAccessibility={viewerImage ? 'no-hide-descendants' : 'auto'}
          style={styles.blurTarget}
        >
          <Screen scroll={false} contentStyle={styles.screen} footer={composer}>
            <AppHeader title="Comments" back onBack={() => router.back()} />
            <FlatList
              ref={listRef}
              style={styles.commentScroll}
              contentContainerStyle={styles.commentList}
              keyboardShouldPersistTaps="handled"
              data={threadedComments}
              keyExtractor={({ comment }) => String(comment._id)}
              onScrollToIndexFailed={(info) => {
                listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true })
                setTimeout(() => listRef.current?.scrollToIndex({ index: info.index, animated: true, viewPosition: 0.5 }), 320)
              }}
              onEndReached={() => { if (status === 'CanLoadMore') loadMore(20) }}
              onEndReachedThreshold={0.4}
              ListHeaderComponent={(
                <View style={styles.threadHeader}>
                  {post === undefined ? (
                    <ListRowsSkeleton count={2} />
                  ) : post === null ? (
                    <StateView embedded title="This post is no longer available" />
                  ) : (
                    <CommentsPost
                      post={post}
                      onOpenImage={setViewerImage}
                      onOpenVideo={(url) => openVideo(url)}
                    />
                  )}
                  <AppText variant="bodyStrong">Comments</AppText>
                </View>
              )}
              ListEmptyComponent={status === 'LoadingFirstPage' ? (
                <ListRowsSkeleton count={4} />
              ) : <AppText color={theme.colors.textMuted}>No comments yet.</AppText>}
              renderItem={({ item: { comment, position, isLastReply } }) => (
                <CommentThreadRow
                  comment={comment}
                  threadPosition={position}
                  isLastReply={isLastReply}
                  highlighted={highlightedCommentId === String(comment._id)}
                  onReply={(nextBody) => createComment({ postId, parentCommentId: comment._id as CommentId, body: nextBody })}
                  onLike={() => toggleCommentLike({ commentId: comment._id as CommentId })}
                  onEdit={(nextBody) => editComment({ commentId: comment._id as CommentId, body: nextBody })}
                  onDelete={() => deletePostComment({ commentId: comment._id as CommentId })}
                />
              )}
              ListFooterComponent={status === 'LoadingMore' ? <AppText variant="caption" color={theme.colors.textMuted}>Loading more comments.</AppText> : null}
            />
          </Screen>
        </BlurTargetView>
      </KeyboardAvoidingView>
      <PostImageViewer image={viewerImage} blurTarget={blurTarget} onClose={() => setViewerImage(null)} />
      <NativeVideoViewer url={videoUrl} onClose={() => setVideoUrl(null)} />
      <EmojiPickerSheet
        visible={emojiOpen}
        onClose={() => setEmojiOpen(false)}
        onSelect={insertCommentEmoji}
      />
    </View>
  )
}

function CommentThreadRow({ comment, threadPosition, isLastReply, highlighted, onReply, onLike, onEdit, onDelete }: {
  comment: PostComment
  threadPosition: CommentThreadPosition
  isLastReply: boolean
  highlighted: boolean
  onReply: (body: string) => Promise<unknown>
  onLike: () => Promise<unknown>
  onEdit: (body: string) => Promise<unknown>
  onDelete: () => Promise<unknown>
}) {
  const theme = useAppTheme()
  const [replying, setReplying] = useState(false)
  const [replyBody, setReplyBody] = useState('')
  const [replySelection, setReplySelection] = useState(0)
  const [replyEmojiOpen, setReplyEmojiOpen] = useState(false)
  const [pending, setPending] = useState<'like' | 'reply' | ''>('')
  const [error, setError] = useState('')
  const openProfile = () => router.push({ pathname: '/member-profile/[id]', params: { id: String(comment.authorId) } })
  const profileLabel = `View ${comment.authorDisplayName}'s profile`

  function startReply() {
    setReplyBody('')
    setReplySelection(0)
    setError('')
    setReplying(true)
  }

  function openReplyEmoji() {
    Keyboard.dismiss()
    setReplyEmojiOpen(true)
  }

  function insertReplyEmoji(emoji: string) {
    const next = insertEmojiAtSelection(replyBody, emoji, replySelection, replySelection)
    setReplyBody(next.value)
    setReplySelection(next.caret)
  }

  async function submitReply() {
    const trimmed = replyBody.trim()
    if (!trimmed || trimmed.length > 500 || pending) return
    setPending('reply')
    setError('')
    try {
      await onReply(trimmed)
      setReplyBody('')
      setReplying(false)
    } catch {
      setError('Your reply could not be posted.')
    } finally {
      setPending('')
    }
  }

  async function toggleLike() {
    if (pending) return
    setPending('like')
    setError('')
    try {
      await onLike()
    } catch {
      setError('The like could not be updated.')
    } finally {
      setPending('')
    }
  }

  return (
    <>
      <CommentBubble
        author={comment.authorDisplayName}
        imageUrl={comment.authorProfileImageUrl}
        timestamp={formatMessageTimestamp(comment.createdAt)}
        threadPosition={threadPosition}
        isLastReply={isLastReply}
        highlighted={highlighted}
        replyContext={comment.parentCommentId && comment.replyToAuthorId ? (
          <AppText variant="caption" color={theme.colors.textMuted}>
            Replying to{' '}
            <AppText
              accessibilityRole="link"
              onPress={() => openMemberProfile(String(comment.replyToAuthorId))}
              variant="caption"
              color={theme.colors.socialText}
            >
              {comment.replyToAuthorUsername ? `@${comment.replyToAuthorUsername}` : comment.replyToAuthorDisplayName ?? 'Member'}
            </AppText>
          </AppText>
        ) : undefined}
        avatarAction={(
          <Pressable accessibilityRole="button" accessibilityLabel={profileLabel} onPress={openProfile} hitSlop={10} style={({ pressed }) => pressed && styles.pressed}>
            <Avatar uri={comment.authorProfileImageUrl} name={comment.authorDisplayName} size={36} />
          </Pressable>
        )}
        authorAction={(
          <Pressable accessibilityRole="button" accessibilityLabel={profileLabel} onPress={openProfile} hitSlop={10} style={({ pressed }) => [styles.commentAuthor, pressed && styles.pressed]}>
            <AppText variant="bodyStrong" numberOfLines={1}>{comment.authorDisplayName}</AppText>
          </Pressable>
        )}
        action={(
          <CommentActionsMenu
            ownComment={comment.ownComment}
            commentId={String(comment._id)}
            body={comment.body}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        )}
      >
        <MentionBody body={withoutLeadingReplyMention(comment.body, comment.replyToAuthorUsername)} mentions={comment.mentions} />
        <View style={styles.commentInteractions} accessibilityLabel={`Interactions for ${comment.authorDisplayName}'s comment`}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Reply to ${comment.authorDisplayName}`}
            accessibilityState={{ disabled: Boolean(pending), expanded: replying }}
            disabled={Boolean(pending)}
            onPress={startReply}
            hitSlop={8}
            style={({ pressed }) => [styles.commentInteraction, pressed && styles.pressed]}
          >
            <AppIcon name="chatbubble-outline" size={14} color={theme.colors.textMuted} />
            <AppText variant="caption" color={theme.colors.textMuted}>Reply</AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${comment.liked ? 'Unlike' : 'Like'} ${comment.authorDisplayName}'s comment`}
            accessibilityState={{ disabled: Boolean(pending), selected: comment.liked }}
            disabled={Boolean(pending)}
            onPress={() => void toggleLike()}
            hitSlop={8}
            style={({ pressed }) => [styles.commentInteraction, pressed && styles.pressed]}
          >
            <AppIcon name={comment.liked ? 'heart' : 'heart-outline'} size={14} color={comment.liked ? theme.colors.socialText : theme.colors.textMuted} />
            <AppText variant="caption" color={comment.liked ? theme.colors.socialText : theme.colors.textMuted}>{comment.likeCount > 0 ? String(comment.likeCount) : 'Like'}</AppText>
          </Pressable>
        </View>
        {replying ? (
          <View style={styles.replyComposer}>
            <TextInput
              accessibilityLabel={`Reply to ${comment.authorDisplayName}`}
              autoFocus
              value={replyBody}
              onChangeText={(value) => { setReplyBody(value); setError('') }}
              onSelectionChange={(event) => setReplySelection(event.nativeEvent.selection.start)}
              placeholder="Write a reply"
              placeholderTextColor={theme.colors.textMuted}
              maxLength={501}
              multiline
              style={[styles.replyInput, theme.typography.body, { color: theme.colors.text, borderColor: replyBody.length > 500 ? theme.colors.danger : theme.colors.border, backgroundColor: theme.colors.surfaceRaised }]}
            />
            <View style={styles.replyActions}>
              <IconButton label="Add emoji" icon="happy-outline" tone="neutral" onPress={openReplyEmoji} style={styles.replyEmojiButton} />
              <Pressable accessibilityRole="button" accessibilityLabel="Cancel reply" disabled={pending === 'reply'} onPress={() => setReplying(false)} hitSlop={8}>
                <AppText variant="caption" color={theme.colors.textMuted}>Cancel</AppText>
              </Pressable>
              <ActionButton label={pending === 'reply' ? 'Replying' : 'Reply'} onPress={() => void submitReply()} disabled={pending === 'reply' || !replyBody.trim() || replyBody.length > 500} intent="social" compact />
            </View>
          </View>
        ) : null}
        {error ? <AppText accessibilityRole="alert" variant="caption" color={theme.colors.danger}>{error}</AppText> : null}
      </CommentBubble>
      <EmojiPickerSheet
        visible={replyEmojiOpen}
        onClose={() => setReplyEmojiOpen(false)}
        onSelect={insertReplyEmoji}
      />
    </>
  )
}

function CommentsPost({ post, onOpenImage, onOpenVideo }: {
  post: RequestedPost
  onOpenImage: (image: PostViewerImage) => void
  onOpenVideo: (url: string) => void
}) {
  const openAuthorProfile = () => openMemberProfile(
    String(post.authorId),
    post.authorCompanionProfileId ? String(post.authorCompanionProfileId) : undefined,
  )
  const profileLabel = `View ${post.authorDisplayName}'s profile`

  return (
    <PostCard
      author={post.authorDisplayName}
      imageUrl={post.authorProfileImageUrl}
      timestamp={formatMessageTimestamp(post.createdAt)}
      avatarAction={(
        <Pressable accessibilityRole="button" accessibilityLabel={profileLabel} onPress={openAuthorProfile} style={({ pressed }) => pressed && styles.pressed}>
          <Avatar uri={post.authorProfileImageUrl} name={post.authorDisplayName} size={42} />
        </Pressable>
      )}
      authorAction={(
        <Pressable accessibilityRole="button" accessibilityLabel={profileLabel} onPress={openAuthorProfile} style={({ pressed }) => [styles.postAuthor, pressed && styles.pressed]}>
          <AppText variant="bodyStrong" numberOfLines={1}>{post.authorDisplayName}</AppText>
        </Pressable>
      )}
    >
      <View style={styles.postBody}>
        <PostContent
          body={post.body}
          mentions={post.mentions}
          media={post.media}
          imagePressContext="comments"
          onOpenImage={(item, index, total, images) => onOpenImage({ url: item.url, index, total, images })}
          onOpenVideo={onOpenVideo}
        />
      </View>
    </PostCard>
  )
}

function CommentsState({ title, action, onPress }: { title: string; action: string; onPress: () => void }) {
  return <Screen contentStyle={styles.state}><StateView title={title} actionLabel={action} onAction={onPress} intent="social" /></Screen>
}

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return <CommentsState title="Comments could not be loaded" action="Try again" onPress={retry} />
}

const styles = StyleSheet.create({
  route: { flex: 1 },
  blurTarget: { flex: 1 },
  screen: { paddingBottom: 0 },
  state: { flexGrow: 1, justifyContent: 'center' },

  commentScroll: { flex: 1 },
  commentList: { gap: 0, paddingBottom: 20 },
  threadHeader: { gap: 12, paddingBottom: 2 },
  postBody: { minWidth: 0, gap: 4 },
  postAuthor: { maxWidth: '62%', flexShrink: 1 },
  commentAuthor: { maxWidth: '45%', flexShrink: 1 },
  commentInteractions: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 2 },
  commentInteraction: { minWidth: 32, minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, justifyContent: 'center' },
  replyComposer: { gap: 6, paddingTop: 2, paddingBottom: 4 },
  replyInput: { minHeight: 54, maxHeight: 96, borderWidth: 1, borderRadius: 10, padding: 10, textAlignVertical: 'top' },
  replyActions: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 14 },
  replyEmojiButton: { width: 36, height: 36, marginRight: 'auto' },
  commentComposer: { gap: 8 },
  commentInput: { minHeight: 64, maxHeight: 112, borderWidth: 1, borderRadius: 12, padding: 12, textAlignVertical: 'top' },
  mentionMenu: { borderWidth: 1, borderRadius: 12, padding: 6, gap: 2, maxHeight: 160 },
  mentionOption: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 8, borderRadius: 8 },
  mentionOptionCopy: { flex: 1, gap: 1 },
  composerAction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  composerMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  emojiButton: { width: 40, height: 40 },
  pressed: { opacity: 0.68 },
})
