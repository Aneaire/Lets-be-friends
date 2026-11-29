import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useAuth } from '@clerk/react'
import { useMutation, useQuery } from 'convex/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, MapPin, RotateCcw, Search } from 'lucide-react'
import {
  activityCategoriesMatch,
  activityCategoryOptions,
  categorySuggestionsFromCompanions,
  friendStrengths,
  matchesSearchQuery,
  popularCompanionCategories,
  type WeeklyAvailabilityWindow,
} from '@lets-be-friends/shared'
import { api } from '../../convex/_generated/api'
import { Button } from '../design-system/atoms/Button'
import { RequireSignedIn } from '../features/auth/RequireSignedIn'
import { EmptyState } from '../design-system/molecules/FeedbackState'
import { CompanionListItem, type DiscoveryCompanion } from '../design-system/organisms/CompanionListItem'
import { ApproximateLocationMap } from '../design-system/organisms/ApproximateLocationMap'
import { CategorySearchField } from '../features/discovery/CategorySearchField'
import { NearbyOriginActions, type NearbyOriginMode } from '../features/discovery/NearbyOriginActions'
import {
  availabilityFilterMatches,
  availabilityFilterOptions,
  nearbyPriceOptions,
  nextNearbyRadius,
  priceFilterMatches,
  priceFilterLabel,
  type AvailabilityFilter,
  type NearbyPricePesos,
} from '../features/discovery/nearbyFilters'
import {
  distanceKm,
  geolocationErrorMessage,
  nearbyRadiusOptions,
  roundCoordinates,
  sharedNearbyOrigin,
  type Coordinates,
  type NearbyRadiusKm,
} from '../lib/geo'

export const Route = createFileRoute('/nearby')({ component: NearbyRoutePage })

function NearbyRoutePage() {
  return (
    <RequireSignedIn>
      <NearbySearchPage />
    </RequireSignedIn>
  )
}

type ModeFilter = 'all' | 'online' | 'in_person' | 'both'

type NearbyCompanion = {
  _id: string
  userId?: string
  kind?: 'member' | 'companion'
  displayName: string
  city: string
  mode: 'online' | 'in_person' | 'both'
  rating: number
  reviewCount?: number
  intro: string
  strengths: string[]
  categories?: string[]
  bookable?: boolean
  profileImageUrl?: string
  distanceKm?: number
  latitude?: number
  longitude?: number
  bio?: string
  verified?: boolean
  hourlyRateCentavos?: number
  weeklyAvailability?: WeeklyAvailabilityWindow[]
}

