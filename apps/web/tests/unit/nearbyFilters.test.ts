import { describe, expect, it } from 'vitest'
import {
  availabilityFilterMatches,
  nextNearbyRadius,
  priceFilterMatches,
  priceFilterLabel,
} from '../../src/features/discovery/nearbyFilters'

describe('nearby availability filter', () => {
  const weekdayMorning = { weekday: 2, startMinutes: 9 * 60, endMinutes: 12 * 60 }
  const saturday = { weekday: 6, startMinutes: 10 * 60, endMinutes: 14 * 60 }
  const fridayEvening = { weekday: 5, startMinutes: 18 * 60, endMinutes: 21 * 60 }

  it('separates weekend, weekday, and evening schedules', () => {
    expect(availabilityFilterMatches([saturday], 'weekend')).toBe(true)
    expect(availabilityFilterMatches([weekdayMorning], 'weekend')).toBe(false)
    expect(availabilityFilterMatches([weekdayMorning], 'weekdays')).toBe(true)
    expect(availabilityFilterMatches([saturday], 'weekdays')).toBe(false)
    expect(availabilityFilterMatches([fridayEvening], 'evenings')).toBe(true)
    expect(availabilityFilterMatches([weekdayMorning], 'evenings')).toBe(false)
  })

  it('never claims availability for a schedule that was not shared', () => {
    expect(availabilityFilterMatches(undefined, 'weekend')).toBe(false)
    expect(availabilityFilterMatches([], 'weekdays')).toBe(false)
    expect(availabilityFilterMatches(undefined, 'any')).toBe(true)
  })

  it('treats a window that runs past 5 PM as an evening option', () => {
    expect(availabilityFilterMatches([{ weekday: 1, startMinutes: 9 * 60, endMinutes: 18 * 60 }], 'evenings')).toBe(true)
    expect(availabilityFilterMatches([{ weekday: 1, startMinutes: 8 * 60, endMinutes: 17 * 60 }], 'evenings')).toBe(false)
  })
})

describe('nearby price filter', () => {
  it('matches published rates at or under the chosen maximum', () => {
    expect(priceFilterMatches(50_000, 500)).toBe(true)
    expect(priceFilterMatches(50_001, 500)).toBe(false)
    expect(priceFilterMatches(undefined, 500)).toBe(false)
    expect(priceFilterMatches(undefined, 0)).toBe(true)
  })

  it('labels the rate choices in pesos', () => {
    expect(priceFilterLabel(0)).toBe('Any rate')
    expect(priceFilterLabel(1000)).toBe('Under ₱1,000')
  })
})

describe('nearby radius steps', () => {
  it('offers the next larger radius and stops at the maximum', () => {
    expect(nextNearbyRadius(5)).toBe(10)
    expect(nextNearbyRadius(50)).toBe(100)
    expect(nextNearbyRadius(100)).toBeNull()
  })
})
