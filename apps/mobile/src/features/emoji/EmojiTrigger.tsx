import { IconButton } from '@/design-system/atoms/IconButton'

/**
 * The emoji entry point is a neutral editing tool, not a social call to action,
 * so every field uses the same neutral trigger and the same label.
 */
export function EmojiTrigger({ onPress, disabled = false }: {
  onPress: () => void
  disabled?: boolean
}) {
  return (
    <IconButton
      label="Add emoji"
      icon="happy-outline"
      tone="neutral"
      disabled={disabled}
      onPress={onPress}
    />
  )
}
