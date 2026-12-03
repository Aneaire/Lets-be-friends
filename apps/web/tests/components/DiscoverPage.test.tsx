// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { MouseEvent, ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const directory = vi.hoisted(() => ({
  status: 'Exhausted' as 'LoadingFirstPage' | 'CanLoadMore' | 'LoadingMore' | 'Exhausted',
  results: [] as unknown[],
  loadMore: vi.fn(),
}))

const sentinel = vi.hoisted(() => ({ inView: false }))

const baseResults = [
  {
    _id: 'reviewed-companion',
    kind: 'companion',
    displayName: 'Reviewed Companion',
    city: 'Makati',
    mode: 'both',
    rating: 4.8,
    reviewCount: 6,
    intro: 'Coffee and conversation.',
    strengths: [],
  },
  {
    _id: 'new-companion',
    kind: 'companion',
    displayName: 'New Companion',
    city: 'Manila',
    mode: 'online',
    rating: 0,
    reviewCount: 0,
    intro: 'Online company.',
    strengths: [],
  },
  {
    _id: 'reviewed-member',
    kind: 'member',
    displayName: 'Reviewed Member',
    city: 'Pasig',
    mode: 'online',
    rating: 5,
    reviewCount: 2,
    intro: 'A community member.',
    strengths: [],
  },
]

vi.mock('../../convex/_generated/api', () => ({
  api: {
    companions: { listExploreDirectoryPage: 'companions.listExploreDirectoryPage' },
    social: { toggleFollow: 'social.toggleFollow' },
  },
}))

vi.mock('convex/react', () => ({
  useMutation: () => vi.fn(),
  usePaginatedQuery: () => ({ results: directory.results, status: directory.status, loadMore: directory.loadMore }),
}))

vi.mock('@clerk/react', () => ({ useAuth: () => ({ isSignedIn: true }) }))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: unknown) => options,
  Link: ({ to, onClick, children, ...props }: {
    to: string
    onClick?: (event: MouseEvent<HTMLAnchorElement>) => void
    children: ReactNode
  }) => (
    <a
      href={to}
      onClick={(event) => {
        event.preventDefault()
        onClick?.(event)
      }}
      {...props}
    >
      {children}
    </a>
  ),
}))

vi.mock('../../src/design-system/organisms/CompanionListItem', () => ({
  CompanionListItem: ({ companion }: { companion: { displayName: string } }) => (
    <div role="listitem">{companion.displayName}</div>
  ),
}))

vi.mock('../../src/features/discovery/CategoryFilterDialog', () => ({ CategoryFilterDialog: () => null }))

vi.mock('react-intersection-observer', () => ({
  useInView: () => ({ ref: vi.fn(), inView: sentinel.inView }),
}))

import { DiscoverPage } from '../../src/routes/discover'

afterEach(cleanup)

beforeEach(() => {
  directory.status = 'Exhausted'
  directory.results = baseResults
  directory.loadMore.mockClear()
  sentinel.inView = false
})

describe('Explore destinations', () => {
  it('uses page links for destinations and filters Reviews to reviewed Companions', () => {
    render(<DiscoverPage />)

    const destinations = screen.getByRole('navigation', { name: 'Explore destinations' })
    const people = screen.getByRole('link', { name: 'People' })
    const reviews = screen.getByRole('link', { name: 'Reviews' })

    expect(people.getAttribute('href')).toBe('/discover')
    expect(people.getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Circles' }).getAttribute('href')).toBe('/circles')
    expect(screen.getByRole('link', { name: 'Nearby' }).getAttribute('href')).toBe('/nearby')
    const destinationLinks = within(destinations).getAllByRole('link').map((link) => link.textContent)
    expect(destinationLinks[0]).toBe('Nearby')
    expect(reviews.getAttribute('href')).toBe('#reviews')
    expect(destinations.getAttribute('role')).toBeNull()
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.getByLabelText('Search people')).toBeTruthy()
    expect(screen.getByText('Reviewed Companion')).toBeTruthy()
    expect(screen.getByText('New Companion')).toBeTruthy()
    expect(screen.getByText('Reviewed Member')).toBeTruthy()
    expect(screen.queryByText('Explore people')).toBeNull()
    expect(screen.queryByText('Open nearby search')).toBeNull()
    expect(screen.queryByText('Browse Circles')).toBeNull()

    fireEvent.click(reviews)

    expect(people.getAttribute('aria-current')).toBeNull()
    expect(reviews.getAttribute('aria-current')).toBe('location')
    expect(screen.getByText('Reviewed Companion')).toBeTruthy()
    expect(screen.queryByText('New Companion')).toBeNull()
    expect(screen.queryByText('Reviewed Member')).toBeNull()

    fireEvent.click(people)

    expect(people.getAttribute('aria-current')).toBe('page')
    expect(reviews.getAttribute('aria-current')).toBeNull()
    expect(screen.getByText('New Companion')).toBeTruthy()
    expect(screen.getByText('Reviewed Member')).toBeTruthy()
  })

  it('shows the empty state and clears active filters', () => {
    directory.results = []
    render(<DiscoverPage />)

    expect(screen.getByText('No matches with these filters.')).toBeTruthy()
    expect(screen.getByText('Try another activity or clear the filters to see everyone.')).toBeTruthy()

    fireEvent.click(screen.getByRole('link', { name: 'Reviews' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))

    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull()
    expect(screen.getByRole('link', { name: 'People' }).getAttribute('aria-current')).toBe('page')
  })

  it('suggests matching categories in the search field and filters by the chosen one', () => {
    directory.results = [
      { ...baseResults[0], categories: ['Coffee and meals'] },
      { ...baseResults[1], categories: ['Tech help'] },
    ]
    render(<DiscoverPage />)

    const input = screen.getByLabelText('Search people') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'coffee' } })
    fireEvent.click(screen.getByRole('option', { name: 'Coffee and meals, 1 person' }))

    expect(input.value).toBe('')
    expect(screen.getByText('Reviewed Companion')).toBeTruthy()
    expect(screen.queryByText('New Companion')).toBeNull()
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('loads the next page automatically when the sentinel scrolls into view', () => {
    directory.status = 'CanLoadMore'
    sentinel.inView = true
    render(<DiscoverPage />)

    expect(screen.queryByRole('button', { name: 'Load more people' })).toBeNull()
    expect(screen.getByRole('status').textContent).toContain('Loading more people...')
    expect(directory.loadMore).toHaveBeenCalledWith(50)
  })

  it('shows loading feedback without a button while the next page loads', () => {
    directory.status = 'LoadingMore'
    render(<DiscoverPage />)

    expect(screen.queryByRole('button', { name: 'Load more people' })).toBeNull()
    expect(screen.getByRole('status').textContent).toContain('Loading more people...')
    expect(directory.loadMore).not.toHaveBeenCalled()
  })
})
