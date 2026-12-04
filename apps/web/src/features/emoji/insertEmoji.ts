export type EmojiInsertion = {
  value: string
  caret: number
}

function clampIndex(index: number | null | undefined, length: number): number | null {
  if (index === null || index === undefined || Number.isNaN(index)) return null
  return Math.min(Math.max(Math.trunc(index), 0), length)
}

/**
 * Inserts an emoji into a controlled field value at the given selection.
 *
 * Selection values may be null (the field was never focused) or out of range,
 * so they are clamped to the current value. A null selection appends at the
 * end. The returned caret is a UTF-16 index, ready for setSelectionRange.
 */
export function insertEmojiAtSelection(
  value: string,
  emoji: string,
  selectionStart: number | null | undefined,
  selectionEnd: number | null | undefined,
): EmojiInsertion {
  const length = value.length
  const start = clampIndex(selectionStart, length) ?? length
  const clampedEnd = clampIndex(selectionEnd, length) ?? start
  const end = Math.max(clampedEnd, start)
  return {
    value: `${value.slice(0, start)}${emoji}${value.slice(end)}`,
    caret: start + emoji.length,
  }
}
