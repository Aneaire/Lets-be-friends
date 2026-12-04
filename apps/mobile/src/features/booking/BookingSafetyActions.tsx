import * as ImagePicker from 'expo-image-picker'
import type { BookingStatus } from '@lets-be-friends/shared'
import { useMutation } from 'convex/react'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { Image, Platform, Pressable, StyleSheet, View, type TextInputProps } from 'react-native'

import { mobileApi, type BookingId, type ReviewMediaUploadId, type StorageId } from '@/backend/client'
import {
  canSubmitBookingReview,
  reviewPhotoSelectionError,
  reviewPhotoValidationError,
  validateReportReason,
  validateReviewInput,
} from '@/data/bookingActions'
import { EmojiPickerSheet } from '@/features/emoji/EmojiPickerSheet'
import { EmojiTrigger } from '@/features/emoji/EmojiTrigger'
import { useEmojiInsertion } from '@/features/emoji/useEmojiInsertion'
import { preparePostMedia, uploadPostMedia } from '@/features/social/postMediaUpload'
import { ReviewContent } from '@/features/social/ReviewContent'
import { useAppTheme } from '@/theme/ThemeProvider'

import { ActionButton } from '@/design-system/atoms/ActionButton'
import { TextField } from '@/design-system/atoms/Field'
import { AppText } from '@/design-system/atoms/Typography'
import { Dialog } from '@/design-system/molecules/Dialog'
import { FormField } from '@/design-system/molecules/FormField'
import { useAppToastMessage } from '@/design-system/molecules/AppToast'
import { density } from '@/theme/tokens'
import { mediaLibraryPermission } from '@/media/mediaLibraryPermission'

/**
 * FormField clones the accessibility and invalid props onto its single child,
 * so this component forwards them to the text field and keeps the emoji
 * trigger aligned beside it without another picker instance.
 */
function ReviewTextArea({
  invalid,
  accessibilityLabel,
  accessibilityHint,
  onEmojiPress,
  style,
  ...props
}: TextInputProps & { invalid?: boolean; onEmojiPress: () => void }) {
  return (
    <View style={styles.fieldRow}>
      <TextField
        {...props}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        invalid={invalid}
        style={[styles.multiline, styles.fieldFlex, style]}
      />
      <EmojiTrigger onPress={onEmojiPress} />
    </View>
  )
}

