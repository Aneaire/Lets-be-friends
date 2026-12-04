// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('emoji-picker-react', () => ({
  default: ({
    onEmojiClick,
  }: {
    onEmojiClick: (emojiData: { emoji: string }, event: MouseEvent) => void
  }) => (
    <button type="button" onClick={() => onEmojiClick({ emoji: '😀' }, new MouseEvent('click'))}>
      Insert smile
    </button>
  ),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, search, ...props }: { children: ReactNode; to: string; search?: Record<string, unknown>; 'aria-label'?: string }) => (
    <a href={to} data-search={search ? JSON.stringify(search) : undefined} {...props}>{children}</a>
  ),
}))

import { ProfileContentPanel } from '../../src/features/profile/ProfileContentPanel'

afterEach(cleanup)

const posts = [{
  _id: 'post-1',
  body: 'A quiet creative session can be social too.',
  createdAt: Date.UTC(2026, 7, 23, 8, 13),
  media: [],
  likeCount: 2,
  commentCount: 1,
  liked: false,
  saved: false,
}]

const reviews = [{
  _id: 'review-1',
  body: 'The photo walk was comfortable and easy to follow.',
  createdAt: Date.UTC(2026, 7, 19, 14, 13),
  rating: 5,
  reviewerDisplayName: 'Angelo Santiago',
  reviewerProfileImageUrl: '/angelo.jpg',
  likeCount: 2,
  liked: false,
  commentCount: 1,
  comments: [{
    _id: 'comment-1',
    body: 'This sounds like a thoughtful plan.',
    createdAt: Date.UTC(2026, 7, 20, 14, 13),
    authorDisplayName: 'Mara Reyes',
  }],
  saved: false,
}]

