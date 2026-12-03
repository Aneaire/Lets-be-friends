import { describe, expect, it } from 'vitest'
import {
  RECENT_SEARCH_STORAGE_KEY,
  clearRecentSearches,
  readRecentSearches,
  rememberRecentSearch,
  recentSearchLimit,
} from '../../src/lib/recentSearches'

function memoryStorage(initial?: string) {
  const values = new Map<string, string>()
  if (initial !== undefined) values.set(RECENT_SEARCH_STORAGE_KEY, initial)
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
    removeItem: (key: string) => {
      values.delete(key)
    },
    values,
  }
}

describe('recent searches', () => {
  it('keeps newer terms first and ignores case-only duplicates', () => {
    const storage = memoryStorage()
    rememberRecentSearch(storage, 'Deep cleaning')
    rememberRecentSearch(storage, 'Coffee and meals')
    const next = rememberRecentSearch(storage, 'deep cleaning')

    expect(next).toEqual(['deep cleaning', 'Coffee and meals'])
    expect(readRecentSearches(storage)).toEqual(next)
  })

  it('caps the remembered list and trims blank terms', () => {
    const storage = memoryStorage()
    for (let index = 0; index < recentSearchLimit + 2; index += 1) {
      rememberRecentSearch(storage, `term ${index}`)
    }
    rememberRecentSearch(storage, '   ')

    const remembered = readRecentSearches(storage)
    expect(remembered).toHaveLength(recentSearchLimit)
    expect(remembered[0]).toBe(`term ${recentSearchLimit + 1}`)
    expect(remembered).not.toContain('')
  })

  it('reads safely when storage holds malformed data', () => {
    expect(readRecentSearches(memoryStorage('not json'))).toEqual([])
    expect(readRecentSearches(memoryStorage('{"term":"x"}'))).toEqual([])
    expect(readRecentSearches(memoryStorage('[1, "ok", "  ", null]'))).toEqual(['ok'])
    expect(readRecentSearches(null)).toEqual([])
  })

  it('clears the remembered list', () => {
    const storage = memoryStorage()
    rememberRecentSearch(storage, 'Tech help')
    expect(clearRecentSearches(storage)).toEqual([])
    expect(readRecentSearches(storage)).toEqual([])
  })
})