export function BookingSafetyActions({ bookingId, status, viewerHasReviewed, viewerReviewId }: {
  bookingId: BookingId
  status: BookingStatus
  viewerHasReviewed: boolean
  viewerReviewId?: string
}) {
  const theme = useAppTheme()
  const createReport = useMutation(mobileApi.reports.create)
  const submitReview = useMutation(mobileApi.reviews.submit)
  const generateUploadUrl = useMutation(mobileApi.reviews.generateImageUploadUrl)
  const registerUpload = useMutation(mobileApi.reviews.registerImageUpload)
  const discardUpload = useMutation(mobileApi.reviews.discardImageUpload)
  const [form, setForm] = useState<'report' | 'review' | null>(null)
  const [reason, setReason] = useState('')
  const [rating, setRating] = useState<number | null>(null)
  const [reviewBody, setReviewBody] = useState('')
  const [photoAsset, setPhotoAsset] = useState<ImagePicker.ImagePickerAsset | null>(null)
  const [photoError, setPhotoError] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [reportSubmitted, setReportSubmitted] = useState(false)
  const [submittedReviewId, setSubmittedReviewId] = useState<string | null>(null)
  const reviewEmoji = useEmojiInsertion()
  const busyRef = useRef(false)
  useAppToastMessage(message)
  const canReview = canSubmitBookingReview(status, viewerHasReviewed || submittedReviewId !== null)
  const publishedReviewId = submittedReviewId ?? (viewerHasReviewed ? viewerReviewId : undefined)

  function open(nextForm: 'report' | 'review') {
    if (busyRef.current || (nextForm === 'report' && reportSubmitted)) return
    setMessage('')
    setForm(nextForm)
  }

  function close() {
    if (busyRef.current) return
    setForm(null)
  }

  async function chooseReviewPhoto() {
    if (busyRef.current) return
    setPhotoError('')
    setMessage('')
    try {
      if (Platform.OS !== 'web') {
        const permission = await mediaLibraryPermission()
        if (!permission.granted) {
          setPhotoError('Photo access is needed only to choose a review photo from your library.')
          return
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.9,
      })
      const asset = result.canceled ? undefined : result.assets[0]
      if (!asset) return
      const validationError = reviewPhotoSelectionError(asset)
      if (validationError) {
        setPhotoError(validationError)
        return
      }
      setPhotoAsset(asset)
    } catch {
      setPhotoError('The image library could not be opened. Please try again.')
    }
  }

  async function report() {
    if (busyRef.current || reportSubmitted) return
    const validation = validateReportReason(reason)
    if (!validation.ok) {
      setMessage(validation.message)
      return
    }
    busyRef.current = true
    setBusy(true)
    setMessage('')
    try {
      await createReport({ targetType: 'booking', targetId: String(bookingId), reason: validation.reason })
      setReportSubmitted(true)
      setReason('')
      setForm(null)
      setMessage('Report sent for safety review. Booking funds may be held while it is reviewed.')
    } catch {
      setMessage('This report could not be sent. Please review the details and try again.')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  async function review() {
    if (busyRef.current) return
    const validation = validateReviewInput(rating ?? 0, reviewBody)
    if (!validation.ok) {
      setMessage(validation.message)
      return
    }
    const photoValidation = photoAsset ? reviewPhotoSelectionError(photoAsset) : null
    if (photoValidation) {
      setPhotoError(photoValidation)
      return
    }
    busyRef.current = true
    setBusy(true)
    setMessage('')
    setPhotoError('')
    let imageUploadId: ReviewMediaUploadId | undefined
    let storageId: StorageId | undefined
    let published = false
    try {
      if (photoAsset) {
        const grant = await generateUploadUrl({})
        imageUploadId = grant.uploadId as ReviewMediaUploadId
        const prepared = await preparePostMedia({ uri: photoAsset.uri, mimeType: photoAsset.mimeType || 'image/jpeg' })
        const preparedError = reviewPhotoValidationError({ mimeType: prepared.mimeType, fileSize: prepared.fileSize })
        if (preparedError) throw new Error(preparedError)
        storageId = await uploadPostMedia(grant.uploadUrl, prepared) as StorageId
        await registerUpload({ uploadId: imageUploadId, storageId })
      }
      const reviewId = await submitReview({ bookingId, rating: validation.rating, body: validation.body, ...(imageUploadId ? { imageUploadId } : {}) })
      published = true
      setSubmittedReviewId(String(reviewId))
      setForm(null)
      setReviewBody('')
      setRating(null)
      setPhotoAsset(null)
      setMessage('Review submitted. Thank you for sharing your experience.')
    } catch {
      setMessage('This review could not be submitted. Refresh the booking and try again.')
    } finally {
      if (imageUploadId && !published) await discardUpload({ uploadId: imageUploadId, storageId }).catch(() => undefined)
      busyRef.current = false
      setBusy(false)
    }
  }

  return (
    <View style={styles.section}>
      <View style={styles.copy}>
        <AppText variant="heading">Safety and feedback</AppText>
        <AppText variant="caption" color={theme.colors.textMuted}>Reports are private safety submissions. Reviews are shared only when the booking review window is open.</AppText>
      </View>
      {canReview ? <ActionButton label="Write a review" onPress={() => open('review')} intent="social" /> : null}
      {publishedReviewId ? (
        <ActionButton
          label="View your review"
          onPress={() => router.push({ pathname: '/review/[id]', params: { id: publishedReviewId } })}
          intent="social"
          secondary
        />
      ) : null}
      {reportSubmitted
        ? <ActionButton label="Report sent" onPress={() => undefined} disabled secondary />
        : <ActionButton label="Report this booking" onPress={() => open('report')} intent="danger" secondary />}
      {message ? <AppText accessibilityLiveRegion="polite" variant="caption" color={theme.colors.textMuted}>{message}</AppText> : null}
      <Dialog
        visible={form !== null}
        onClose={close}
        closeLabel="Close form"
        title={form === 'report' ? 'Report this booking' : 'Review this booking'}
        description={form === 'report'
          ? 'Describe what happened. This goes to the safety review team and may place a hold on booking funds.'
          : 'Choose a rating from 1 to 5. A written note and an optional photo can be shared.'}
        busy={busy}
        footer={(
          <View style={styles.actions}>
            <ActionButton
              label={form === 'report' ? 'Send report' : 'Submit review'}
              onPress={() => { void (form === 'report' ? report() : review()) }}
              intent={form === 'report' ? 'danger' : 'social'}
              loading={busy}
            />
            <ActionButton label="Cancel" onPress={close} intent="neutral" disabled={busy} secondary />
          </View>
        )}>
        <View style={styles.form}>
          {form === 'report' ? (
            <FormField
              label="Report details"
              error={reason.length > 2_000 ? 'Report details can be up to 2,000 characters.' : undefined}
              hint={`${reason.length}/2,000 characters`}>
              <TextField
                value={reason}
                onChangeText={(value) => { setReason(value); setMessage('') }}
                placeholder="Explain why this booking needs a safety review"
                multiline
                maxLength={2_001}
                editable={!busy}
                style={styles.multiline}
              />
            </FormField>
          ) : (
            <>
              <View accessibilityRole="radiogroup" style={styles.ratings}>
                {[1, 2, 3, 4, 5].map((value) => (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityLabel={`${value} star${value === 1 ? '' : 's'}`}
                    accessibilityState={{ checked: rating === value, disabled: busy }}
                    disabled={busy}
                    onPress={() => { setRating(value); setMessage('') }}
                    style={({ pressed }) => [
                      styles.rating,
                      {
                        borderColor: rating === value ? theme.colors.socialControl : theme.colors.border,
                        backgroundColor: rating === value ? theme.colors.socialSoft : theme.colors.surfaceRaised,
                      },
                      busy && styles.disabled,
                      pressed && styles.pressed,
                    ]}>
                    <AppText variant="bodyStrong" color={rating === value ? theme.colors.socialText : theme.colors.text}>{value} ★</AppText>
                  </Pressable>
                ))}
              </View>
              <FormField
                label="Review"
                optional
                error={reviewBody.length > 1_000 ? 'Reviews can be up to 1,000 characters.' : undefined}
                hint={`${reviewBody.length}/1,000 characters`}>
                <ReviewTextArea
                  value={reviewBody}
                  onChangeText={(value) => {
                    reviewEmoji.setCaret(value.length)
                    setReviewBody(value)
                    setMessage('')
                  }}
                  onSelectionChange={reviewEmoji.onSelectionChange}
                  placeholder="Share optional feedback"
                  multiline
                  maxLength={1_001}
                  editable={!busy}
                  onEmojiPress={reviewEmoji.open}
                />
              </FormField>
              <View style={styles.photoSection}>
                <ActionButton
                  label={photoAsset ? 'Change photo' : 'Add photo'}
                  icon="image-outline"
                  intent="social"
                  secondary
                  compact
                  disabled={busy}
                  onPress={() => void chooseReviewPhoto()}
                />
                {photoAsset ? (
                  <View style={styles.photoPreviewWrap}>
                    <Image
                      source={{ uri: photoAsset.uri }}
                      resizeMode="cover"
                      accessibilityLabel="Selected review photo"
                      style={[styles.photoPreview, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Remove review photo"
                      disabled={busy}
                      onPress={() => { setPhotoAsset(null); setPhotoError('') }}
                      style={({ pressed }) => [styles.photoRemove, { backgroundColor: theme.colors.inverse }, pressed && styles.pressed]}
                    >
                      <AppText variant="label" color={theme.colors.inverseText}>×</AppText>
                    </Pressable>
                  </View>
                ) : null}
                {photoError ? <AppText accessibilityRole="alert" variant="caption" color={theme.colors.danger}>{photoError}</AppText> : null}
              </View>
              <View style={[styles.preview, { borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}>
                <AppText variant="label" color={theme.colors.social}>LIVE PREVIEW</AppText>
                <ReviewContent
                  review={{
                    reviewerDisplayName: 'You',
                    rating: rating ?? 0,
                    body: reviewBody.trim() || undefined,
                    imageUrl: photoAsset?.uri,
                  }}
                />
                <AppText variant="caption" color={theme.colors.textMuted}>
                  Reviews with a note or a photo are the ones that reach the feed. A rating on its own stays on the booking.
                </AppText>
              </View>
            </>
          )}
          {message && form ? <AppText accessibilityRole="alert" variant="caption" color={theme.colors.danger}>{message}</AppText> : null}
        </View>
      </Dialog>
      <EmojiPickerSheet
        visible={reviewEmoji.visible}
        onClose={reviewEmoji.close}
        onSelect={(selected) => setReviewBody(reviewEmoji.insert(reviewBody, selected).value)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: density.cardGap },
  copy: { gap: density.textStackGap },
  form: { gap: density.cardGap },
  actions: { gap: density.cardGap },
  multiline: { minHeight: 120 },
  fieldRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  fieldFlex: { flex: 1, minWidth: 0 },
  photoSection: { gap: density.cardGap },
  photoPreviewWrap: { position: 'relative', width: 108, },
  photoPreview: { width: 108, height: 81, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10 },
  preview: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: density.compactCardPadding, gap: density.textStackGap },
  photoRemove: { position: 'absolute', top: 4, right: 4, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  ratings: { flexDirection: 'row', flexWrap: 'wrap', gap: density.cardGap },
  rating: {
    minWidth: 54,
    minHeight: density.controlHeight,
    borderWidth: 1,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  disabled: { opacity: 0.52 },
  pressed: { opacity: 0.76 },
})
