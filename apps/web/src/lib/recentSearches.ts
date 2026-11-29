export const RECENT_SEARCH_STORAGE_KEY = 'lbf.recent-searches.v1'
export const recentSearchLimit = 5

type StorageLike = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

/** Browser storage, or null when unavailable (server render, blocked storage). */
export function recentSearchStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function readRecentSearches(storage: StorageLike | null): string[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(RECENT_SEARCH_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((value): value is string => typeof value === 'string')
      .map((value) => value.trim())
      .filter(Boolean)
      .slice(0, recentSearchLimit)
  } catch {
    return []
  }
}

/** Moves a term to the front of the remembered list and returns the new list. */
export function rememberRecentSearch(storage: StorageLike | null, value: string): string[] {
  const term = value.trim()
  if (!term) return readRecentSearches(storage)
  const next = [
    term,
    ...readRecentSearches(storage).filter((item) => item.toLocaleLowerCase() !== term.toLocaleLowerCase()),
  ].slice(0, recentSearchLimit)
  try {
    storage?.setItem(RECENT_SEARCH_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Blocked or full storage should never break search.
  }
  return next
}

export function clearRecentSearches(storage: StorageLike | null): string[] {
  try {
    storage?.removeItem(RECENT_SEARCH_STORAGE_KEY)
  } catch {
    // Ignore blocked storage.
  }
  return []
}
