import {
  caretSelection,
  insertEmojiInField,
} from '@/features/emoji/useEmojiInsertion'

describe('emoji field insertion', () => {
  it('inserts at the start of the field and keeps the caret after the emoji', () => {
    expect(insertEmojiInField('hello', '😀', caretSelection(0))).toEqual({
      value: '😀hello',
      selection: { start: 2, end: 2 },
    })
  })

  it('inserts in the middle of the field', () => {
    expect(insertEmojiInField('hello', '😀', caretSelection(2))).toEqual({
      value: 'he😀llo',
      selection: { start: 4, end: 4 },
    })
  })

  it('inserts at the end of the field', () => {
    expect(insertEmojiInField('hello', '😀', caretSelection(5))).toEqual({
      value: 'hello😀',
      selection: { start: 7, end: 7 },
    })
  })

  it('replaces a selected range', () => {
    expect(insertEmojiInField('hello', '😀', { start: 1, end: 4 })).toEqual({
      value: 'h😀o',
      selection: { start: 3, end: 3 },
    })
  })

  it('places the caret after a multi-code-unit emoji', () => {
    const flag = '🇺🇸'
    expect(flag).toHaveLength(4)
    expect(insertEmojiInField('ab', flag, caretSelection(1))).toEqual({
      value: 'a🇺🇸b',
      selection: { start: 5, end: 5 },
    })
  })

  it('normalizes a caret to a non-negative whole number', () => {
    expect(caretSelection(-4)).toEqual({ start: 0, end: 0 })
    expect(caretSelection(3.8)).toEqual({ start: 3, end: 3 })
    expect(caretSelection(Number.NaN)).toEqual({ start: 0, end: 0 })
  })
})
