import { StyleSheet, View } from 'react-native'

import { ActionButton } from '@/design-system/atoms/ActionButton'
import { TextField } from '@/design-system/atoms/Field'
import { AppText } from '@/design-system/atoms/Typography'
import { BottomSheet } from '@/design-system/molecules/BottomSheet'
import { EmojiPickerSheet } from '@/features/emoji/EmojiPickerSheet'
import { EmojiTrigger } from '@/features/emoji/EmojiTrigger'
import { useEmojiInsertion } from '@/features/emoji/useEmojiInsertion'
import { useAppTheme } from '@/theme/ThemeProvider'
import { density } from '@/theme/tokens'

import { commentEditError } from './commentActions'

export function EditCommentSheet({ visible, body, busy, error, onBodyChange, onSave, onClose }: {
  visible: boolean
  body: string
  busy: boolean
  error: string
  onBodyChange: (body: string) => void
  onSave: () => void
  onClose: () => void
}) {
  const theme = useAppTheme()
  const validationError = commentEditError(body)
  const emoji = useEmojiInsertion()

  return (
    <>
      <BottomSheet
        visible={visible}
        title="Edit comment"
        description="Update what you wrote in this conversation."
        closeLabel="Close comment editor"
        busy={busy}
        onClose={onClose}
        footer={(
          <View style={styles.actions}>
            <ActionButton
              label={busy ? 'Saving' : 'Save changes'}
              intent="social"
              loading={busy}
              disabled={busy || Boolean(validationError)}
              onPress={onSave}
            />
            <ActionButton label="Cancel" intent="neutral" secondary disabled={busy} onPress={onClose} />
          </View>
        )}
      >
        <View style={styles.body}>
          <View style={styles.fieldRow}>
            <TextField
              accessibilityLabel="Edit comment"
              value={body}
              onChangeText={(value) => {
                emoji.setCaret(value.length)
                onBodyChange(value)
              }}
              onSelectionChange={emoji.onSelectionChange}
              placeholder="Update your comment"
              multiline
              maxLength={501}
              editable={!busy}
              invalid={Boolean(validationError)}
              style={[styles.editor, styles.fieldFlex]}
            />
            <EmojiTrigger onPress={emoji.open} disabled={busy} />
          </View>
          <AppText
            accessibilityRole={validationError ? 'alert' : undefined}
            variant="caption"
            color={validationError ? theme.colors.danger : theme.colors.textMuted}
          >
            {validationError || `${body.length}/500`}
          </AppText>
          {error ? <AppText accessibilityRole="alert" variant="caption" color={theme.colors.danger}>{error}</AppText> : null}
        </View>
      </BottomSheet>
      <EmojiPickerSheet
        visible={emoji.visible}
        onClose={emoji.close}
        onSelect={(selected) => onBodyChange(emoji.insert(body, selected).value)}
      />
    </>
  )
}

const styles = StyleSheet.create({
  body: { gap: density.textPairGap },
  editor: { minHeight: 132 },
  fieldRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  fieldFlex: { flex: 1, minWidth: 0 },
  actions: { gap: density.cardGap },
})
