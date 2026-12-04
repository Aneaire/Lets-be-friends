import compactData from 'emojibase-data/en/compact.json'
import messagesData from 'emojibase-data/en/messages.json'
import emojiVersions from 'emojibase-data/versions/emoji.json'

export type CompactEmoji = {
  group?: number
  hexcode: string
  label: string
  order?: number
  tags?: string[]
  emoticon?: string | string[]
  unicode: string
  skins?: CompactEmoji[]
}

export type EmojiGroup = {
  key: string
  label: string
  emojis: CompactEmoji[]
}

export type SkinToneValue = 0 | 1 | 2 | 3 | 4 | 5

export type SkinTone = {
  value: SkinToneValue
  label: string
}

const COMPONENT_GROUP = 2
const MAX_SEARCH_RESULTS = 240
/**
 * The picker renders with the device emoji font, so older Android and iOS
 * releases draw the newest characters as tofu boxes. Cap the catalogue at the
 * Emoji 16 set that current supported devices can draw. Raise this when the
 * oldest supported OS font ships a newer set.
 */
const MAX_RENDERABLE_EMOJI_VERSION = 16

export const SKIN_TONES: SkinTone[] = [
  { value: 0, label: 'Default' },
  { value: 1, label: 'Light' },
  { value: 2, label: 'Medium light' },
  { value: 3, label: 'Medium' },
  { value: 4, label: 'Medium dark' },
  { value: 5, label: 'Dark' },
]

const allEmojis = compactData as CompactEmoji[]

const renderableHexcodes = new Set<string>(
  Object.entries(emojiVersions as Record<string, string[]>)
    .filter(([version]) => Number(version) <= MAX_RENDERABLE_EMOJI_VERSION)
    .flatMap(([, hexcodes]) => hexcodes),
)

export const COMPACT_EMOJIS: CompactEmoji[] = allEmojis.filter(
  (emoji) => typeof emoji.group === 'number'
    && emoji.group !== COMPONENT_GROUP
    && renderableHexcodes.has(emoji.hexcode),
)

type GroupMessage = {
  key: string
  message: string
  order: number
}

function displayLabel(message: string): string {
  const trimmed = message.trim()
  if (!trimmed) return 'Emoji'
  const capitalized = trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
  return capitalized.length > 18 ? `${capitalized.slice(0, 17).trimEnd()}…` : capitalized
}

export const EMOJI_GROUPS: EmojiGroup[] = (messagesData.groups as GroupMessage[])
  .filter((group) => group.key !== 'component')
  .sort((left, right) => left.order - right.order)
  .map((group) => ({
    key: group.key,
    label: displayLabel(group.message),
    emojis: COMPACT_EMOJIS.filter((emoji) => emoji.group === group.order),
  }))

function matchesQuery(emoji: CompactEmoji, query: string): boolean {
  if (emoji.label.toLowerCase().includes(query)) return true
  if (emoji.tags?.some((tag) => tag.toLowerCase().includes(query))) return true
  const emoticons = emoji.emoticon === undefined
    ? []
    : Array.isArray(emoji.emoticon)
      ? emoji.emoticon
      : [emoji.emoticon]
  return emoticons.some((emoticon) => emoticon.toLowerCase().includes(query))
}

function byOrder(left: CompactEmoji, right: CompactEmoji): number {
  return (left.order ?? Number.MAX_SAFE_INTEGER) - (right.order ?? Number.MAX_SAFE_INTEGER)
}

export function searchEmoji(query: string): CompactEmoji[] {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return COMPACT_EMOJIS
  return COMPACT_EMOJIS
    .filter((emoji) => matchesQuery(emoji, normalized))
    .sort(byOrder)
    .slice(0, MAX_SEARCH_RESULTS)
}

export function emojiForSkinTone(emoji: CompactEmoji, tone: SkinToneValue): string {
  if (tone === 0) return emoji.unicode
  return emoji.skins?.[tone - 1]?.unicode ?? emoji.unicode
}
