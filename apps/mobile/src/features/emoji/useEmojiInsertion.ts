import { useRef, useState } from 'react'
import {
  Keyboard,
  type NativeSyntheticEvent,
  type TextInputSelectionChangeEventData,
} from 'react-native'

import { insertEmojiAtSelection } from './insertEmoji'

export type EmojiFieldSelection = {
  start: number
  end: number
}

export type EmojiInsertionController = {
  visible: boolean
  open: () => void
  close: () => void
  onSelectionChange: (event: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => void
  setCaret: (index: number) => void
  insert: (value: string, emoji: string) => { value: string; caret: number }
}

export function caretSelection(index: number): EmojiFieldSelection {
  const caret = Number.isFinite(index) ? Math.max(0, Math.trunc(index)) : 0
  return { start: caret, end: caret }
}

/**
 * Pure insertion step for a controlled text field. Returns the next value and
 * the caret that belongs to it, so the controller and the field stay in sync.
 */
export function insertEmojiInField(
  value: string,
  emoji: string,
  selection: EmojiFieldSelection,
): { value: string; selection: EmojiFieldSelection } {
  const next = insertEmojiAtSelection(value, emoji, selection.start, selection.end)
  return { value: next.value, selection: caretSelection(next.caret) }
}

/**
 * Shared caret-aware emoji insertion for a single text field. The hook owns the
 * picker visibility and the last known selection, dismisses the keyboard before
 * opening, and returns the next value so each caller can keep its own
 * controlled state. It never submits or saves on its own.
 */
export function useEmojiInsertion(): EmojiInsertionController {
  const selection = useRef<EmojiFieldSelection | null>(null)
  const [visible, setVisible] = useState(false)

  function open() {
    Keyboard.dismiss()
    setVisible(true)
  }

  function close() {
    setVisible(false)
  }

  function onSelectionChange(event: NativeSyntheticEvent<TextInputSelectionChangeEventData>) {
    const { start, end } = event.nativeEvent.selection
    selection.current = { start, end }
  }

  function setCaret(index: number) {
    selection.current = caretSelection(index)
  }

  function insert(value: string, emoji: string) {
    const next = insertEmojiInField(value, emoji, selection.current ?? caretSelection(value.length))
    selection.current = next.selection
    return { value: next.value, caret: next.selection.start }
  }

  return { visible, open, close, onSelectionChange, setCaret, insert }
}
