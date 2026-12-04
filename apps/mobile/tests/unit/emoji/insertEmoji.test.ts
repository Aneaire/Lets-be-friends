import { insertEmojiAtSelection } from '@/features/emoji/insertEmoji'

describe('insert emoji at selection', () => {
  it('inserts at the start of the value', () => {
    expect(insertEmojiAtSelection('hello', '😀', 0, 0)).toEqual({ value: '😀hello', caret: 2 })
  })

  it('inserts in the middle of the value and replaces a range', () => {
    expect(insertEmojiAtSelection('hello', '😀', 2, 2)).toEqual({ value: 'he😀llo', caret: 4 })
    expect(insertEmojiAtSelection('hello', '😀', 1, 4)).toEqual({ value: 'h😀o', caret: 3 })
  })

  it('inserts at the end of the value', () => {
    expect(insertEmojiAtSelection('hello', '😀', 5, 5)).toEqual({ value: 'hello😀', caret: 7 })
  })

  it('clamps null, reversed, and out of range selections', () => {
    expect(insertEmojiAtSelection('hello', '😀', null, null)).toEqual({ value: 'hello😀', caret: 7 })
    expect(insertEmojiAtSelection('hello', '😀', 4, 1)).toEqual({ value: 'h😀o', caret: 3 })
    expect(insertEmojiAtSelection('hello', '😀', -5, 100)).toEqual({ value: '😀', caret: 2 })
  })

  it('counts a multi-code-unit emoji in the caret position', () => {
    const result = insertEmojiAtSelection('ab', '😀', 1, 1)
    expect('😀').toHaveLength(2)
    expect(result.value).toBe('a😀b')
    expect(result.caret).toBe(3)
  })
})
