import type { ReactNode } from 'react'
import { EmojiPickerButton, type EmojiField } from './EmojiPickerButton'

/**
 * Puts the neutral emoji trigger beside a raw text field without changing the
 * field's own input handling. The field keeps its caret and focus behavior;
 * the trigger only inserts at the current selection.
 */
export function EmojiTextField({
  value,
  onChange,
  getField,
  children,
  disabled,
  label,
  className,
  onInserted,
}: {
  value: string
  onChange: (value: string) => void
  getField: () => EmojiField | null
  children: ReactNode
  disabled?: boolean
  label?: string
  className?: string
  onInserted?: (caret: number) => void
}) {
  return (
    <div className={className ? `social-emoji-field ${className}` : 'social-emoji-field'}>
      {children}
      <EmojiPickerButton
        value={value}
        onChange={onChange}
        getField={getField}
        disabled={disabled}
        label={label}
        onInserted={onInserted}
      />
    </div>
  )
}
