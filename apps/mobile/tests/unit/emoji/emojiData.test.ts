import compactData from 'emojibase-data/en/compact.json'

import {
  COMPACT_EMOJIS,
  EMOJI_GROUPS,
  emojiForSkinTone,
  searchEmoji,
} from '@/features/emoji/emojiData'

describe('emoji data', () => {
  it('builds nine display groups and leaves out components', () => {
    expect(EMOJI_GROUPS).toHaveLength(9)
    expect(EMOJI_GROUPS.some((group) => group.key === 'component')).toBe(false)
    expect(EMOJI_GROUPS.every((group) => group.emojis.length > 0)).toBe(true)
    expect(EMOJI_GROUPS[0].label).toBe('Smileys & emotion')
  })

  it('keeps only categorized, non-component emojis', () => {
    expect(COMPACT_EMOJIS.every((emoji) => typeof emoji.group === 'number' && emoji.group !== 2)).toBe(true)
    expect(COMPACT_EMOJIS.length).toBeGreaterThan(1_000)
    expect(COMPACT_EMOJIS.length).toBeLessThan(compactData.length)
  })

  it('hides emoji newer than the device font can draw', () => {
    // Cracking face is Emoji 18, so the picker must not offer it to older fonts.
    expect(COMPACT_EMOJIS.some((emoji) => emoji.hexcode === '1FAEB')).toBe(false)
    expect(COMPACT_EMOJIS.some((emoji) => emoji.hexcode === '1F600')).toBe(true)
  })

  it('finds a waving hand by tag regardless of case', () => {
    const matches = searchEmoji('WAVE')
    expect(matches.some((emoji) => emoji.label === 'waving hand')).toBe(true)
  })

  it('returns every emoji for an empty query', () => {
    expect(searchEmoji('')).toBe(COMPACT_EMOJIS)
    expect(searchEmoji('   ')).toBe(COMPACT_EMOJIS)
  })

  it('returns no results for an unmatched query', () => {
    expect(searchEmoji('zzzz-no-match')).toEqual([])
  })

  it('applies skin tones when available and falls back to the base emoji', () => {
    const wavingHand = COMPACT_EMOJIS.find((emoji) => emoji.hexcode === '1F44B')
    expect(wavingHand).toBeDefined()
    expect(emojiForSkinTone(wavingHand!, 0)).toBe(wavingHand!.unicode)
    const medium = emojiForSkinTone(wavingHand!, 3)
    expect(medium).not.toBe(wavingHand!.unicode)
    expect(medium).toBe(wavingHand!.skins?.[2]?.unicode)

    const grinningFace = COMPACT_EMOJIS.find((emoji) => emoji.hexcode === '1F600')
    expect(grinningFace).toBeDefined()
    expect(grinningFace!.skins).toBeUndefined()
    expect(emojiForSkinTone(grinningFace!, 5)).toBe(grinningFace!.unicode)
  })
})
