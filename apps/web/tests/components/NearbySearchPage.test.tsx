// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within, act } from '@testing-library/react'
import type { MouseEvent, ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const viewerState = vi.hoisted(() => ({ value: undefined as unknown }))
const companionsState = vi.hoisted(() => ({ value: [] as unknown[] }))
const lastCompanionArgs = vi.hoisted(() => ({ value: undefined as unknown }))
const updateLocation = vi.hoisted(() => vi.fn(async () => ({ latitude: 14.6, longitude: 120.98 })))
const mapMoveEnd = vi.hoisted(() => ({
  value: undefined as ((center: { latitude: number; longitude: number }) => void) | undefined,
}))

const sharedViewer = {
  _id: 'viewer',
  clerkUserId: 'clerk-viewer',
  displayName: 'Ate Member',
  approximateLatitude: 10.32,
  approximateLongitude: 123.89,
  approximateLocationConsentedAt: 1_700_000_000_000,
}

const nearbyCompanions = [
  {
    _id: 'companion-1',
    displayName: 'Nearby Companion',
    city: 'Cebu City',
    mode: 'both',
    rating: 4.9,
    reviewCount: 4,
    intro: 'Coffee walks and errands.',
    strengths: [],
    categories: ['Coffee and meals'],
    bookable: true,
    distanceKm: 3,
    latitude: 10.31,
    longitude: 123.9,
  },
]

const categoryCompanions = [
  {
    _id: 'companion-cleaner',
    displayName: 'Deep Cleaner',
    city: 'Cebu City',
    mode: 'in_person',
    rating: 4.7,
    reviewCount: 2,
    intro: 'Homes that feel reset.',
    strengths: [],
    categories: ['Deep cleaning'],
    bookable: true,
    hourlyRateCentavos: 45_000,
    weeklyAvailability: [{ weekday: 6, startMinutes: 600, endMinutes: 840 }],
    distanceKm: 2,
    latitude: 10.3,
    longitude: 123.89,
  },
  {
    _id: 'companion-mover',
    displayName: 'Local Mover',
    city: 'Cebu City',
    mode: 'in_person',
    rating: 4.6,
    reviewCount: 1,
    intro: 'Lifting and moving help.',
    strengths: [],
    categories: ['Moving and lifting'],
    bookable: true,
    hourlyRateCentavos: 120_000,
    weeklyAvailability: [{ weekday: 2, startMinutes: 540, endMinutes: 720 }],
    distanceKm: 4,
    latitude: 10.33,
    longitude: 123.91,
  },
]

vi.mock('../../convex/_generated/api', () => ({
  api: {
    users: { viewer: 'users.viewer', updateApproximateLocation: 'users.updateApproximateLocation' },
    companions: { listApproved: 'companions.listApproved' },
    social: { toggleFollow: 'social.toggleFollow' },
  },
}))

vi.mock('convex/react', () => ({
  useMutation: (reference: unknown) => (
    reference === 'users.updateApproximateLocation' ? updateLocation : vi.fn()
  ),
  useQuery: (queryRef: unknown, args: unknown) => {
    if (queryRef === 'users.viewer') return viewerState.value
    if (queryRef === 'companions.listApproved') {
      lastCompanionArgs.value = args
      return args === 'skip' ? undefined : companionsState.value
    }
    return undefined
  },
}))

vi.mock('@clerk/react', () => ({ useAuth: () => ({ isSignedIn: true }) }))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: unknown) => options,
  Navigate: () => null,
  useNavigate: () => vi.fn(),
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
    <a
      href={to}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => event.preventDefault()}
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

vi.mock('../../src/design-system/organisms/ApproximateLocationMap', () => ({
  ApproximateLocationMap: ({ title, description, people, onMoveEnd }: {
    title?: string
    description?: string
    people?: ReadonlyArray<{ name: string }>
    onMoveEnd?: (center: { latitude: number; longitude: number }) => void
  }) => {
    mapMoveEnd.value = onMoveEnd
    return (
      <div data-testid="nearby-map">
        <span>{title}</span>
        <span>{description}</span>
        <span data-testid="nearby-map-people">{(people ?? []).map((person) => person.name).join(', ')}</span>
      </div>
    )
  },
}))

