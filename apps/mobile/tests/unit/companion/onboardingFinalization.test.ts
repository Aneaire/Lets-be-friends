import {
  finalizeOnboarding,
  onboardingLocationPreview,
  type FinalizeDeps,
} from '@/features/companion/onboardingFinalization'

function deps(overrides: Partial<FinalizeDeps> = {}): FinalizeDeps & { calls: string[] } {
  const calls: string[] = []
  return {
    viewerUsername: undefined,
    usernameReady: true,
    normalizedUsername: 'maya_friend',
    location: { latitude: 10.31, longitude: 123.89 },
    termsAccepted: true,
    privacyAccepted: true,
    alreadyAccepted: false,
    policyOnly: false,
    goal: 'companion',
    firstName: 'Maya',
    lastName: 'Friend',
    bio: 'Member bio.',
    categories: ['Coffee and meals'],
    claimUsername: async () => { calls.push('claimUsername') },
    saveOnboardingLocationAndConsent: async () => { calls.push('save') },
    updateProfile: async () => { calls.push('updateProfile') },
    completeOnboarding: async () => { calls.push('completeOnboarding') },
    policyVersion: '2026-10-17',
    ...overrides,
    calls,
  }
}

describe('mobile onboarding finalization', () => {
  it('saves the Companion name, bio, and categories before completing the guide', async () => {
    const profiles: unknown[] = []
    const d = deps({
      updateProfile: async (payload) => { profiles.push(payload); d.calls.push('updateProfile') },
    })
    await finalizeOnboarding('complete', d)
    expect(d.calls).toEqual(['claimUsername', 'save', 'updateProfile', 'completeOnboarding'])
    expect(profiles[0]).toEqual({
      displayName: 'Maya Friend',
      firstName: 'Maya',
      lastName: 'Friend',
      bio: 'Member bio.',
      onboardingCategories: ['Coffee and meals'],
    })
  })

  it('never submits a Companion application from the welcome guide', async () => {
    const d = deps()
    await finalizeOnboarding('complete', d)
    expect(d.calls).not.toContain('submitApplication')
  })

  it('saves the optional things-you-should-know note with the profile', async () => {
    const profiles: unknown[] = []
    const d = deps({
      thingsToKnow: '  Uses a wheelchair.  ',
      updateProfile: async (payload) => { profiles.push(payload); d.calls.push('updateProfile') },
    })
    await finalizeOnboarding('complete', d)
    expect(profiles[0]).toMatchObject({ thingsToKnow: 'Uses a wheelchair.' })
  })

  it('sends the raw fix for server jitter while exposing only a rounded preview', async () => {
    const payloads: unknown[] = []
    const location = { latitude: 10.315678, longitude: 123.891234 }
    const d = deps({
      goal: 'member', categories: [], location,
      saveOnboardingLocationAndConsent: async (payload) => { payloads.push(payload); d.calls.push('save') },
    })
    await finalizeOnboarding('complete', d)
    expect(payloads[0]).toMatchObject(location)
    expect(onboardingLocationPreview(location)).toEqual({ latitude: 10.32, longitude: 123.89 })
  })

  it('completes a member with the confirmed name, bio, and acceptance saved before completion', async () => {
    const profiles: unknown[] = []
    const d = deps({
      goal: 'member',
      categories: [],
      updateProfile: async (payload) => { profiles.push(payload); d.calls.push('updateProfile') },
    })
    await finalizeOnboarding('complete', d)
    expect(d.calls).toEqual(['claimUsername', 'save', 'updateProfile', 'completeOnboarding'])
    expect(profiles[0]).toEqual({
      displayName: 'Maya Friend',
      firstName: 'Maya',
      lastName: 'Friend',
      bio: 'Member bio.',
    })
  })

  it('requires both boxes unless the current acceptance is already remembered', async () => {
    const missing = deps({ goal: 'member', categories: [], termsAccepted: false, privacyAccepted: false })
    await expect(finalizeOnboarding('complete', missing)).rejects.toMatchObject({ code: 'acceptance' })
    expect(missing.calls).toEqual([])
    const single = deps({ goal: 'member', categories: [], termsAccepted: false, privacyAccepted: true })
    await expect(finalizeOnboarding('complete', single)).rejects.toMatchObject({ code: 'acceptance' })
    expect(single.calls).toEqual([])
    await expect(finalizeOnboarding('complete', deps({ goal: 'member', categories: [], termsAccepted: true, privacyAccepted: true }))).resolves.toBeUndefined()
    await expect(finalizeOnboarding('complete', deps({ goal: 'member', categories: [], termsAccepted: false, privacyAccepted: false, alreadyAccepted: true }))).resolves.toBeUndefined()
  })

  it('requires the confirmed name and a public bio before any persistence', async () => {
    const missingBio = deps({ goal: 'member', categories: [], bio: '   ' })
    await expect(finalizeOnboarding('complete', missingBio)).rejects.toMatchObject({
      code: 'profile',
      message: 'Add a short bio about the skills, talents, or everyday help you can share.',
    })
    expect(missingBio.calls).toEqual([])
    const missingCompanionBio = deps({ goal: 'companion', bio: '   ' })
    await expect(finalizeOnboarding('complete', missingCompanionBio)).rejects.toMatchObject({
      code: 'profile',
      message: 'Add a short bio about the skills, talents, or everyday help you can share.',
    })
    expect(missingCompanionBio.calls).toEqual([])
    const missingLastName = deps({ goal: 'member', categories: [], lastName: '  ' })
    await expect(finalizeOnboarding('complete', missingLastName)).rejects.toMatchObject({
      code: 'profile',
      message: 'Enter your first and last name.',
    })
    expect(missingLastName.calls).toEqual([])
  })

  it('skips name validation and profile writes entirely for policy-only reacceptance', async () => {
    const d = deps({ categories: [], policyOnly: true, firstName: '', lastName: '', bio: '' })
    await finalizeOnboarding('complete', d)
    expect(d.calls).toEqual(['claimUsername', 'save', 'completeOnboarding'])
    expect(d.calls).not.toContain('updateProfile')
  })

  it('skips claiming when the username is already set', async () => {
    const d = deps({ goal: 'member', categories: [], viewerUsername: 'maya_friend' })
    await finalizeOnboarding('complete', d)
    expect(d.calls).toEqual(['save', 'updateProfile', 'completeOnboarding'])
  })

  it('exposes FinalizeError codes for username, location, and categories', async () => {
    await expect(finalizeOnboarding('complete', deps({ goal: 'member', categories: [], usernameReady: false }))).rejects.toMatchObject({ code: 'username' })
    await expect(finalizeOnboarding('complete', deps({ goal: 'member', categories: [], location: null }))).rejects.toMatchObject({ code: 'location' })
    await expect(finalizeOnboarding('complete', deps({ categories: [] }))).rejects.toMatchObject({ code: 'categories' })
  })

  it('does not complete when acceptance persistence fails', async () => {
    const d = deps({ goal: 'member', categories: [], saveOnboardingLocationAndConsent: async () => { throw new Error('offline') } })
    await expect(finalizeOnboarding('complete', d)).rejects.toMatchObject({ code: 'persistence' })
    expect(d.calls).not.toContain('completeOnboarding')
  })
})
