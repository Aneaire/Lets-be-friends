import { Pressable, StyleSheet, View } from 'react-native'
import type { CategorySearchSuggestion } from '@lets-be-friends/shared'

import { AppText } from '@/design-system/atoms/Typography'
import { useAppTheme } from '@/theme/ThemeProvider'

/**
 * Compact plain rows shown under the search field while someone types.
 * Rows keep the main canvas calm compared with a row of chips, and every
 * row is backed by people in the current results.
 */
export function CategorySuggestionRows({
  suggestions,
  onSelect,
}: {
  suggestions: readonly CategorySearchSuggestion[]
  onSelect: (category: string) => void
}) {
  const theme = useAppTheme()
  if (suggestions.length === 0) return null

  return (
    <View
      accessibilityLabel="Matching categories"
      style={[styles.container, { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceRaised }]}>
      {suggestions.map((suggestion, index) => (
        <Pressable
          key={suggestion.category}
          accessibilityRole="button"
          accessibilityLabel={`${suggestion.category}, ${suggestion.count} ${suggestion.count === 1 ? 'person' : 'people'}`}
          onPress={() => onSelect(suggestion.category)}
          style={({ pressed }) => [
            styles.row,
            index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
            pressed && styles.pressed,
          ]}>
          <AppText variant="body" numberOfLines={1} style={styles.label}>{suggestion.category}</AppText>
          <AppText variant="caption" color={theme.colors.textMuted}>
            {suggestion.count} {suggestion.count === 1 ? 'person' : 'people'}
          </AppText>
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8 },
  label: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
})
