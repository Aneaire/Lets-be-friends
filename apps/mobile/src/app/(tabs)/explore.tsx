import { usePaginatedQuery, useQuery } from 'convex/react'
import { router, type ErrorBoundaryProps } from 'expo-router'
import { useMemo, useState } from 'react'
import { FlatList, Keyboard, Pressable, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { categorySuggestionsFromCompanions } from '@lets-be-friends/shared'

import { mobileApi } from '@/backend/client'
import { useMobileBackendConfiguration } from '@/backend/MobileBackendProvider'
import { ActionButton } from '@/design-system/atoms/ActionButton'
import { IconButton } from '@/design-system/atoms/IconButton'
import { CompanionCard } from '@/design-system/organisms/CompanionCard'
import { Screen } from '@/design-system/templates/Screen'
import { TabBarBlurTarget } from '@/design-system/templates/TabBarBlurTarget'
import { useTabBarInset } from '@/design-system/templates/tabBarLayout'
import { PageSkeleton } from '@/design-system/templates/PageSkeleton'
import { SearchField } from '@/design-system/molecules/SearchField'
import { StateView } from '@/design-system/molecules/StateView'
import { AppText } from '@/design-system/atoms/Typography'
import { ActiveFilterTokens } from '@/features/discovery/ActiveFilterTokens'
import { CategorySuggestionRows } from '@/features/discovery/CategorySuggestionRows'
import { DiscoveryFilterSheet } from '@/features/discovery/DiscoveryFilterSheet'
import {
  defaultDiscoveryFilters,
  discoveryCategoryOptions,
  discoveryFilterBadgeCount,
  exploreSearchActive,
  filterDiscoveryCompanions,
  includeUnavailableCompanions,
  resolveExploreSource,
  type DiscoveryFilters,
} from '@/data/discovery'
import { mapApprovedCompanion, type ApprovedCompanionRecord } from '@/data/companionViewModels'
import { useAppTheme } from '@/theme/ThemeProvider'
import { DiscoverCirclesEntry } from '@/features/circles/CircleEntryPoints'

export default function ExploreScreen() {
  const configuration = useMobileBackendConfiguration()
  if (configuration.status !== 'configured') {
    return <ExploreState title="Discovery needs member services" detail="This build cannot connect to approved Companion profiles." />
  }
  return <ConnectedExploreScreen />
}

function ConnectedExploreScreen() {
  const {
    results: directoryResults,
    status: directoryStatus,
    loadMore: loadMoreDirectory,
  } = usePaginatedQuery(mobileApi.companions.listExploreDirectoryPage, {}, { initialNumItems: 50 })
  if (directoryStatus === 'LoadingFirstPage') return <PageSkeleton variant="explore" />
  return (
    <DirectoryExplore
      directoryEntries={(directoryResults ?? []) as ApprovedCompanionRecord[]}
      directoryStatus={directoryStatus}
      onLoadMore={() => loadMoreDirectory(50)}
    />
  )
}

function DirectoryExplore({ directoryEntries, directoryStatus, onLoadMore }: {
  directoryEntries: ApprovedCompanionRecord[]
  directoryStatus: 'LoadingFirstPage' | 'CanLoadMore' | 'LoadingMore' | 'Exhausted'
  onLoadMore: () => void
}) {
  const [query, setQuery] = useState('')
  const searching = exploreSearchActive(query)
  const searchResults = useQuery(
    mobileApi.companions.searchDirectory,
    searching ? { search: query.trim() } : 'skip',
  )
  const sourceCompanions = useMemo(() => {
    const resolved = resolveExploreSource(
      directoryEntries,
      (searchResults ?? undefined) as ApprovedCompanionRecord[] | undefined,
      query,
    )
    return resolved.entries.map(mapApprovedCompanion)
  }, [directoryEntries, searchResults, query])
  return (
    <DiscoveryList
      sourceCompanions={sourceCompanions}
      query={query}
      onQueryChange={setQuery}
      searching={searching && searchResults === undefined}
      canLoadMore={directoryStatus === 'CanLoadMore'}
      loadingMore={directoryStatus === 'LoadingMore'}
      onLoadMore={onLoadMore}
    />
  )
}

function DiscoveryList({ sourceCompanions, query, onQueryChange, searching, canLoadMore, loadingMore, onLoadMore }: {
  sourceCompanions: ReturnType<typeof mapApprovedCompanion>[]
  query: string
  onQueryChange: (value: string) => void
  searching: boolean
  canLoadMore: boolean
  loadingMore: boolean
  onLoadMore: () => void
}) {
  const theme = useAppTheme()
  const tabBarInset = useTabBarInset()
  const [filters, setFilters] = useState<DiscoveryFilters>(defaultDiscoveryFilters)
  const [filterSheet, setFilterSheet] = useState(false)
  const companions = useMemo(() => filterDiscoveryCompanions(sourceCompanions, query, filters), [filters, query, sourceCompanions])
  const categories = useMemo(() => discoveryCategoryOptions(sourceCompanions), [sourceCompanions])
  const categorySuggestions = useMemo(
    () => categorySuggestionsFromCompanions(sourceCompanions, query).slice(0, 4),
    [sourceCompanions, query],
  )
  const unavailableMatches = useMemo(() => filterDiscoveryCompanions(sourceCompanions, query, includeUnavailableCompanions(filters)), [filters, query, sourceCompanions])
  const liveCount = sourceCompanions.length
  const canIncludeUnavailable = filters.bookableOnly && companions.length === 0 && unavailableMatches.length > 0
  const filterBadgeCount = discoveryFilterBadgeCount(filters)
  const showFilterState = filterBadgeCount > 0 || query.trim().length > 0
  const filterControlLabel = filterBadgeCount > 0
    ? `Open filters, ${filterBadgeCount} active`
    : 'Open filters'

  function clearFilters() {
    onQueryChange('')
    setFilters(defaultDiscoveryFilters)
  }

  function applyCategorySuggestion(category: string) {
    onQueryChange('')
    setFilters((current) => ({ ...current, category }))
    Keyboard.dismiss()
  }

  return (
    <TabBarBlurTarget>
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]} edges={['top', 'left', 'right']}>
        <FlatList
        data={companions}
        keyExtractor={(companion) => companion.id}
        renderItem={({ item, index }) => (
          <View>
            <CompanionCard companion={item} />
            {index === 2 ? <View style={styles.feedCircles}><DiscoverCirclesEntry variant="feed" /></View> : null}
          </View>
        )}
        ItemSeparatorComponent={() => <View style={styles.gap} />}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.list, { paddingBottom: 32 + tabBarInset }]}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <AppText variant="title" style={styles.title}>Explore people</AppText>
              <IconButton
                label="Open nearby discovery"
                icon="map-outline"
                onPress={() => router.push('/nearby' as never)}
                style={{ ...styles.nearbyButton, borderColor: theme.colors.border }}
              />
            </View>
            <View style={styles.searchRow}>
              <SearchField
                label="Search people"
                value={query}
                onChange={onQueryChange}
                placeholder="Search names, Strengths, or interests"
                loading={searching}
                containerStyle={styles.searchField}
              />
              <View style={styles.filterButtonWrap}>
                <IconButton
                  label={filterControlLabel}
                  icon="options-outline"
                  onPress={() => setFilterSheet(true)}
                  style={{ ...styles.filterButton, borderColor: theme.colors.border }}
                />
                {filterBadgeCount > 0 ? (
                  <View style={[styles.filterBadge, { backgroundColor: theme.colors.inverse }]}>
                    <AppText variant="label" color={theme.colors.inverseText} style={styles.filterBadgeText}>{filterBadgeCount}</AppText>
                  </View>
                ) : null}
              </View>
            </View>
            <CategorySuggestionRows suggestions={categorySuggestions} onSelect={applyCategorySuggestion} />
            {showFilterState ? (
              <View style={styles.filterStateRow}>
                <View style={styles.activeFilterScroll}>
                  <ActiveFilterTokens filters={filters} onChange={setFilters} />
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Clear discovery filters" onPress={clearFilters} style={styles.clearButton}>
                  <AppText variant="caption" color={theme.colors.textMuted}>Clear</AppText>
                </Pressable>
              </View>
            ) : null}
            <View style={styles.resultRow}>
              <AppText variant="caption" color={theme.colors.textMuted}>{companions.length} {companions.length === 1 ? 'person' : 'people'}</AppText>
            </View>
          </View>
        }
        ListEmptyComponent={
          searching ? (
            <StateView embedded title="Searching people..." detail="Looking up names across the directory." loading />
          ) : (
            <StateView
              embedded
              title={liveCount === 0 ? 'No members yet' : 'No matches for these filters'}
              detail={liveCount === 0 ? 'No member profiles are available yet. Check back soon.' : canIncludeUnavailable ? 'Some matching Companions are not accepting booking requests right now.' : 'Try another category, Strength, or session format.'}
              actionLabel={liveCount === 0 ? undefined : canIncludeUnavailable ? 'Include unavailable Companions' : 'Clear filters'}
              onAction={liveCount === 0 ? undefined : canIncludeUnavailable ? () => setFilters((current) => includeUnavailableCompanions(current)) : clearFilters}
            />
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.footerStatus}><AppText variant="caption" color={theme.colors.textMuted}>Loading more people.</AppText></View>
          ) : canLoadMore ? (
            <View style={styles.footerStatus}><ActionButton label="Load more people" onPress={onLoadMore} secondary /></View>
          ) : null
        }
      />
        <DiscoveryFilterSheet visible={filterSheet} filters={filters} categories={categories} onChange={setFilters} onClose={() => setFilterSheet(false)} />
      </SafeAreaView>
    </TabBarBlurTarget>
  )
}

