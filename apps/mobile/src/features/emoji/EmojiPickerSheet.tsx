import { useMemo, useState } from 'react'
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native'

import { ActionButton } from '@/design-system/atoms/ActionButton'
import { TextField } from '@/design-system/atoms/Field'
import { AppText } from '@/design-system/atoms/Typography'
import { BottomSheet } from '@/design-system/molecules/BottomSheet'
import { useAppTheme } from '@/theme/ThemeProvider'
import { density } from '@/theme/tokens'

import {
  EMOJI_GROUPS,
  SKIN_TONES,
  emojiForSkinTone,
  searchEmoji,
  type CompactEmoji,
  type SkinToneValue,
} from './emojiData'

const ALL_GROUPS = 'all'
const NUM_COLUMNS = 7

export type EmojiPickerSheetProps = {
  visible: boolean
  onClose: () => void
  onSelect: (emoji: string) => void
  title?: string
}

type PickerChipProps = {
  label: string
  selected: boolean
  onPress: () => void
}

function PickerChip({ label, selected, onPress }: PickerChipProps) {
  const theme = useAppTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      aria-pressed={selected}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        {
          borderColor: selected ? theme.colors.text : theme.colors.border,
          backgroundColor: selected ? theme.colors.text : theme.colors.surfaceRaised,
        },
        pressed && styles.pressed,
      ]}>
      <AppText
        variant="caption"
        numberOfLines={1}
        color={selected ? theme.colors.background : theme.colors.textMuted}>
        {label}
      </AppText>
    </Pressable>
  )
}

export function EmojiPickerSheet({
  visible,
  onClose,
  onSelect,
  title = 'Choose an emoji',
}: EmojiPickerSheetProps) {
  const theme = useAppTheme()
  const { height } = useWindowDimensions()
  const [query, setQuery] = useState('')
  const [activeGroup, setActiveGroup] = useState<string>(ALL_GROUPS)
  const [tone, setTone] = useState<SkinToneValue>(0)

  const results = useMemo(() => searchEmoji(query), [query])
  const activeGroupEmojis = useMemo(
    () => EMOJI_GROUPS.find((group) => group.key === activeGroup)?.emojis,
    [activeGroup],
  )
  const activeGroupSet = useMemo(
    () => (activeGroupEmojis ? new Set<CompactEmoji>(activeGroupEmojis) : null),
    [activeGroupEmojis],
  )
  const visibleEmojis = useMemo(
    () => (activeGroupSet ? results.filter((emoji) => activeGroupSet.has(emoji)) : results),
    [activeGroupSet, results],
  )

  const listHeight = Math.round(Math.min(480, height * 0.55))

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      closeLabel="Close emoji picker"
      title={title}
      scrollable={false}
      footer={<ActionButton label="Done" onPress={onClose} intent="neutral" />}>
      <View style={styles.column}>
        <TextField
          accessibilityLabel="Search emoji"
          placeholder="Search emoji"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chipRow}>
          <PickerChip
            label="All"
            selected={activeGroup === ALL_GROUPS}
            onPress={() => setActiveGroup(ALL_GROUPS)}
          />
          {EMOJI_GROUPS.map((group) => (
            <PickerChip
              key={group.key}
              label={group.label}
              selected={activeGroup === group.key}
              onPress={() => setActiveGroup(group.key)}
            />
          ))}
        </ScrollView>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chipRow}>
          {SKIN_TONES.map((option) => (
            <PickerChip
              key={option.value}
              label={option.label}
              selected={tone === option.value}
              onPress={() => setTone(option.value)}
            />
          ))}
        </ScrollView>
        <FlatList
          data={visibleEmojis}
          keyExtractor={(item) => item.hexcode}
          numColumns={NUM_COLUMNS}
          extraData={tone}
          style={[styles.list, { height: listHeight }]}
          contentContainerStyle={styles.listContent}
          columnWrapperStyle={styles.listRow}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={70}
          ListEmptyComponent={(
            <AppText variant="caption" color={theme.colors.textMuted} style={styles.empty}>
              No emoji found.
            </AppText>
          )}
          renderItem={({ item }) => {
            const unicode = emojiForSkinTone(item, tone)
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={item.label}
                onPress={() => onSelect(unicode)}
                style={({ pressed }) => [styles.cell, pressed && { backgroundColor: theme.colors.surface }]}>
                <AppText style={styles.emoji}>{unicode}</AppText>
              </Pressable>
            )
          }}
        />
      </View>
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  column: {
    gap: density.cardGap,
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: density.textStackGap,
    paddingRight: density.cardGap,
  },
  chip: {
    minHeight: 30,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: density.compactCardPadding,
  },
  pressed: {
    opacity: 0.72,
  },
  list: {
    marginTop: density.textPairGap,
  },
  listContent: {
    paddingBottom: density.cardGap,
  },
  listRow: {
    gap: density.textPairGap,
  },
  cell: {
    flex: 1,
    maxWidth: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: density.controlRadius,
  },
  emoji: {
    fontSize: 26,
    lineHeight: 32,
  },
  empty: {
    paddingVertical: density.sectionGap,
    textAlign: 'center',
  },
})
