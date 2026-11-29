import { Pressable, ScrollView, StyleSheet } from 'react-native'

import { AppIcon } from '@/design-system/atoms/AppIcon'
import { AppText } from '@/design-system/atoms/Typography'
import { useAppTheme } from '@/theme/ThemeProvider'
import {
  activeDiscoveryFilterTokens,
  removeDiscoveryFilter,
  type DiscoveryFilters,
} from '@/data/discovery'

/**
 * Removable monochrome tokens for every non-default filter. Rendered only
 * when something is applied, so the resting screen stays quiet.
 */
export function ActiveFilterTokens({
  filters,
  onChange,
}: {
  filters: DiscoveryFilters
  onChange: (filters: DiscoveryFilters) => void
}) {
  const theme = useAppTheme()
  const tokens = activeDiscoveryFilterTokens(filters)
  if (tokens.length === 0) return null

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel="Active filters"
      style={styles.scroll}
      contentContainerStyle={styles.row}>
      {tokens.map((token) => (
        <Pressable
          key={token.key}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${token.label} filter`}
          hitSlop={8}
          onPress={() => onChange(removeDiscoveryFilter(filters, token.key))}
          style={({ pressed }) => [
            styles.token,
            { borderColor: theme.colors.borderStrong, backgroundColor: theme.colors.background },
            pressed && styles.pressed,
          ]}>
          <AppText variant="caption" numberOfLines={1}>{token.label}</AppText>
          <AppIcon name="close" size={14} color={theme.colors.textMuted} />
        </Pressable>
      ))}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 1, minWidth: 0 },
  row: { alignItems: 'center', gap: 6 },
  token: { minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 10 },
  pressed: { opacity: 0.7 },
})
