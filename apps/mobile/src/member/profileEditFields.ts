export const PROFILE_NAME_MAX = 80
export const PROFILE_BIO_MAX = 500
export const PROFILE_THINGS_TO_KNOW_MAX = 500

export function profileEditFieldCopy(displayName: string, bio: string, thingsToKnow = '') {
  const nameLength = displayName.trim().length
  const bioLength = bio.trim().length
  const thingsToKnowLength = thingsToKnow.trim().length
  const nameError = nameLength === 0
    ? 'Display name is required.'
    : nameLength > PROFILE_NAME_MAX
      ? `Display name must be ${PROFILE_NAME_MAX} characters or fewer.`
      : undefined
  const bioError = bioLength === 0
    ? 'Bio is required.'
    : bioLength > PROFILE_BIO_MAX
      ? `Bio must be ${PROFILE_BIO_MAX} characters or fewer.`
      : undefined
  const thingsToKnowError = thingsToKnowLength > PROFILE_THINGS_TO_KNOW_MAX
    ? `Things you should know about me must be ${PROFILE_THINGS_TO_KNOW_MAX} characters or fewer.`
    : undefined
  return {
    nameLength,
    bioLength,
    thingsToKnowLength,
    nameHint: `${nameLength}/${PROFILE_NAME_MAX} characters. Shown to other members.`,
    nameError,
    bioHint: `${bioLength}/${PROFILE_BIO_MAX} characters. Describe a talent or everyday skill you can share.`,
    bioError,
    thingsToKnowHint: `${thingsToKnowLength}/${PROFILE_THINGS_TO_KNOW_MAX} characters. Optional. Share access needs, communication preferences, or planning notes.`,
    thingsToKnowError,
  }
}

export function canSaveProfileEdit(nameLength: number, bioLength: number, busy: boolean, thingsToKnowLength = 0) {
  return nameLength > 0
    && nameLength <= PROFILE_NAME_MAX
    && bioLength > 0
    && bioLength <= PROFILE_BIO_MAX
    && thingsToKnowLength <= PROFILE_THINGS_TO_KNOW_MAX
    && !busy
}
