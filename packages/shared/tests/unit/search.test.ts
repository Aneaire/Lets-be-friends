import { describe, expect, it } from 'vitest'
import {
  categorySuggestionsFromCompanions,
  companionCategoryCounts,
  matchesSearchQuery,
  popularCompanionCategories,
  searchWords,
} from '@lets-be-friends/shared'

describe('search matching', () => {
  it('splits free text into lowercased words', () => {
    expect(searchWords('  Deep   cleaning, please! ')).toEqual(['deep', 'cleaning', 'please'])
    expect(searchWords('  ')).toEqual([])
  })

  it('matches category words by prefix so partial activity names still find people', () => {
    expect(matchesSearchQuery('deep clean', ['Deep cleaning'])).toBe(true)
    expect(matchesSearchQuery('photo', ['Photography and photo walks'])).toBe(true)
    expect(matchesSearchQuery('phot', ['Photography and photo walks'])).toBe(true)
    expect(matchesSearchQuery('plumbing', ['Bathroom cleaning'])).toBe(false)
  })

  it('requires every query word across the supplied fields', () => {
    const fields = ['Ate Member', 'Cebu City', 'Coffee and meals']
    expect(matchesSearchQuery('cebu coffee', fields)).toBe(true)
    expect(matchesSearchQuery('manila coffee', fields)).toBe(false)
    expect(matchesSearchQuery('', fields)).toBe(true)
  })

  it('ignores missing fields and punctuation-only queries', () => {
    expect(matchesSearchQuery('cleaning', [null, undefined, 'Deep cleaning'])).toBe(true)
    expect(matchesSearchQuery(' -- ', ['Deep cleaning'])).toBe(true)
  })
})

describe('category suggestions', () => {
  const companions = [
    { categories: ['Deep cleaning', 'Laundry and ironing'] },
    { categories: ['Deep cleaning'] },
    { categories: ['Coffee and meals'] },
    { categories: ['  deep   CLEANING ', 'Everything'] },
    { categories: [] },
    { categories: undefined },
  ]

  it('suggests matching categories with the number of people who offer them', () => {
    expect(categorySuggestionsFromCompanions(companions, 'deep')).toEqual([
      { category: 'Deep cleaning', count: 3 },
    ])
    expect(categorySuggestionsFromCompanions(companions, 'clean')).toEqual([
      { category: 'Deep cleaning', count: 3 },
    ])
  })

  it('waits for two characters and hides categories nobody offers', () => {
    expect(categorySuggestionsFromCompanions(companions, 'd')).toEqual([])
    expect(categorySuggestionsFromCompanions(companions, 'coffee')).toEqual([
      { category: 'Coffee and meals', count: 1 },
    ])
    expect(categorySuggestionsFromCompanions(companions, 'plumbing')).toEqual([])
  })

  it('orders by result count and respects the limit', () => {
    const many = [
      { categories: ['Tech help'] },
      { categories: ['Tech help'] },
      { categories: ['Coffee and meals'] },
    ]
    expect(categorySuggestionsFromCompanions(many, 'help')).toEqual([{ category: 'Tech help', count: 2 }])

    const cleaning = [
      { categories: ['Bathroom cleaning'] },
      { categories: ['Kitchen cleaning'] },
      { categories: ['Kitchen cleaning'] },
    ]
    expect(categorySuggestionsFromCompanions(cleaning, 'cleaning', 1)).toEqual([
      { category: 'Kitchen cleaning', count: 2 },
    ])
  })

  it('lists popular categories for an empty search field', () => {
    expect(companionCategoryCounts(companions)[0]).toEqual({ category: 'Deep cleaning', count: 3 })
    expect(popularCompanionCategories(companions, 2)).toEqual([
      { category: 'Deep cleaning', count: 3 },
      { category: 'Coffee and meals', count: 1 },
    ])
  })
})
