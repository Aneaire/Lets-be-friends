// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useRef, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EmojiPickerButton } from '../../src/features/emoji/EmojiPickerButton'

// The library is lazy-loaded inside the panel, so the mock stands in for it
// and exposes one deterministic emoji button.
vi.mock('emoji-picker-react', () => ({
  default: ({
    onEmojiClick,
  }: {
    onEmojiClick: (emojiData: { emoji: string }, event: MouseEvent) => void
  }) => (
    <button type="button" onClick={() => onEmojiClick({ emoji: '😀' }, new MouseEvent('click'))}>
      Insert smile
    </button>
  ),
}))

const DEFAULT_VIEWPORT = { width: 1024, height: 768 }

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width })
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: height })
}

function resetViewport() {
  setViewport(DEFAULT_VIEWPORT.width, DEFAULT_VIEWPORT.height)
}

function triggerRect({ left, top, width = 28, height = 36 }: { left: number; top: number; width?: number; height?: number }) {
  const right = left + width
  const bottom = top + height
  return {
    x: left,
    y: top,
    left,
    top,
    right,
    bottom,
    width,
    height,
    toJSON: () => ({}),
  } as DOMRect
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  resetViewport()
})

function Harness({
  initial = '',
  onInserted,
}: {
  initial?: string
  onInserted?: (caret: number) => void
}) {
  const [value, setValue] = useState(initial)
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  return (
    <>
      <textarea
        ref={fieldRef}
        aria-label="Message"
        value={value}
        onChange={(event) => setValue(event.currentTarget.value)}
      />
      <EmojiPickerButton
        value={value}
        onChange={setValue}
        getField={() => fieldRef.current}
        onInserted={onInserted}
      />
    </>
  )
}

async function openPicker() {
  const trigger = screen.getByRole('button', { name: 'Add emoji' })
  fireEvent.click(trigger)
  const insert = await screen.findByRole('button', { name: 'Insert smile' })
  return { trigger, insert }
}

describe('EmojiPickerButton', () => {
  it('opens the panel from the trigger', async () => {
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: 'Add emoji' })
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(await screen.findByRole('dialog', { name: 'Emoji picker' })).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'Insert smile' })).toBeTruthy()
  })

  it('portals the open panel to the body instead of nesting it in the trigger root', async () => {
    const { container } = render(<Harness />)
    await openPicker()

    const panel = screen.getByRole('dialog', { name: 'Emoji picker' })
    expect(panel.parentElement).toBe(document.body)
    expect(panel.closest('.ds-emoji-picker-root')).toBeNull()
    expect(container.querySelector('.ds-emoji-picker-root')?.contains(panel)).toBe(false)
  })

  it('inserts at the caret and reports the caret after the emoji', async () => {
    const onInserted = vi.fn()
    render(<Harness initial="Hello" onInserted={onInserted} />)
    const field = screen.getByLabelText('Message') as HTMLTextAreaElement
    field.focus()
    field.setSelectionRange(5, 5)

    const { insert } = await openPicker()
    fireEvent.click(insert)

    expect(field.value).toBe('Hello😀')
    expect(onInserted).toHaveBeenCalledWith(7)
  })

  it('inserts at the start of the field', async () => {
    render(<Harness initial="Hello" />)
    const field = screen.getByLabelText('Message') as HTMLTextAreaElement
    field.focus()
    field.setSelectionRange(0, 0)

    const { insert } = await openPicker()
    fireEvent.click(insert)

    expect(field.value).toBe('😀Hello')
  })

  it('keeps the panel open while clicking inside it', async () => {
    render(<Harness initial="Hello" />)
    const field = screen.getByLabelText('Message') as HTMLTextAreaElement
    field.focus()
    field.setSelectionRange(5, 5)

    const { insert } = await openPicker()
    fireEvent.pointerDown(insert)
    fireEvent.click(insert)

    expect(screen.getByRole('dialog', { name: 'Emoji picker' })).toBeTruthy()
    expect(field.value).toBe('Hello😀')
  })

  it('closes on Escape and returns focus to the trigger', async () => {
    render(<Harness />)
    const { trigger } = await openPicker()

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByRole('dialog', { name: 'Emoji picker' })).toBeNull()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger)
  })

  it('closes on an outside pointerdown', async () => {
    render(<Harness />)
    await openPicker()

    fireEvent.pointerDown(document.body)

    expect(screen.queryByRole('dialog', { name: 'Emoji picker' })).toBeNull()
  })

  it('aligns the panel to the trigger and clamps it inside the viewport', async () => {
    setViewport(1024, 768)
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: 'Add emoji' })
    // Trigger near the right edge, low enough for the panel to sit above it.
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(triggerRect({ left: 972, top: 600 }))

    fireEvent.click(trigger)
    const panel = await screen.findByRole('dialog', { name: 'Emoji picker' })

    expect(panel.style.width).toBe('320px')
    expect(panel.style.left).toBe('680px')
    expect(panel.style.top).toBe('172px')
    expect(panel.style.maxHeight).toBe('752px')
  })

  it('pushes the panel right when the trigger sits near the left edge', async () => {
    setViewport(1024, 768)
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: 'Add emoji' })
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(triggerRect({ left: 4, top: 700 }))

    fireEvent.click(trigger)
    const panel = await screen.findByRole('dialog', { name: 'Emoji picker' })

    // The right-aligned panel would start at 32 - 320 = -288, so clamp to 8.
    expect(panel.style.left).toBe('8px')
    expect(panel.style.top).toBe('272px')
  })

  it('keeps the panel inside a short viewport', async () => {
    setViewport(900, 300)
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: 'Add emoji' })
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(triggerRect({ left: 600, top: 140 }))

    fireEvent.click(trigger)
    const panel = await screen.findByRole('dialog', { name: 'Emoji picker' })

    expect(panel.style.top).toBe('8px')
    expect(panel.style.maxHeight).toBe(`${300 - 16}px`)
  })
})
