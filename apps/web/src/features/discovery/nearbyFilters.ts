import type { WeeklyAvailabilityWindow } from '@lets-be-friends/shared'
import { nearbyRadiusOptions, type NearbyRadiusKm } from '../../lib/geo'

export type AvailabilityFilter = 'any' | 'weekend' | 'weekdays' | 'evenings'

export const availabilityFilterOptions: ReadonlyArray<{ value: AvailabilityFilter; label: string }> = [
  { value: 'any', label: 'Any time' },
  { value: 'weekend', label: 'This weekend' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'evenings', label: 'Evenings' },
]

/** Maximum hourly rate in pesos. 0 means any rate. */
export const nearbyPriceOptions = [0, 500, 1000, 2000] as const
export type NearbyPricePesos = (typeof nearbyPriceOptions)[number]

const eveningStartMinutes = 17 * 60

/**
 * A Companion matches a time filter only when a shared weekly window covers
 * it. A missing or empty schedule means availability was not shared, so the
 * person is not claimed to be available.
 */
export function availabilityFilterMatches(
  windows: readonly WeeklyAvailabilityWindow[] | undefined | null,
  filter: AvailabilityFilter,
) {
  if (filter === 'any') return true
  if (!windows || windows.length === 0) return false
  return windows.some((window) => {
    if (filter === 'weekend') return window.weekday === 0 || window.weekday === 6
    if (filter === 'weekdays') return window.weekday >= 1 && window.weekday <= 5
    return window.endMinutes > eveningStartMinutes
  })
}

/** A rate filter only matches Companions who published an hourly rate. */
export function priceFilterMatches(hourlyRateCentavos: number | undefined | null, maximumPesos: NearbyPricePesos) {
  if (maximumPesos <= 0) return true
  return typeof hourlyRateCentavos === 'number'
    && Number.isFinite(hourlyRateCentavos)
    && hourlyRateCentavos <= maximumPesos * 100
}

export function nextNearbyRadius(radiusKm: NearbyRadiusKm): NearbyRadiusKm | null {
  const index = nearbyRadiusOptions.indexOf(radiusKm)
  if (index < 0 || index >= nearbyRadiusOptions.length - 1) return null
  return nearbyRadiusOptions[index + 1]
}

export function availabilityFilterLabel(filter: AvailabilityFilter) {
  return availabilityFilterOptions.find((option) => option.value === filter)?.label ?? 'Any time'
}

export function priceFilterLabel(maximumPesos: NearbyPricePesos) {
  return maximumPesos > 0 ? `Under ₱${maximumPesos.toLocaleString('en-PH')}` : 'Any rate'
}
