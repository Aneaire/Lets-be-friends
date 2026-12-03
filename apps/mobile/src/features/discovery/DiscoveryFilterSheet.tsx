import { FlatList, Pressable, StyleSheet, View } from 'react-native'
import { allActivityCategoryLabel } from '@lets-be-friends/shared'

import { ActionButton } from '@/design-system/atoms/ActionButton'
import { Chip } from '@/design-system/atoms/Chip'
import { AppText } from '@/design-system/atoms/Typography'
import { BottomSheet, BottomSheetPresentation } from '@/design-system/molecules/BottomSheet'
import { defaultDiscoveryFilters, discoveryCategories, discoveryModes, discoveryStrengths, type DiscoveryFilters } from '@/data/discovery'
import { useAppTheme } from '@/theme/ThemeProvider'
import { density } from '@/theme/tokens'

type DiscoveryFilterSheetContentProps = {
  filters: DiscoveryFilters
  categories?: readonly string[]
  onChange: (filters: DiscoveryFilters) => void
  onClose: () => void
}

export type DiscoveryFilterSheetProps = DiscoveryFilterSheetContentProps & {
  visible: boolean
}

export type DiscoveryFilterSheetPresentationProps = DiscoveryFilterSheetContentProps

function FilterBody({ filters, categories = discoveryCategories, onChange }: Pick<DiscoveryFilterSheetContentProps, 'filters' | 'categories' | 'onChange'>) {
  const theme = useAppTheme()
  return (
    <View style={styles.body}>
      <AppText variant="bodyStrong">Session format</AppText>
      <View style={styles.chips}>
        {discoveryModes.map((mode) => (
          <Chip key={mode.id} accent="inverse" label={mode.label} selected={filters.mode === mode.id} onPress={() => onChange({ ...filters, mode: mode.id })} />
        ))}
      </View>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel="Bookable only"
        accessibilityState={{ checked: filters.bookableOnly }}
        aria-checked={filters.bookableOnly}
        onPress={() => onChange({ ...filters, bookableOnly: !filters.bookableOnly })}
        style={({ pressed }) => [
          styles.switchRow,
          { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceRaised },
          pressed && styles.pressed,
        ]}>
        <View style={styles.switchCopy}>
          <AppText variant="bodyStrong">Bookable only</AppText>
          <AppText variant="caption" color={theme.colors.textMuted}>
            Leave on to see Companions accepting bookings now.
          </AppText>
        </View>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.switchTrack, { backgroundColor: filters.bookableOnly ? theme.colors.inverse : theme.colors.borderStrong }]}>
          <View style={[styles.switchKnob, filters.bookableOnly ? styles.switchKnobOn : styles.switchKnobOff, { backgroundColor: theme.colors.background }]} />
        </View>
      </Pressable>
      <AppText variant="bodyStrong">Everyday help and activities</AppText>
      <FlatList
        horizontal
        data={[allActivityCategoryLabel, ...categories]}
        keyExtractor={(item) => item}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.horizontalChips}
        renderItem={({ item }) => (
          <Chip
            accent="inverse"
            label={item}
            selected={item === allActivityCategoryLabel ? !filters.category : filters.category === item}
            onPress={() => onChange({
              ...filters,
              category: item === allActivityCategoryLabel || filters.category === item ? undefined : item,
            })}
          />
        )}
      />
      <AppText variant="bodyStrong">Strength</AppText>
      <FlatList
        horizontal
        data={discoveryStrengths}
        keyExtractor={(item) => item}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.horizontalChips}
        renderItem={({ item }) => <Chip accent="inverse" label={item} selected={filters.strength === item} onPress={() => onChange({ ...filters, strength: filters.strength === item ? undefined : item })} />}
      />
    </View>
  )
}

function FilterActions({ onChange, onClose }: Pick<DiscoveryFilterSheetContentProps, 'onChange' | 'onClose'>) {
  return (
    <View style={styles.actions}>
      <ActionButton label="Show results" onPress={onClose} />
      <ActionButton label="Reset filters" intent="neutral" secondary onPress={() => onChange(defaultDiscoveryFilters)} />
    </View>
  )
}

export function DiscoveryFilterSheetPresentation({ filters, categories, onChange, onClose }: DiscoveryFilterSheetPresentationProps) {
  return (
    <BottomSheetPresentation
      title="Discovery filters"
      closeLabel="Close filters"
      onClose={onClose}
      footer={<FilterActions onChange={onChange} onClose={onClose} />}>
      <FilterBody filters={filters} categories={categories} onChange={onChange} />
    </BottomSheetPresentation>
  )
}

export function DiscoveryFilterSheet({ visible, filters, categories, onChange, onClose }: DiscoveryFilterSheetProps) {
  return (
    <BottomSheet
      visible={visible}
      title="Discovery filters"
      closeLabel="Close filters"
      onClose={onClose}
      footer={<FilterActions onChange={onChange} onClose={onClose} />}>
      <FilterBody filters={filters} categories={categories} onChange={onChange} />
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  body: { gap: density.textStackGap },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: density.textPairGap },
  horizontalChips: { gap: density.textPairGap, paddingRight: density.sheetPadding },
  switchRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  switchCopy: { flex: 1, minWidth: 0, gap: 2 },
  switchTrack: { width: 44, height: 26, borderRadius: 13, padding: 3, justifyContent: 'center' },
  switchKnob: { width: 20, height: 20, borderRadius: 10 },
  switchKnobOn: { marginLeft: 18 },
  switchKnobOff: { marginLeft: 0 },
  pressed: { opacity: 0.74 },
  actions: { gap: density.cardGap },
})
