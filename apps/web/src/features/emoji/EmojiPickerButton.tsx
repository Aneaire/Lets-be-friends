import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { EmojiClickData } from 'emoji-picker-react'
import { Smile } from 'lucide-react'
import { IconButton } from '../../design-system/atoms/IconButton'
import { useThemeChoice } from '../../design-system/atoms/ThemeToggle'
import { insertEmojiAtSelection } from './insertEmoji'

// The picker bundles its own emoji data and toolbar, so it loads only after a
// member opens it. The panel is never rendered during server rendering.
const EmojiPicker = lazy(() => import('emoji-picker-react'))

/** Panel width, frame included. */
const PANEL_WIDTH = 320
/** Panel height: the 380px picker body plus its frame. */
const PANEL_HEIGHT = 420
/** Gap between the panel and the trigger, and between the panel and the viewport edge. */
const VIEWPORT_MARGIN = 8
/** Top and bottom margins, together, when the viewport is too short for the panel. */
const VERTICAL_CHROME = VIEWPORT_MARGIN * 2

type PanelPosition = {
  top: number
  left: number
  width: number
  maxHeight: number
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

/**
 * Places the panel against the trigger rect, clamped to the viewport. The panel
 * lives in a body portal, so the trigger may sit inside a conversation pane,
 * dialog, or comment column with overflow hidden.
 *
 * The frame is a fixed 420px (the 380px picker body plus chrome), which is a
 * little taller than the loaded picker, so reserving it keeps the panel fully
 * visible and stable while the lazy library loads.
 */
function measurePanelPosition(rect: DOMRect): PanelPosition {
  const viewportWidth = typeof window === 'undefined' ? 0 : window.innerWidth
  const viewportHeight = typeof window === 'undefined' ? 0 : window.innerHeight
  const width = Math.max(0, Math.min(PANEL_WIDTH, viewportWidth - VERTICAL_CHROME))
  const maxHeight = Math.max(0, viewportHeight - VERTICAL_CHROME)
  const shortViewport = viewportHeight < PANEL_HEIGHT + VERTICAL_CHROME

  // Prefer the side with room for the whole panel. With neither side fitting,
  // use whichever side has more space and clamp the result.
  const roomAbove = rect.top
  const roomBelow = viewportHeight - rect.bottom
  const placement = roomAbove >= PANEL_HEIGHT + VIEWPORT_MARGIN
    ? 'above'
    : roomBelow >= PANEL_HEIGHT + VIEWPORT_MARGIN
      ? 'below'
      : roomAbove >= roomBelow ? 'above' : 'below'

  const requestedTop = placement === 'above'
    ? rect.top - PANEL_HEIGHT - VIEWPORT_MARGIN
    : rect.bottom + VIEWPORT_MARGIN
  const top = shortViewport
    ? VIEWPORT_MARGIN
    : clamp(requestedTop, VIEWPORT_MARGIN, viewportHeight - PANEL_HEIGHT - VIEWPORT_MARGIN)

  // Align the right edge to the trigger, then push the panel back inside the
  // viewport when the trigger sits near its left edge.
  const left = clamp(
    rect.right - width,
    VIEWPORT_MARGIN,
    viewportWidth - width - VIEWPORT_MARGIN,
  )

  return { top, left, width, maxHeight }
}

export type EmojiField = HTMLInputElement | HTMLTextAreaElement

export type EmojiPickerButtonProps = {
  value: string
  onChange: (value: string) => void
  /** Returns the controlled field the trigger sits beside. */
  getField: () => EmojiField | null
  disabled?: boolean
  label?: string
  className?: string
  /** Receives the caret index after the inserted emoji. */
  onInserted?: (caret: number) => void
}

type FieldSelection = { start: number; end: number }

/** Focus and caret work after the click settles, in browsers and jsdom. */
function afterFrame(callback: () => void) {
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(callback)
    return
  }
  setTimeout(callback, 0)
}

function readSelection(field: EmojiField | null): FieldSelection | null {
  if (!field || typeof field.selectionStart !== 'number') return null
  return { start: field.selectionStart, end: field.selectionEnd ?? field.selectionStart }
}

export function EmojiPickerButton({
  value,
  onChange,
  getField,
  disabled = false,
  label = 'Add emoji',
  className,
  onInserted,
}: EmojiPickerButtonProps) {
  const { theme } = useThemeChoice()
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<PanelPosition | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const selectionRef = useRef<FieldSelection | null>(null)
  const panelId = useId()

  // Opening the panel moves focus off the field, so remember the caret first.
  const rememberSelection = () => {
    const field = getField()
    if (!field || document.activeElement !== field) return
    selectionRef.current = readSelection(field)
  }

  const reposition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    setPosition(measurePanelPosition(trigger.getBoundingClientRect()))
  }, [])

  useEffect(() => {
    if (!open) return
    reposition()
    window.addEventListener('resize', reposition)
    // Capture scrolling from any ancestor scroll container, not only the page.
    window.addEventListener('scroll', reposition, true)
    return () => {
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
    }
  }, [open, reposition])

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      // Keep the surrounding dialog open: Escape belongs to the picker first.
      event.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus()
    }
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (rootRef.current?.contains(target)) return
      // The panel is portaled to the body, so it is outside the trigger root.
      if (panelRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown, true)
    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true)
      document.removeEventListener('pointerdown', handlePointerDown, true)
    }
  }, [open])

  const insert = (emoji: string) => {
    const field = getField()
    const focusedSelection = field && document.activeElement === field ? readSelection(field) : null
    const selection = focusedSelection ?? selectionRef.current
    const next = insertEmojiAtSelection(value, emoji, selection?.start ?? null, selection?.end ?? null)
    selectionRef.current = { start: next.caret, end: next.caret }
    onChange(next.value)
    onInserted?.(next.caret)
    afterFrame(() => {
      const target = getField()
      if (!target) return
      target.focus()
      target.setSelectionRange(next.caret, next.caret)
    })
  }

  const canRenderPanel = open && position !== null && typeof document !== 'undefined'

  return (
    <div className="ds-emoji-picker-root" ref={rootRef}>
      <IconButton
        ref={triggerRef}
        label={label}
        className={className}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onPointerDown={rememberSelection}
        onClick={() => {
          rememberSelection()
          if (open) {
            setOpen(false)
            return
          }
          // Measure before opening so the first paint of the panel is already
          // in the right place, outside any clipped conversation pane.
          const trigger = triggerRef.current
          if (trigger) setPosition(measurePanelPosition(trigger.getBoundingClientRect()))
          setOpen(true)
        }}
      >
        <Smile size={18} aria-hidden="true" />
      </IconButton>
      {canRenderPanel && createPortal(
        <div
          ref={panelRef}
          className="ds-emoji-picker-panel"
          id={panelId}
          role="dialog"
          aria-label="Emoji picker"
          style={{
            top: position.top,
            left: position.left,
            width: position.width,
            maxHeight: position.maxHeight,
          }}
        >
          <Suspense fallback={<p className="ds-emoji-picker-loading">Loading emoji</p>}>
            <EmojiPicker
              theme={theme}
              emojiStyle="native"
              previewConfig={{ showPreview: false }}
              searchPlaceholder="Search emoji"
              lazyLoadEmojis
              width="100%"
              height={380}
              onEmojiClick={(emojiData: EmojiClickData) => insert(emojiData.emoji)}
            />
          </Suspense>
        </div>,
        document.body,
      )}
    </div>
  )
}