describe('ProfileContentPanel', () => {
  it('shows the standard post actions and delegates like, comment, and save', async () => {
    const onLikePost = vi.fn().mockResolvedValue(true)
    const onSavePost = vi.fn().mockResolvedValue(true)
    const onOpenPostComments = vi.fn()

    render(
      <ProfileContentPanel
        ownerName="Mara"
        posts={posts}
        reviews={[]}
        onLikePost={onLikePost}
        onSavePost={onSavePost}
        onOpenPostComments={onOpenPostComments}
      />,
    )

    expect(screen.getByLabelText('Post actions')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Appreciate post' }))
    await waitFor(() => expect(onLikePost).toHaveBeenCalledWith(posts[0]))
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 comment' }))
    expect(onOpenPostComments).toHaveBeenCalledWith(posts[0])
    fireEvent.click(screen.getByRole('button', { name: 'Save post' }))
    await waitFor(() => expect(onSavePost).toHaveBeenCalledWith(posts[0]))
  })

  it('shows a post action error without leaving the action busy', async () => {
    const onLikePost = vi.fn().mockRejectedValue(new Error('Like is unavailable.'))
    render(
      <ProfileContentPanel
        ownerName="Mara"
        posts={posts}
        reviews={[]}
        onLikePost={onLikePost}
      />,
    )

    const likeButton = screen.getByRole('button', { name: 'Appreciate post' })
    fireEvent.click(likeButton)
    await waitFor(() => expect(screen.getByText('Like is unavailable.')).toBeTruthy())
    expect(likeButton.hasAttribute('disabled')).toBe(false)
  })

  it('shows reviewer identity, five stars, and working social actions', async () => {
    const onSave = vi.fn()
    const onLike = vi.fn().mockResolvedValue(true)
    const onComment = vi.fn().mockResolvedValue('comment-2')
    render(
      <ProfileContentPanel
        ownerName="Mara"
        posts={posts}
        reviews={reviews}
        rating={4.9}
        reviewCount={21}
        onLikeReview={onLike}
        onCommentReview={onComment}
        reviewAction={(review) => (
          <button type="button" onClick={() => onSave(review._id)}>Save rating</button>
        )}
      />,
    )

    expect(screen.getByRole('tablist', { name: 'Mara profile content' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Posts' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('A quiet creative session can be social too.')).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: 'Reviews' }))

    expect(screen.getByRole('tab', { name: 'Reviews' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByLabelText('4.9 out of 5 from 21 reviews')).toBeTruthy()
    expect(screen.getByText('Angelo Santiago')).toBeTruthy()
    expect(document.querySelector('.profile-review-author-row .ds-avatar img')?.getAttribute('src')).toBe('/angelo.jpg')
    expect(screen.getByLabelText('5 out of 5 stars').querySelectorAll('.profile-review-star')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: 'Save rating' }))
    expect(onSave).toHaveBeenCalledWith('review-1')
    fireEvent.click(screen.getByRole('button', { name: 'Appreciate post' }))
    await waitFor(() => expect(onLike).toHaveBeenCalledWith(reviews[0]))
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 comment' }))
    expect(screen.getByText('This sounds like a thoughtful plan.')).toBeTruthy()
    expect(screen.getByLabelText("View Mara Reyes's profile").getAttribute('href')).toBe('/member-profile')
    fireEvent.change(screen.getByRole('textbox', { name: "Comment on Angelo Santiago's review" }), { target: { value: 'I agree.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Post' }))
    await waitFor(() => expect(onComment).toHaveBeenCalledWith(reviews[0], 'I agree.'))
  })

  it('asks for confirmation before deleting only your own review comment', async () => {
    const onDelete = vi.fn().mockResolvedValue(true)
    const ownCommentReviews = [{
      ...reviews[0],
      commentCount: 2,
      comments: [
        {
          _id: 'comment-own',
          body: 'My own note on this review.',
          createdAt: Date.UTC(2026, 7, 21, 14, 13),
          authorDisplayName: 'Mara Reyes',
          ownComment: true,
        },
        {
          _id: 'comment-other',
          body: 'Another member note.',
          createdAt: Date.UTC(2026, 7, 21, 15, 13),
          authorDisplayName: 'Alex Rivera',
          ownComment: false,
        },
      ],
    }]
    render(
      <ProfileContentPanel
        ownerName="Mara"
        posts={posts}
        reviews={ownCommentReviews}
        onDeleteReviewComment={onDelete}
      />,
    )

    fireEvent.click(screen.getByRole('tab', { name: 'Reviews' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show 2 comments' }))
    expect(screen.getByText('My own note on this review.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: "Delete your comment on Angelo Santiago's review" })).toBeTruthy()
    expect(screen.queryAllByRole('button', { name: /Delete your comment/ })).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: "Delete your comment on Angelo Santiago's review" }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Delete comment' }))
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith(ownCommentReviews[0], 'comment-own'))
  })

  it('supports arrow, Home, and End navigation between tabs', () => {
    render(
      <ProfileContentPanel
        ownerName="Mara"
        posts={posts}
        reviews={reviews}
      />,
    )

    const postsTab = screen.getByRole('tab', { name: 'Posts' })
    fireEvent.keyDown(postsTab, { key: 'End' })
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Reviews' }))

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Reviews' }), { key: 'Home' })
    expect(document.activeElement).toBe(postsTab)
    expect(postsTab.getAttribute('aria-selected')).toBe('true')
  })

  it('hides review comment deletion when no delete handler is provided', () => {
    const deletableReviews = [{
      ...reviews[0],
      comments: [{
        _id: 'comment-own',
        body: 'My own note on this review.',
        createdAt: Date.UTC(2026, 7, 21, 14, 13),
        authorDisplayName: 'Mara Reyes',
        ownComment: true,
      }],
    }]
    render(
      <ProfileContentPanel
        ownerName="Mara"
        posts={posts}
        reviews={deletableReviews}
      />,
    )

    fireEvent.click(screen.getByRole('tab', { name: 'Reviews' }))
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 comment' }))
    expect(screen.getByText('My own note on this review.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Delete your comment/ })).toBeNull()
  })

  it('explains when reviews do not apply to a member profile', () => {
    render(
      <ProfileContentPanel
        ownerName="Alex"
        posts={[]}
        reviews={null}
        unavailableReviewsTitle="Reviews are not available for this member profile."
        unavailableReviewsDescription="Reviews appear when a member has an approved Companion profile."
      />,
    )

    expect(screen.getByText('No posts yet.')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Reviews' }))
    expect(screen.getByText('Reviews are not available for this member profile.')).toBeTruthy()
    expect(screen.getByText('Reviews appear when a member has an approved Companion profile.')).toBeTruthy()
  })

  it('uses the shared PostCard body and media spacing for profile posts', () => {
    const mediaPosts = [
      {
        _id: 'post-with-media',
        body: 'my babies',
        createdAt: Date.UTC(2026, 7, 28, 8, 10),
        media: [{ storageId: 'image-1', kind: 'image', url: 'https://example.com/cat.jpg' } as const],
        likeCount: 2,
        commentCount: 1,
        liked: false,
        saved: false,
      },
      {
        _id: 'post-image-only',
        createdAt: Date.UTC(2026, 7, 27, 8, 10),
        media: [{ storageId: 'image-2', kind: 'image', url: 'https://example.com/cats.jpg' } as const],
        likeCount: 0,
        commentCount: 0,
        liked: false,
        saved: false,
      },
    ]
    render(
      <ProfileContentPanel
        ownerName="Angelo Santiago"
        posts={mediaPosts}
        reviews={[]}
      />,
    )

    const list = document.querySelector('.profile-post-list')
    expect(list).toBeTruthy()
    expect(list?.querySelectorAll('.profile-post-card')).toHaveLength(2)

    const body = list?.querySelector('.profile-post-card .ds-post-body > .ds-post-copy')
    expect(body?.textContent).toBe('my babies')
    const media = body?.nextElementSibling
    expect(media?.classList.contains('social-media-grid')).toBe(true)
  })

  it('renders the owner image on every profile post card identity', () => {
    render(
      <ProfileContentPanel
        ownerName="Angelo Santiago"
        ownerImageUrl="/angelo.jpg"
        posts={posts}
        reviews={[]}
      />,
    )

    const avatar = document.querySelector('.profile-post-card .ds-post-avatar img')
    expect(avatar?.getAttribute('src')).toBe('/angelo.jpg')
    expect(avatar?.closest('.avatar')?.classList.contains('ds-post-avatar-round')).toBe(true)
  })

  it('renders posts and reviews without panel headings or home actions', () => {
    render(
      <ProfileContentPanel
        ownerName="Angelo Santiago"
        posts={posts}
        reviews={reviews}
        rating={4.9}
        reviewCount={21}
      />,
    )

    expect(document.querySelector('.profile-tab-panel-header')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Posts' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Open Home' })).toBeNull()
    expect(document.querySelector('.profile-post-list .profile-post-card')).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: 'Reviews' }))
    expect(screen.queryByRole('heading', { name: 'Reviews' })).toBeNull()
    expect(screen.getByLabelText('4.9 out of 5 from 21 reviews')).toBeTruthy()
    expect(document.querySelector('.profile-review-list .profile-review-card')).toBeTruthy()
  })

  it('offers the same post menu and share action as the feed', async () => {
    const onReportPost = vi.fn().mockResolvedValue(true)
    const onSharePostToFeed = vi.fn().mockResolvedValue(true)
    const otherMemberPost = [{
      ...posts[0],
      authorId: 'member-2',
      authorDisplayName: 'Niko Santiago',
      ownPost: false,
    }]
    render(
      <ProfileContentPanel
        ownerName="Niko Santiago"
        posts={otherMemberPost}
        reviews={[]}
        onLikePost={vi.fn().mockResolvedValue(true)}
        onReportPost={onReportPost}
        onSharePostToFeed={onSharePostToFeed}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Post options' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Report post' }))
    await waitFor(() => expect(onReportPost).toHaveBeenCalledWith(otherMemberPost[0]))

    fireEvent.click(screen.getByRole('button', { name: 'Share post' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Share to feed' }))
    await waitFor(() => expect(onSharePostToFeed).toHaveBeenCalledWith(otherMemberPost[0], ''))
  })

  it('edits and deletes your own post from the shared menu', async () => {
    const onEditPost = vi.fn().mockResolvedValue(true)
    const onDeletePost = vi.fn().mockResolvedValue(true)
    const ownPost = [{ ...posts[0], authorId: 'member-1', ownPost: true }]
    render(
      <ProfileContentPanel
        ownerName="Mara"
        posts={ownPost}
        reviews={[]}
        onLikePost={vi.fn().mockResolvedValue(true)}
        onEditPost={onEditPost}
        onDeletePost={onDeletePost}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Post options' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit post' }))
    const editor = screen.getByRole('textbox', { name: 'Edit post' })
    fireEvent.change(editor, { target: { value: 'A quieter creative session.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onEditPost).toHaveBeenCalledWith(ownPost[0], 'A quieter creative session.'))

    fireEvent.click(screen.getByRole('button', { name: 'Post options' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete post' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete post' }))
    await waitFor(() => expect(onDeletePost).toHaveBeenCalledWith(ownPost[0]))
  })

  it('inserts an emoji into the edit post body and saves the updated body', async () => {
    const onEditPost = vi.fn().mockResolvedValue(true)
    const ownPost = [{ ...posts[0], authorId: 'member-1', ownPost: true }]
    render(
      <ProfileContentPanel
        ownerName="Mara"
        posts={ownPost}
        reviews={[]}
        onLikePost={vi.fn().mockResolvedValue(true)}
        onEditPost={onEditPost}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Post options' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit post' }))

    const editor = screen.getByRole('textbox', { name: 'Edit post' }) as HTMLTextAreaElement
    fireEvent.change(editor, { target: { value: 'A quieter session' } })
    editor.focus()
    editor.setSelectionRange(9, 9)

    fireEvent.click(screen.getByRole('button', { name: 'Add emoji' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Insert smile' }))

    expect(editor.value).toBe('A quieter😀 session')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onEditPost).toHaveBeenCalledWith(ownPost[0], 'A quieter😀 session'))
  })

  it('renders and records poll votes on profile posts', async () => {
    const onVotePoll = vi.fn().mockResolvedValue(true)
    const pollPost = [{
      ...posts[0],
      authorId: 'member-2',
      poll: {
        question: 'Which plan sounds best?',
        options: [
          { id: 'walk', label: 'Photo walk', voteCount: 1, percentage: 50 },
          { id: 'coffee', label: 'Coffee chat', voteCount: 1, percentage: 50 },
        ],
        totalVotes: 2,
        closed: false,
      },
    }]
    render(
      <ProfileContentPanel
        ownerName="Niko Santiago"
        posts={pollPost}
        reviews={[]}
        onLikePost={vi.fn().mockResolvedValue(true)}
        onVotePoll={onVotePoll}
      />,
    )

    expect(screen.getByRole('region', { name: 'Poll: Which plan sounds best?' })).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: /Coffee chat/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Vote' }))
    await waitFor(() => expect(onVotePoll).toHaveBeenCalledWith(pollPost[0], 'coffee'))
  })

  it('uses the shared PostCard layout and renders shared post and review embeds', () => {
    const sharedPosts = [{
      _id: 'post-share',
      createdAt: Date.UTC(2026, 7, 28, 8, 10),
      media: [],
      likeCount: 0,
      commentCount: 0,
      liked: false,
      saved: false,
      body: 'Sharing something worth seeing.',
      sharedPost: {
        authorId: 'user-original',
        authorDisplayName: 'Original Author',
        authorProfileImageUrl: null,
        createdAt: Date.UTC(2026, 7, 20, 8, 10),
        body: 'An embedded original post.',
        media: [],
      },
      sharedReview: {
        reviewerId: 'user-reviewer',
        reviewerDisplayName: 'Reviewer Name',
        rating: 4,
        body: 'An embedded review body.',
        imageUrl: null,
      },
    }]
    render(
      <ProfileContentPanel
        ownerName="Angelo Santiago"
        posts={sharedPosts}
        reviews={[]}
      />,
    )

    const card = document.querySelector('.profile-post-list .profile-post-card')
    expect(card?.classList.contains('ds-post-card')).toBe(true)
    expect(card?.querySelector('header.ds-post-head')).toBeTruthy()
    expect(card?.querySelector('.ds-post-body')).toBeTruthy()
    expect(screen.getByRole('article', { name: 'Shared post by Original Author' })).toBeTruthy()
    expect(screen.getByText('An embedded original post.')).toBeTruthy()
    expect(screen.getByRole('article', { name: 'Shared review by Reviewer Name' })).toBeTruthy()
    expect(screen.getByText('An embedded review body.')).toBeTruthy()
    expect(screen.getByLabelText('4 out of 5 stars')).toBeTruthy()
  })
})

it('opens and focuses the notified comment after review data loads', async () => {
  const scroll = vi.fn()
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const { rerender } = render(<ProfileContentPanel ownerName="Mara" posts={[]} reviews={undefined} focusedReviewId="review-1" focusedCommentId="comment-1" />)
  rerender(<ProfileContentPanel ownerName="Mara" posts={[]} reviews={reviews} focusedReviewId="review-1" focusedCommentId="comment-1" />)
  await waitFor(() => expect(document.activeElement?.id).toBe('review-comment-comment-1'))
  expect(screen.getByText('This sounds like a thoughtful plan.')).toBeTruthy()
  expect(scroll).toHaveBeenCalled()
  vi.unstubAllGlobals()
})