export function NearbySearchPage() {
  const navigate = useNavigate()
  const { isSignedIn } = useAuth()
  const viewer = useQuery(api.users.viewer)
  const toggleFollow = useMutation(api.social.toggleFollow)
  const updateApproximateLocation = useMutation(api.users.updateApproximateLocation)
  const [location, setLocation] = useState<Coordinates | null>(null)
  const [originMode, setOriginMode] = useState<NearbyOriginMode>(null)
  const [radiusKm, setRadiusKm] = useState<NearbyRadiusKm>(25)
  const [mode, setMode] = useState<ModeFilter>('all')
  const [category, setCategory] = useState('')
  const [strength, setStrength] = useState('')
  const [bookableOnly, setBookableOnly] = useState(false)
  const [whenFilter, setWhenFilter] = useState<AvailabilityFilter>('any')
  const [priceMax, setPriceMax] = useState<NearbyPricePesos>(0)
  const [query, setQuery] = useState('')
  const [searchNotice, setSearchNotice] = useState('')
  const [mapCenter, setMapCenter] = useState<Coordinates | null>(null)
  const [locationStatus, setLocationStatus] = useState('Use your location or place a travel pin to begin.')

  // Members already share an approximate location during onboarding. When it
  // is present and consented, start the nearby search from it automatically so
  // Explore is useful on arrival, without a fresh device permission prompt. A
  // manual choice (device refresh or travel pin) always wins and is never
  // overwritten.
  const sharedOrigin = useMemo(() => sharedNearbyOrigin(viewer), [viewer])
  const appliedSharedOrigin = useRef(false)
  useEffect(() => {
    if (appliedSharedOrigin.current) return
    if (originMode !== null || !sharedOrigin) return
    appliedSharedOrigin.current = true
    setLocation(sharedOrigin)
    setOriginMode('saved')
    setLocationStatus(`Using your saved location. Showing approved Companions within ${radiusKm} km.`)
  }, [originMode, radiusKm, sharedOrigin])

  const companionsQuery = useQuery(
    api.companions.listApproved,
    location ? { ...location, radiusKm } : 'skip',
  )
  const companions = (companionsQuery ?? []) as NearbyCompanion[]
  const categories = useMemo(
    () => activityCategoryOptions(...companions.map((companion) => companion.categories)),
    [companions],
  )

  const filtered = useMemo(() => {
    return companions.filter((companion) => {
      if (mode !== 'all' && companion.mode !== mode && !(mode === 'online' && companion.mode === 'both')) return false
      if (category && !(companion.categories ?? []).some((value) => activityCategoriesMatch(value, category))) return false
      if (strength && !companion.strengths.includes(strength)) return false
      if (bookableOnly && !companion.bookable) return false
      if (!availabilityFilterMatches(companion.weeklyAvailability, whenFilter)) return false
      if (!priceFilterMatches(companion.hourlyRateCentavos, priceMax)) return false
      return matchesSearchQuery(query, [
        companion.displayName,
        companion.city,
        companion.intro,
        companion.bio,
        ...(companion.strengths ?? []),
        ...(companion.categories ?? []),
      ])
    })
  }, [bookableOnly, category, companions, mode, priceMax, query, strength, whenFilter])

  const categorySuggestions = useMemo(
    () => categorySuggestionsFromCompanions(companions, query),
    [companions, query],
  )
  const popularCategories = useMemo(() => popularCompanionCategories(companions), [companions])
  const nextRadius = nextNearbyRadius(radiusKm)
  const hasActiveFilters = mode !== 'all'
    || category !== ''
    || strength !== ''
    || bookableOnly
    || whenFilter !== 'any'
    || priceMax !== 0
    || query.trim() !== ''
  const mapMoved = Boolean(
    location
    && mapCenter
    && distanceKm(location, mapCenter) > 0.5,
  )

  const selectCategorySuggestion = (next: string) => {
    setCategory(next)
    setQuery('')
    setSearchNotice(`${next} selected. The map and results now show Companions who offer it.`)
  }

  const mapPeople = useMemo(() => filtered
    .filter((companion) => typeof companion.distanceKm === 'number'
      && typeof companion.latitude === 'number'
      && typeof companion.longitude === 'number')
    .map((companion) => ({
      key: companion._id,
      latitude: companion.latitude!,
      longitude: companion.longitude!,
      imageUrl: companion.profileImageUrl,
      name: companion.displayName,
      city: companion.city,
      intro: companion.intro,
      rating: companion.rating,
      reviewCount: companion.reviewCount,
      strengths: companion.strengths,
      status: companion.bookable ? ('verified' as const) : ('awaiting' as const),
    })), [filtered])

  const resetFilters = () => {
    setRadiusKm(25)
    setMode('all')
    setCategory('')
    setStrength('')
    setBookableOnly(false)
    setWhenFilter('any')
    setPriceMax(0)
    setQuery('')
    setSearchNotice('')
  }

  const widenSearch = () => {
    if (!nextRadius) return
    setRadiusKm(nextRadius)
    setLocationStatus(`Showing approved Companions within ${nextRadius} km.`)
  }

  const searchMapArea = () => {
    if (!mapCenter) return
    const next = roundCoordinates(mapCenter)
    setLocation(next)
    setMapCenter(next)
    setOriginMode('map')
    setLocationStatus(`Searching around the map area within ${radiusKm} km.`)
  }

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setLocationStatus('Location is not available in this browser. Place a travel pin instead.')
      return
    }
    setLocationStatus('Finding your current location...')
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const deviceFix = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        }
        setOriginMode('device')
        try {
          // Saving returns the jittered, rounded area, so the search, the map,
          // and the member's saved discovery area all agree.
          const saved = await updateApproximateLocation(deviceFix)
          setLocation({ latitude: saved.latitude, longitude: saved.longitude })
          setLocationStatus(`Saved area updated. Showing approved Companions within ${radiusKm} km.`)
        } catch {
          // Keep the search useful even if the saved area could not be updated,
          // and never fall back to the exact device fix.
          setLocation(roundCoordinates(deviceFix))
          setLocationStatus('Showing nearby from this device. Your saved area could not be updated.')
        }
      },
      (error) => setLocationStatus(geolocationErrorMessage(error.code)),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    )
  }

  const beginTravelPin = () => {
    setOriginMode('custom')
    setLocationStatus(location
      ? 'Click or drag the map to reposition your travel pin.'
      : 'Click the map to place your travel pin.')
  }

  return (
    <main className="nearby-search-page">
      <nav className="discover-destination-nav" aria-label="Explore destinations">
        <Link to="/nearby" className="discover-destination-link" aria-current="page">Nearby</Link>
        <Link to="/discover" className="discover-destination-link">People</Link>
        <Link to="/circles" className="discover-destination-link">Circles</Link>
      </nav>
      <header className="nearby-search-header">
        <div className="nearby-search-titlebar">
          <Link to="/discover" className="nearby-search-back">
            <ArrowLeft size={16} aria-hidden="true" />
            <span>People</span>
          </Link>
          <div className="nearby-search-heading">
            <p className="eyebrow">Explore nearby</p>
            <h1>Search nearby</h1>
            <p role="status" aria-live="polite">{locationStatus}</p>
          </div>
          <NearbyOriginActions
            originMode={originMode}
            onUseCurrentLocation={useCurrentLocation}
            onBeginTravelPin={beginTravelPin}
          />
        </div>

        <div className="nearby-search-filterbar" role="region" aria-label="Nearby search filters">
          <div className="nearby-filter-search">
            <CategorySearchField
              label="Search nearby Companions"
              value={query}
              onChange={(value) => {
                setQuery(value)
                setSearchNotice('')
              }}
              onSelectCategory={selectCategorySuggestion}
              suggestions={categorySuggestions}
              popularCategories={popularCategories}
              popularLabel="Popular near you"
              placeholder="Search people or activities"
            />
            <p className="sr-only" aria-live="polite">{searchNotice}</p>
          </div>

          <label className="nearby-filter-field">
            <span>Radius</span>
            <select
              aria-label="Nearby radius"
              value={radiusKm}
              onChange={(event) => {
                const next = Number(event.currentTarget.value) as NearbyRadiusKm
                setRadiusKm(next)
                if (location) setLocationStatus(`Showing approved Companions within ${next} km.`)
              }}
            >
              {nearbyRadiusOptions.map((value) => <option key={value} value={value}>{value} km</option>)}
            </select>
          </label>

          <label className="nearby-filter-field">
            <span>Mode</span>
            <select aria-label="Session mode" value={mode} onChange={(event) => setMode(event.currentTarget.value as ModeFilter)}>
              <option value="all">Any mode</option>
              <option value="online">Online</option>
              <option value="in_person">In-person</option>
              <option value="both">Both</option>
            </select>
          </label>

          <label className="nearby-filter-field">
            <span>When</span>
            <select
              aria-label="Availability"
              value={whenFilter}
              onChange={(event) => setWhenFilter(event.currentTarget.value as AvailabilityFilter)}
            >
              {availabilityFilterOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>

          <label className="nearby-filter-field">
            <span>Rate</span>
            <select
              aria-label="Hourly rate"
              value={priceMax}
              onChange={(event) => setPriceMax(Number(event.currentTarget.value) as NearbyPricePesos)}
            >
              {nearbyPriceOptions.map((value) => (
                <option key={value} value={value}>{priceFilterLabel(value)}</option>
              ))}
            </select>
          </label>

          <label className="nearby-filter-field nearby-filter-field-wide">
            <span>Things to do</span>
            <select aria-label="Things to do" value={category} onChange={(event) => setCategory(event.currentTarget.value)}>
              <option value="">Everything</option>
              {categories.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>

          <label className="nearby-filter-field nearby-filter-field-wide">
            <span>Strengths</span>
            <select aria-label="Strengths" value={strength} onChange={(event) => setStrength(event.currentTarget.value)}>
              <option value="">Any</option>
              {friendStrengths.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>

          <label className="nearby-available-toggle">
            <input
              type="checkbox"
              aria-label="Available to book"
              checked={bookableOnly}
              onChange={(event) => setBookableOnly(event.currentTarget.checked)}
            />
            <span>Available</span>
          </label>

          <button type="button" className="nearby-filter-reset" onClick={resetFilters}>
            <RotateCcw size={14} aria-hidden="true" />
            Reset
          </button>
        </div>
      </header>

      <div className="nearby-search-workspace">
        <section className="nearby-search-map" aria-label="Nearby map">
          <ApproximateLocationMap
            location={location}
            radiusKm={radiusKm}
            tone="social"
            pinnable={originMode === 'custom'}
            people={location ? mapPeople : []}
            onSelectPerson={(key) => navigate({ to: '/companion-profile', search: { companionProfileId: key } })}
            onMoveEnd={setMapCenter}
            onChange={(next) => {
              setLocation(next)
              setMapCenter(next)
              setOriginMode('custom')
              setLocationStatus(`Travel pin updated. Showing approved Companions within ${radiusKm} km.`)
            }}
            title={location
              ? `${originMode === 'custom'
                ? 'Travel pin'
                : originMode === 'map'
                  ? 'Map area'
                  : originMode === 'saved'
                    ? 'Your saved location'
                    : 'Current location'} · ${radiusKm} km`
              : 'Choose a search area'}
            description={location
              ? 'Locations are approximate. Select a person to review their full profile.'
              : 'Use your location to update your saved approximate area, or place a pin that stays in this browser session.'}
          />
          {mapMoved && (
            <button type="button" className="nearby-search-here btn btn-social btn-sm" onClick={searchMapArea}>
              <Search size={14} aria-hidden="true" />
              Search this area
            </button>
          )}
        </section>

        <aside className="nearby-search-results" aria-label="Nearby Companions">
          <header>
            <div>
              <p className="eyebrow">Results</p>
              <h2>{location ? `${filtered.length} ${filtered.length === 1 ? 'person' : 'people'}` : 'Choose an area'}</h2>
            </div>
            {location && <span>{radiusKm} km</span>}
          </header>

          {!location ? (
            <EmptyState
              icon={<MapPin size={20} aria-hidden="true" />}
              title="Start with an area"
              description="Use your location or place a travel pin. Approved Companions with current identity approval can appear."
            />
          ) : companionsQuery === undefined ? (
            <EmptyState title="Finding nearby people..." />
          ) : filtered.length === 0 ? (
            <EmptyState
              title={companions.length === 0 ? 'No one in this area yet' : 'No matches with these filters'}
              description={companions.length === 0
                ? 'Try a larger radius, or browse everyone outside the map.'
                : whenFilter !== 'any'
                  ? 'Only Companions who shared a weekly schedule can match a time filter. Widen the area or clear a filter.'
                  : 'Widen the area, clear a filter, or browse everyone outside the map.'}
              action={(
                <div className="nearby-empty-actions">
                  {hasActiveFilters && (
                    <Button intent="social" size="small" onClick={resetFilters}>
                      Clear filters
                    </Button>
                  )}
                  {nextRadius && (
                    <Button intent={hasActiveFilters ? 'neutral' : 'social'} size="small" onClick={widenSearch}>
                      Search {nextRadius} km
                    </Button>
                  )}
                  <Link to="/discover" className="btn btn-neutral btn-sm">See all people</Link>
                </div>
              )}
            />
          ) : (
            <div className="nearby-results-list">
              {filtered.map((companion) => (
                <CompanionListItem
                  key={companion._id}
                  companion={{ ...companion, kind: 'companion' } as DiscoveryCompanion}
                  signedIn={Boolean(isSignedIn)}
                  profileLink={Link}
                  profileLinkProps={{ to: '/companion-profile', search: { companionProfileId: companion._id } }}
                  onFollow={async () => {
                    if (!companion.userId) return
                    await toggleFollow({ userId: companion.userId as any })
                  }}
                />
              ))}
            </div>
          )}
        </aside>
      </div>
    </main>
  )
}