import { NearbySearchPage } from '../../src/routes/nearby'

beforeEach(() => {
  viewerState.value = sharedViewer
  companionsState.value = nearbyCompanions
  lastCompanionArgs.value = undefined
  mapMoveEnd.value = undefined
  updateLocation.mockClear()
  window.localStorage.clear()
})

afterEach(() => {
  cleanup()
  // @ts-expect-error jsdom has no geolocation; remove the per-test stub.
  delete navigator.geolocation
})

describe('Explore nearby search', () => {
  it('searches from the location the member already shared without asking again', () => {
    render(<NearbySearchPage />)

    expect(screen.getByRole('status').textContent).toContain('Using your saved location.')
    expect(screen.getByTestId('nearby-map').textContent).toContain('Your saved location · 25 km')
    expect(screen.getByText('1 person')).toBeTruthy()
    expect(within(screen.getByLabelText('Nearby Companions')).getByText('Nearby Companion')).toBeTruthy()
    expect(lastCompanionArgs.value).toEqual({ latitude: 10.32, longitude: 123.89, radiusKm: 25 })
    expect(screen.getByRole('button', { name: 'Use my location' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('waits for a choice when the member has not shared a location', () => {
    viewerState.value = { ...sharedViewer, approximateLocationConsentedAt: undefined }
    render(<NearbySearchPage />)

    expect(screen.getByText('Choose an area')).toBeTruthy()
    expect(screen.getByText('Start with an area')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Use your location or place a travel pin to begin.')
    expect(lastCompanionArgs.value).toBe('skip')
  })

  it('saves a fresh location when the member uses their location', async () => {
    const getCurrentPosition = vi.fn((success: (position: unknown) => void) => {
      success({ coords: { latitude: 14.599512, longitude: 120.984222 } })
      return 1
    })
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } })

    render(<NearbySearchPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))

    await waitFor(() => expect(updateLocation).toHaveBeenCalledWith({
      latitude: 14.599512,
      longitude: 120.984222,
    }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Saved area updated.'))
    // The search follows the saved (jittered) point the mutation returned, not
    // the raw device fix.
    expect(lastCompanionArgs.value).toEqual({ latitude: 14.6, longitude: 120.98, radiusKm: 25 })
  })

  it('narrows the map to the people who offer a searched category', () => {
    companionsState.value = categoryCompanions
    render(<NearbySearchPage />)

    expect(screen.getByTestId('nearby-map-people').textContent).toBe('Deep Cleaner, Local Mover')

    fireEvent.change(screen.getByLabelText('Search nearby Companions'), { target: { value: 'deep clean' } })

    expect(screen.getByTestId('nearby-map-people').textContent).toBe('Deep Cleaner')
    expect(within(screen.getByLabelText('Nearby Companions')).getByText('1 person')).toBeTruthy()
  })

  it('offers matching categories and applies the chosen one to the map', () => {
    companionsState.value = categoryCompanions
    render(<NearbySearchPage />)

    const input = screen.getByLabelText('Search nearby Companions') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'clean' } })

    fireEvent.click(screen.getByRole('option', { name: 'Deep cleaning, 1 person' }))

    expect(input.value).toBe('')
    expect((screen.getByLabelText('Things to do') as HTMLSelectElement).value).toBe('Deep cleaning')
    expect(screen.getByTestId('nearby-map-people').textContent).toBe('Deep Cleaner')
    expect(screen.getByText('Deep cleaning selected. The map and results now show Companions who offer it.')).toBeTruthy()
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('lets a keyboard user choose a category suggestion', () => {
    companionsState.value = categoryCompanions
    render(<NearbySearchPage />)

    const input = screen.getByLabelText('Search nearby Companions')
    fireEvent.change(input, { target: { value: 'cleaning' } })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect((screen.getByLabelText('Things to do') as HTMLSelectElement).value).toBe('Deep cleaning')
  })

  it('dismisses category suggestions with Escape without changing filters', () => {
    companionsState.value = categoryCompanions
    render(<NearbySearchPage />)

    const input = screen.getByLabelText('Search nearby Companions')
    fireEvent.change(input, { target: { value: 'cleaning' } })
    expect(screen.getByRole('listbox')).toBeTruthy()

    fireEvent.keyDown(input, { key: 'Escape' })

    expect(screen.queryByRole('listbox')).toBeNull()
    expect((screen.getByLabelText('Things to do') as HTMLSelectElement).value).toBe('')
  })

  it('recovers from an empty area by widening the radius or leaving the map', () => {
    companionsState.value = []
    render(<NearbySearchPage />)

    expect(screen.getByText('No one in this area yet')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Search 50 km' }))

    expect(lastCompanionArgs.value).toEqual({ latitude: 10.32, longitude: 123.89, radiusKm: 50 })
    expect(screen.getByRole('status').textContent).toContain('Showing approved Companions within 50 km.')
    expect(screen.getByRole('link', { name: 'See all people' }).getAttribute('href')).toBe('/discover')
  })

  it('clears filters when the radius has people but the filters match none', () => {
    companionsState.value = categoryCompanions
    render(<NearbySearchPage />)

    fireEvent.change(screen.getByLabelText('Session mode'), { target: { value: 'online' } })

    expect(screen.getByText('No matches with these filters')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))

    expect(screen.getByTestId('nearby-map-people').textContent).toBe('Deep Cleaner, Local Mover')
  })

  it('filters by shared weekly availability and published hourly rate', () => {
    companionsState.value = categoryCompanions
    render(<NearbySearchPage />)

    fireEvent.change(screen.getByLabelText('Availability'), { target: { value: 'weekend' } })
    expect(screen.getByTestId('nearby-map-people').textContent).toBe('Deep Cleaner')

    fireEvent.change(screen.getByLabelText('Availability'), { target: { value: 'any' } })
    fireEvent.change(screen.getByLabelText('Hourly rate'), { target: { value: '500' } })
    expect(screen.getByTestId('nearby-map-people').textContent).toBe('Deep Cleaner')

    fireEvent.change(screen.getByLabelText('Hourly rate'), { target: { value: '2000' } })
    expect(screen.getByTestId('nearby-map-people').textContent).toBe('Deep Cleaner, Local Mover')
  })

  it('searches where the member panned the map instead of their saved area', () => {
    render(<NearbySearchPage />)

    act(() => {
      mapMoveEnd.value?.({ latitude: 10.6, longitude: 124.2 })
    })

    fireEvent.click(screen.getByRole('button', { name: 'Search this area' }))

    expect(lastCompanionArgs.value).toEqual({ latitude: 10.6, longitude: 124.2, radiusKm: 25 })
    expect(screen.getByRole('status').textContent).toContain('Searching around the map area within 25 km.')
    expect(screen.queryByRole('button', { name: 'Search this area' })).toBeNull()
  })

  it('offers recent searches and popular categories when the field is focused', () => {
    window.localStorage.setItem('lbf.recent-searches.v1', JSON.stringify(['Coffee and meals']))
    companionsState.value = categoryCompanions
    render(<NearbySearchPage />)

    const input = screen.getByLabelText('Search nearby Companions') as HTMLInputElement
    fireEvent.focus(input)

    expect(screen.getByText('Recent searches')).toBeTruthy()
    expect(screen.getByText('Popular near you')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Deep cleaning, 1 person' }))

    expect((screen.getByLabelText('Things to do') as HTMLSelectElement).value).toBe('Deep cleaning')
    expect(screen.getByTestId('nearby-map-people').textContent).toBe('Deep Cleaner')
  })

  it('reuses and clears a recent search term', () => {
    window.localStorage.setItem('lbf.recent-searches.v1', JSON.stringify(['Coffee and meals']))
    render(<NearbySearchPage />)

    const input = screen.getByLabelText('Search nearby Companions') as HTMLInputElement
    fireEvent.focus(input)
    fireEvent.click(screen.getByRole('button', { name: 'Coffee and meals' }))

    expect(input.value).toBe('Coffee and meals')

    fireEvent.change(input, { target: { value: '' } })
    expect(screen.getByText('Recent searches')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Clear recent searches' }))

    expect(screen.queryByText('Recent searches')).toBeNull()
    expect(window.localStorage.getItem('lbf.recent-searches.v1')).toBeNull()
  })
})
