import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Clock } from 'lucide-react'
import {
  minimumCategorySuggestionLength,
  type CategorySearchSuggestion,
} from '@lets-be-friends/shared'
import { SearchField } from '../../design-system/molecules/SearchField'
import {
  clearRecentSearches,
  readRecentSearches,
  recentSearchStorage,
  rememberRecentSearch,
} from '../../lib/recentSearches'

type CategorySearchFieldProps = {
  label: string
  value: string
  onChange: (value: string) => void
  onSelectCategory: (category: string) => void
  suggestions: readonly CategorySearchSuggestion[]
  popularCategories?: readonly CategorySearchSuggestion[]
  popularLabel?: string
  placeholder?: string
  className?: string
}

function suggestionCountLabel(count: number) {
  return `${count} ${count === 1 ? 'person' : 'people'}`
}

/**
 * A search field that also offers matching activity categories. Typing still
 * filters results and map pins, and choosing a suggestion applies that
 * category as a real filter. An empty focused field shows recent searches and
 * the categories most people nearby offer.
 */
export function CategorySearchField({
  label,
  value,
  onChange,
  onSelectCategory,
  suggestions,
  popularCategories = [],
  popularLabel = 'Popular categories',
  placeholder,
  className = '',
}: CategorySearchFieldProps) {
  const [dismissed, setDismissed] = useState(false)
  const [focused, setFocused] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [recentSearches, setRecentSearches] = useState<string[]>(
    () => readRecentSearches(recentSearchStorage()),
  )
  const rootRef = useRef<HTMLDivElement>(null)
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const popupId = `category-search-popup-${generatedId}`
  const listId = `${popupId}-list`
  const trimmedValue = value.trim()
  const categoryOpen = !dismissed && trimmedValue.length >= minimumCategorySuggestionLength && suggestions.length > 0
  const idleOpen = !dismissed
    && focused
    && trimmedValue.length === 0
    && (recentSearches.length > 0 || popularCategories.length > 0)
  const open = categoryOpen || idleOpen
  const activeOption = categoryOpen && activeIndex >= 0 ? suggestions[activeIndex] : undefined

  useEffect(() => {
    setActiveIndex(-1)
  }, [value, suggestions.length])

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: globalThis.MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setDismissed(true)
    }
    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [open])

  const remember = (term: string) => {
    setRecentSearches(rememberRecentSearch(recentSearchStorage(), term))
  }

  const selectCategory = (category: string) => {
    setDismissed(true)
    setActiveIndex(-1)
    remember(category)
    onSelectCategory(category)
  }

  const selectRecentSearch = (term: string) => {
    setDismissed(false)
    setActiveIndex(-1)
    remember(term)
    onChange(term)
  }

  const handleChange = (next: string) => {
    setDismissed(false)
    setActiveIndex(-1)
    onChange(next)
  }

  const handleFocus = () => {
    setFocused(true)
    setDismissed(false)
  }

  const handleBlur = () => {
    setFocused(false)
    if (trimmedValue.length >= minimumCategorySuggestionLength) remember(trimmedValue)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      if (!open) return
      event.preventDefault()
      setDismissed(true)
      return
    }
    if (!categoryOpen) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => (index + 1) % suggestions.length)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => (index <= 0 ? suggestions.length - 1 : index - 1))
      return
    }
    if (event.key === 'Enter' && activeOption) {
      event.preventDefault()
      selectCategory(activeOption.category)
    }
  }

  return (
    <div ref={rootRef} className={`category-search-field ${className}`.trim()}>
      <SearchField
        label={label}
        value={value}
        onChange={handleChange}
        placeholder={placeholder}
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? popupId : undefined}
        aria-activedescendant={activeOption ? `${listId}-option-${activeIndex}` : undefined}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
      />
      {open && (
        <div id={popupId} className="category-search-popup">
          {idleOpen ? (
            <div className="category-search-idle">
              {recentSearches.length > 0 && (
                <section className="category-search-group" aria-labelledby={`${popupId}-recent`}>
                  <p className="category-search-popup-label" id={`${popupId}-recent`}>Recent searches</p>
                  <div className="category-search-list">
                    {recentSearches.map((term) => (
                      <button
                        key={term}
                        type="button"
                        className="category-search-recent"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => selectRecentSearch(term)}
                      >
                        <Clock size={14} aria-hidden="true" />
                        <span>{term}</span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="category-search-clear"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setRecentSearches(clearRecentSearches(recentSearchStorage()))}
                  >
                    Clear recent searches
                  </button>
                </section>
              )}
              {popularCategories.length > 0 && (
                <section className="category-search-group" aria-labelledby={`${popupId}-popular`}>
                  <p className="category-search-popup-label" id={`${popupId}-popular`}>{popularLabel}</p>
                  <div className="category-search-list">
                    {popularCategories.map((suggestion) => (
                      <button
                        key={suggestion.category}
                        type="button"
                        className="category-search-option"
                        aria-label={`${suggestion.category}, ${suggestionCountLabel(suggestion.count)}`}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => selectCategory(suggestion.category)}
                      >
                        <span className="category-search-option-label">{suggestion.category}</span>
                        <span className="category-search-option-count tabular">
                          {suggestionCountLabel(suggestion.count)}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : (
            <>
              <p className="category-search-popup-label" aria-hidden="true">Matching categories</p>
              <div id={listId} className="category-search-list" role="listbox" aria-label="Matching categories">
                {suggestions.map((suggestion, index) => (
                  <button
                    key={suggestion.category}
                    id={`${listId}-option-${index}`}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-label={`${suggestion.category}, ${suggestionCountLabel(suggestion.count)}`}
                    aria-selected={index === activeIndex}
                    data-active={index === activeIndex || undefined}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => selectCategory(suggestion.category)}
                  >
                    <span className="category-search-option-label">{suggestion.category}</span>
                    <span className="category-search-option-count tabular">
                      {suggestionCountLabel(suggestion.count)}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