function ExploreState({ title, detail, loading = false }: { title: string; detail?: string; loading?: boolean }) {
  return <Screen scroll={false} contentStyle={styles.state}><StateView eyebrow="EXPLORE" title={title} detail={detail} loading={loading} /></Screen>
}

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return <Screen scroll={false} contentStyle={styles.state}><StateView eyebrow="EXPLORE" title="Companions could not be loaded" detail="Discovery is temporarily unavailable." actionLabel="Try again" onAction={retry} /></Screen>
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  state: { paddingHorizontal: 16 },
  list: { paddingHorizontal: 16, paddingBottom: 32 },
  header: { paddingTop: 14, gap: 12, marginBottom: 14 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1 },
  nearbyButton: { width: 48, height: 48, borderWidth: 1, borderRadius: 14 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchField: { flex: 1 },
  filterButtonWrap: { position: 'relative' },
  filterButton: { width: 48, height: 48, borderWidth: 1, borderRadius: 14 },
  filterBadge: { position: 'absolute', top: -5, right: -5, minWidth: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  filterBadgeText: { fontSize: 11, lineHeight: 15, fontWeight: '700', letterSpacing: 0 },
  filterStateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  activeFilterScroll: { flex: 1, minWidth: 0 },
  resultRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clearButton: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  feedCircles: { marginTop: 8 },
  gap: { height: 6 },
  footerStatus: { paddingTop: 16, alignItems: 'center' },
})
