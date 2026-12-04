import { emojiForSkinTone, type CompactEmoji, type SkinToneValue } from './emojiData'

export type EmojiInsertion = {
  value: string
  caret: number
}

function clampSelectionIndex(index: number | null | undefined, length: number): number {
  if (index === null || index === undefined || !Number.isFinite(index)) return length
  return Math.max(0, Math.min(Math.trunc(index), length))
}

export function insertEmojiAtSelection(
  value: string,
  emoji: string,
  selectionStart?: number | null,
  selectionEnd?: number | null,
): EmojiInsertion {
  const length = value.length
  const start = clampSelectionIndex(selectionStart, length)
  const end = clampSelectionIndex(selectionEnd, length)
  const from = Math.min(start, end)
  const to = Math.max(start, end)
  const nextValue = `${value.slice(0, from)}${emoji}${value.slice(to)}`
  return { value: nextValue, caret: from + emoji.length }
}

export function formatEmojiWithTone(emoji: CompactEmoji, tone: SkinToneValue): string {
  return emojiForSkinTone(emoji, tone)
}
