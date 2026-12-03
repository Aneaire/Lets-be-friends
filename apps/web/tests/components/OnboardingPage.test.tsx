// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { currentTermsVersion } from '../../src/lib/onboarding'

const state = vi.hoisted(() => ({
  viewer: undefined as Record<string, unknown> | null | undefined,
  latest: null as unknown,
  application: null as unknown,
  availability: undefined as unknown,
  referral: null as unknown,
  updateProfile: vi.fn(async () => undefined),
  claimUsername: vi.fn(async () => 'maya'),
  saveLocation: vi.fn(async () => undefined),
  submitCompanionProfile: vi.fn(async () => undefined),
  completeOnboarding: vi.fn(async () => undefined),
  attributeReferral: vi.fn(async () => undefined),
  dismissReferralPrompt: vi.fn(async () => undefined),
  navigate: vi.fn(async () => undefined),
}))

vi.mock('../../convex/_generated/api', () => ({
  api: {
    users: {
      viewer: 'users.viewer',
      latestMemberVerification: 'users.latestMemberVerification',
      usernameAvailability: 'users.usernameAvailability',
      updateProfile: 'users.updateProfile',
      claimUsername: 'users.claimUsername',
      saveOnboardingLocationAndConsent: 'users.saveOnboardingLocationAndConsent',
      completeOnboarding: 'users.completeOnboarding',
    },
    companions: { myApplication: 'companions.myApplication', submitApplication: 'companions.submitApplication' },
    referrals: {
      myReferral: 'referrals.myReferral',
      attributeReferral: 'referrals.attributeReferral',
      dismissReferralPrompt: 'referrals.dismissReferralPrompt',
    },
  },
}))

vi.mock('convex/react', () => ({
  useQuery: (query: string) => {
    if (query === 'users.viewer') return state.viewer
    if (query === 'users.latestMemberVerification') return state.latest
    if (query === 'users.usernameAvailability') return state.availability
    if (query === 'companions.myApplication') return state.application
    if (query === 'referrals.myReferral') return state.referral
    return undefined
  },
  useMutation: (mutation: string) => {
    if (mutation === 'users.updateProfile') return state.updateProfile
    if (mutation === 'users.claimUsername') return state.claimUsername
    if (mutation === 'users.saveOnboardingLocationAndConsent') return state.saveLocation
    if (mutation === 'companions.submitApplication') return state.submitCompanionProfile
    if (mutation === 'users.completeOnboarding') return state.completeOnboarding
    if (mutation === 'referrals.attributeReferral') return state.attributeReferral
    if (mutation === 'referrals.dismissReferralPrompt') return state.dismissReferralPrompt
    return vi.fn(async () => undefined)
  },
}))

vi.mock('@clerk/react', () => ({
  SignInButton: ({ children }: { children: ReactNode }) => <>{children}</>,
  useAuth: () => ({ isSignedIn: true }),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: unknown) => options,
  useNavigate: () => state.navigate,
}))

vi.mock('../../src/features/identity/IdentityVerificationFlow', () => ({
  useIdentityVerification: () => ({ begin: vi.fn(async () => ({ mode: 'return' })), busy: false, message: '', error: '' }),
}))

vi.mock('../../src/design-system/organisms/ApproximateLocationMap', () => ({
  ApproximateLocationMap: ({ onChange, pinnable, cameraCenter }: {
    onChange?: (location: { latitude: number; longitude: number }) => void
    pinnable?: boolean
    cameraCenter?: { latitude: number; longitude: number } | null
  }) => (
    <div
      data-testid="approx-map"
      data-pinnable={pinnable ? 'true' : 'false'}
      data-camera={cameraCenter ? `${cameraCenter.latitude},${cameraCenter.longitude}` : 'none'}
    >
      {onChange && (
        <button
          type="button"
          onClick={() => onChange({ latitude: 15.1456789, longitude: 120.5851234 })}
        >
          Place preview pin
        </button>
      )}
    </div>
  ),
}))

import { OnboardingPage } from '../../src/routes/onboarding'

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  Reflect.deleteProperty(window.navigator, 'geolocation')
})

function acceptedViewer(overrides: Record<string, unknown> = {}) {
  return {
    _id: 'user-test',
    username: 'maya',
    displayName: 'Maya Santos',
    firstName: 'Maya',
    lastName: 'Santos',
    bio: 'I like unhurried errands.',
    onboardingCategories: [],
    onboardingGoal: 'member',
    approximateLatitude: 15.14,
    approximateLongitude: 120.58,
    approximateLocationConsentedAt: 1,
    termsAcceptedAt: 1,
    termsVersion: currentTermsVersion,
    privacyPolicyAcceptedAt: 1,
    privacyPolicyVersion: currentTermsVersion,
    identityConsentAcceptedAt: 1,
    identityConsentVersion: currentTermsVersion,
    verificationStatus: 'not_started',
    identityEligible: false,
    onboardingCompletedAt: undefined,
    ...overrides,
  }
}

function unacceptedViewer(overrides: Record<string, unknown> = {}) {
  return acceptedViewer({
    approximateLocationConsentedAt: undefined,
    termsAcceptedAt: undefined,
    termsVersion: undefined,
    privacyPolicyAcceptedAt: undefined,
    privacyPolicyVersion: undefined,
    identityConsentAcceptedAt: undefined,
    identityConsentVersion: undefined,
    ...overrides,
  })
}

beforeEach(() => {
  window.localStorage.clear()
  state.viewer = acceptedViewer()
  state.latest = null
  state.application = null
  state.availability = undefined
  state.referral = null
  state.updateProfile.mockClear()
  state.claimUsername.mockClear()
  state.saveLocation.mockClear()
  state.submitCompanionProfile.mockClear()
  state.completeOnboarding.mockClear()
  state.attributeReferral.mockClear()
  state.dismissReferralPrompt.mockClear()
  state.navigate.mockClear()
})

async function goToStep2() {
  render(<OnboardingPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
  await screen.findByText(/Have a friend's code\?/)
}

async function goToStep5Member() {
  render(<OnboardingPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
  fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Maya' } })
  fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Santos' } })
  fireEvent.change(screen.getByLabelText(/Tell me about yourself/), { target: { value: 'I can help you practice a new language.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
  await screen.findByText('Review and accept to finish.')
}

function checkBothBoxes() {
  fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the Terms and Conditions/ }))
  fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the Privacy Policy/ }))
}

describe('onboarding route', () => {
  it('labels the two goal paths as Rent a Friend / Service and Create an account and earn', async () => {
    render(<OnboardingPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    await screen.findByText('What would you like to do here?')

    expect(screen.getByText('Rent a Friend / Service')).toBeTruthy()
    expect(screen.getByText('Create an account and earn')).toBeTruthy()
    expect(screen.queryByText('Find a Companion')).toBeNull()
    expect(screen.queryByText('Become a Companion')).toBeNull()
  })

  it('offers the referral code card once on the goal step', async () => {
    state.referral = {
      code: null,
      programActive: true,
      referrals: [],
      rewards: [],
      totalEarnedCentavos: 0,
      totalReversedCentavos: 0,
      promptDismissedAt: null,
      referredBy: null,
    }
    await goToStep2()

    const addButton = screen.getByRole('button', { name: 'Add referral code' })
    expect(addButton.className).toContain('btn-neutral')
    fireEvent.change(screen.getByLabelText(/Referral code/), { target: { value: 'ab-cd12' } })
    expect(screen.getByRole('button', { name: 'Add referral code' }).className).toContain('btn-self')
    fireEvent.click(addButton)

    await waitFor(() => expect(state.attributeReferral).toHaveBeenCalledWith(expect.objectContaining({ code: 'ABCD12' })))
  })

  it('shows a saved invitation without asking for the code again', async () => {
    window.localStorage.setItem('lets-be-friends-referral-code', 'F9U29D5U')
    state.referral = { programActive: true, referredBy: null, promptDismissedAt: null }
    await goToStep2()

    expect(screen.getByText(/Invitation F9U29D5U will be added when you finish setup/)).toBeTruthy()
    expect(screen.queryByLabelText(/Referral code/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Remove this code' })).toBeTruthy()
  })

  it('keeps the saved invitation when saving it at the end fails', async () => {
    window.localStorage.setItem('lets-be-friends-referral-code', 'F9U29D5U')
    state.viewer = unacceptedViewer({ verificationStatus: 'approved', identityEligible: true })
    state.referral = { programActive: true, referredBy: null, promptDismissedAt: null }
    state.attributeReferral.mockRejectedValueOnce(new Error('Please try again'))
    await goToStep5Member()
    checkBothBoxes()
    const finishButton = screen.getByRole('button', { name: 'Finish setup' }) as HTMLButtonElement
    await waitFor(() => expect(finishButton.disabled).toBe(false))
    fireEvent.click(finishButton)

    await waitFor(() => expect(state.attributeReferral).toHaveBeenCalledWith(expect.objectContaining({ code: 'F9U29D5U' })))
    expect(window.localStorage.getItem('lets-be-friends-referral-code')).toBe('F9U29D5U')
  })

  it('hides the referral prompt for this visit without dismissing it on the account', async () => {
    state.referral = {
      code: null,
      programActive: true,
      referrals: [],
      rewards: [],
      totalEarnedCentavos: 0,
      totalReversedCentavos: 0,
      promptDismissedAt: null,
      referredBy: null,
    }
    await goToStep2()

    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))

    await waitFor(() => expect(screen.queryByText(/Have a friend's code\?/)).toBeNull())
    expect(state.dismissReferralPrompt).not.toHaveBeenCalled()
  })

  it('never shows the referral prompt to an account that already finished the guide', async () => {
    state.viewer = acceptedViewer({ onboardingCompletedAt: 1 })
    state.referral = {
      code: null,
      programActive: true,
      referrals: [],
      rewards: [],
      totalEarnedCentavos: 0,
      totalReversedCentavos: 0,
      promptDismissedAt: null,
      referredBy: null,
    }
    render(<OnboardingPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    await screen.findByText('What would you like to do here?')
    expect(screen.queryByText(/Have a friend's code\?/)).toBeNull()
  })

  it('removes a saved invitation from the step', async () => {
    window.localStorage.setItem('lets-be-friends-referral-code', 'F9U29D5U')
    state.referral = { programActive: true, referredBy: null, promptDismissedAt: null }
    await goToStep2()

    fireEvent.click(screen.getByRole('button', { name: 'Remove this code' }))

    expect(window.localStorage.getItem('lets-be-friends-referral-code')).toBeNull()
    expect(screen.queryByText(/Have a friend's code\?/)).toBeNull()
  })

  it('keeps Back and Continue on one row with no skip control', async () => {
    state.viewer = unacceptedViewer()
    render(<OnboardingPage />)

    const stepOne = screen.getByRole('button', { name: 'Continue' })
    await waitFor(() => expect((stepOne as HTMLButtonElement).disabled).toBe(false))
    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
    fireEvent.click(stepOne)
    await screen.findByText('What would you like to do here?')

    const row = document.querySelector('.onboarding-actions-row')
    const back = screen.getByRole('button', { name: 'Back to the previous step' })
    const primary = screen.getByRole('button', { name: 'Continue' })
    expect(row).toBeTruthy()
    expect(back.textContent).toBe('')
    expect(back.querySelector('svg.lucide-chevron-left')).toBeTruthy()
    expect(back.querySelector('svg.lucide-arrow-left')).toBeNull()
    expect(row!.contains(back)).toBe(true)
    expect(row!.contains(primary)).toBe(true)
    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
  })

  it('shows no back or skip control on the first step', () => {
    render(<OnboardingPage />)
    expect(screen.queryByRole('button', { name: 'Back to the previous step' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
  })

  it('keeps Step 1 free of policy checkboxes and defers location persistence until Step 5', async () => {
    state.viewer = acceptedViewer({ username: undefined, approximateLatitude: undefined, approximateLongitude: undefined })
    render(<OnboardingPage />)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByText(/Nothing is saved until Step 5/i)).toBeTruthy()
    const getCurrentPosition = vi.fn((success: (position: { coords: { latitude: number; longitude: number } }) => void) => {
      success({ coords: { latitude: 15.1456789, longitude: 120.5851234 } })
    })
    Object.defineProperty(window.navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } })
    fireEvent.click(screen.getByRole('button', { name: 'Use device location' }))
    expect(await screen.findByText(/Only the two-decimal rounded result will be saved in Step 5/i)).toBeTruthy()
    expect(state.saveLocation).not.toHaveBeenCalled()
    expect(state.claimUsername).not.toHaveBeenCalled()
  })

  it('applies the rounded device location immediately without a confirmation step', async () => {
    const getCurrentPosition = vi.fn((success: (position: { coords: { latitude: number; longitude: number } }) => void) => {
      success({ coords: { latitude: 15.1456789, longitude: 120.5851234 } })
    })
    Object.defineProperty(window.navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    })

    render(<OnboardingPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Use device location' }))

    expect(getCurrentPosition).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Device location applied to this preview. Only the two-decimal rounded result will be saved in Step 5.')).toBeTruthy()
    expect(screen.getByTestId('approx-map').getAttribute('data-camera')).toBe('15.15,120.59')
    expect(screen.queryByRole('button', { name: 'Apply rounded location' })).toBeNull()
  })

  it('lets the member place a pin on the map instead of sharing device location', async () => {
    state.viewer = unacceptedViewer({ approximateLatitude: undefined, approximateLongitude: undefined })
    render(<OnboardingPage />)

    await screen.findByText(/Let’s start with what brings you here/i)
    expect(screen.getByTestId('approx-map').getAttribute('data-pinnable')).toBe('true')
    expect(screen.getByTestId('approx-map').getAttribute('data-camera')).toBe('none')
    const continueButton = screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement
    expect(continueButton.disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Place preview pin' }))
    expect(await screen.findByText(/Pin placed/)).toBeTruthy()
    // Placing a pin moves the marker but leaves the camera where the member
    // was looking, so the view never jumps closer to the pin.
    expect(screen.getByTestId('approx-map').getAttribute('data-camera')).toBe('none')
    await waitFor(() => expect(continueButton.disabled).toBe(false))

    fireEvent.click(continueButton)
    await screen.findByText('What would you like to do here?')
  })

  it('keeps the current map view when a pin is placed after a device location', async () => {
    state.viewer = unacceptedViewer({ approximateLatitude: undefined, approximateLongitude: undefined })
    const getCurrentPosition = vi.fn((success: (position: { coords: { latitude: number; longitude: number } }) => void) => {
      success({ coords: { latitude: 15.1456789, longitude: 120.5851234 } })
    })
    Object.defineProperty(window.navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    })

    render(<OnboardingPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Use device location' }))
    await screen.findByText('Device location applied to this preview. Only the two-decimal rounded result will be saved in Step 5.')
    expect(screen.getByTestId('approx-map').getAttribute('data-camera')).toBe('15.15,120.59')

    fireEvent.click(screen.getByRole('button', { name: 'Place preview pin' }))
    await screen.findByText(/Pin placed/)
    expect(screen.getByTestId('approx-map').getAttribute('data-camera')).toBe('15.15,120.59')
  })

  it('uses design-system fields with controlled values on the profile step', async () => {
    state.viewer = unacceptedViewer()
    render(<OnboardingPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))

    const firstName = screen.getByLabelText('First name') as HTMLInputElement
    const lastName = screen.getByLabelText('Last name') as HTMLInputElement
    const bio = screen.getByLabelText(/Tell me about yourself/) as HTMLTextAreaElement
    expect(firstName.value).toBe('Maya')
    expect(lastName.value).toBe('Santos')

    fireEvent.change(firstName, { target: { value: 'Maya Rose' } })
    fireEvent.change(bio, { target: { value: 'I like unhurried errands.' } })
    expect(firstName.value).toBe('Maya Rose')
    expect(bio.value).toBe('I like unhurried errands.')
  })

  it('saves the optional things-you-should-know note from the profile step', async () => {
    state.viewer = unacceptedViewer()
    render(<OnboardingPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.change(screen.getByLabelText(/Things you should know about me/), { target: { value: '  I use a wheelchair.  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))

    await waitFor(() => expect(state.updateProfile).toHaveBeenCalledWith(expect.objectContaining({
      thingsToKnow: 'I use a wheelchair.',
    })))
  })

  it('shows the public bio field on the profile step for the Companion path too', async () => {    state.viewer = unacceptedViewer()
    render(<OnboardingPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    await screen.findByText('What would you like to do here?')
    fireEvent.click(screen.getByRole('radio', { name: /Create an account and earn/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

    await screen.findByText('Confirm your public profile.')
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Maya' } })
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Santos' } })
    fireEvent.change(screen.getByLabelText(/Tell me about yourself/), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))

    expect((await screen.findByRole('alert')).textContent).toContain('Add a short bio')
    expect(state.updateProfile).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText(/Tell me about yourself/), { target: { value: 'I can help with weekend errands.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    await waitFor(() => expect(state.updateProfile).toHaveBeenCalledWith(expect.objectContaining({
      bio: 'I can help with weekend errands.',
    })))
  })

  it('announces a validation error with an inline notice and stays on the profile step', async () => {
    state.viewer = unacceptedViewer()
    render(<OnboardingPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))

    fireEvent.change(screen.getByLabelText('First name'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))

    expect((await screen.findByRole('alert')).textContent).toContain('Enter your first and last name.')
    expect(state.updateProfile).not.toHaveBeenCalled()
    expect(screen.getByLabelText('First name')).toBeTruthy()
  })

  it('saves the profile and advances to the journey step', async () => {
    state.viewer = unacceptedViewer()
    render(<OnboardingPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.change(screen.getByLabelText(/Tell me about yourself/), { target: { value: 'I can help you practice a new language.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))

    await waitFor(() => expect(state.updateProfile).toHaveBeenCalledOnce())
    expect(await screen.findByText('What happens before you meet.')).toBeTruthy()
  })

  it('shows two independent unchecked boxes with document links on Step 5 for new accounts', async () => {
    state.viewer = unacceptedViewer()
    await goToStep5Member()
    const termsBox = screen.getByRole('checkbox', { name: /I agree to the Terms and Conditions/ }) as HTMLInputElement
    const privacyBox = screen.getByRole('checkbox', { name: /I agree to the Privacy Policy/ }) as HTMLInputElement
    expect(termsBox.checked).toBe(false)
    expect(privacyBox.checked).toBe(false)

    const termsLink = screen.getByRole('link', { name: 'Terms and Conditions' })
    const privacyLink = screen.getByRole('link', { name: 'Privacy Policy' })
    expect(termsLink.getAttribute('href')).toBe('/terms-and-conditions')
    expect(termsLink.getAttribute('target')).toBe('_blank')
    expect(termsLink.getAttribute('rel')).toContain('noopener')
    expect(privacyLink.getAttribute('href')).toBe('/privacy-policy')
    expect(privacyLink.getAttribute('target')).toBe('_blank')

    fireEvent.click(termsLink)
    expect(termsBox.checked).toBe(false)
    expect(screen.queryByText(/rounded approximate location is stored/i)).toBeNull()
    expect(screen.queryByText(/for as long as your account exists/i)).toBeNull()
    expect(screen.queryAllByRole('checkbox')).toHaveLength(2)
  })

  it('requires both boxes in either order and re-disables when either is unchecked', async () => {
    state.viewer = unacceptedViewer()
    await goToStep5Member()
    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
    const finishButton = screen.getByRole('button', { name: 'Verify identity' }) as HTMLButtonElement
    expect(finishButton.disabled).toBe(true)

    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the Terms and Conditions/ }))
    expect(finishButton.disabled).toBe(true)
    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
    expect(state.saveLocation).not.toHaveBeenCalled()
    expect(state.completeOnboarding).not.toHaveBeenCalled()
    expect(state.navigate).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the Privacy Policy/ }))
    await waitFor(() => expect(finishButton.disabled).toBe(false))
    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()

    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the Terms and Conditions/ }))
    await waitFor(() => expect(finishButton.disabled).toBe(true))
    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
    expect(state.saveLocation).not.toHaveBeenCalled()
    expect(state.completeOnboarding).not.toHaveBeenCalled()
    expect(state.navigate).not.toHaveBeenCalled()
  })

  it('shows no checkbox and a remembered notice for already accepted accounts', async () => {
    await goToStep5Member()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByText(/already accepted the current Terms/i)).toBeTruthy()
    const finishButton = screen.getByRole('button', { name: 'Verify identity' }) as HTMLButtonElement
    expect(finishButton.disabled).toBe(false)
    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
  })

  it('lands completed legacy accounts directly on the final review', async () => {
    state.viewer = acceptedViewer({
      onboardingCompletedAt: 1,
      termsVersion: '2026-08-13',
      privacyPolicyVersion: undefined,
      identityConsentVersion: undefined,
      privacyPolicyAcceptedAt: undefined,
      identityConsentAcceptedAt: undefined,
    })
    render(<OnboardingPage />)
    await screen.findByText('Review and accept to finish.')
    expect(screen.queryByText('Choose your unique username.')).toBeNull()
    expect((screen.getByRole('checkbox', { name: /I agree to the Terms and Conditions/ }) as HTMLInputElement).checked).toBe(false)
  })

  it('guards Step 5 finishing actions until both boxes are checked and saves before completing', async () => {
    state.viewer = unacceptedViewer()
    render(<OnboardingPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Maya' } })
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Santos' } })
    fireEvent.change(screen.getByLabelText(/Tell me about yourself/), { target: { value: 'I can help you practice a new language.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    await screen.findByText('Review and accept to finish.')

    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
    const finishButton = screen.getByRole('button', { name: 'Verify identity' }) as HTMLButtonElement
    expect(finishButton.disabled).toBe(true)

    checkBothBoxes()
    await waitFor(() => expect(finishButton.disabled).toBe(false))
    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
    fireEvent.click(finishButton)
    await waitFor(() => expect(state.saveLocation).toHaveBeenCalledWith(expect.objectContaining({
      locationConsent: true,
      termsAccepted: true,
      termsVersion: currentTermsVersion,
      privacyAccepted: true,
      identityAccepted: true,
    })))
    await waitFor(() => expect(state.completeOnboarding).toHaveBeenCalledWith({ goal: 'member' }))
    const saveOrder = state.saveLocation.mock.invocationCallOrder[0]
    const completeOrder = state.completeOnboarding.mock.invocationCallOrder[0]
    expect(saveOrder).toBeLessThan(completeOrder)
  })

  it('never shows a skip control for unchecked, single, both, or remembered acceptance', async () => {
    state.viewer = unacceptedViewer()
    await goToStep5Member()
    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the Terms and Conditions/ }))
    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the Privacy Policy/ }))
    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
    cleanup()
    state.viewer = acceptedViewer()
    state.saveLocation.mockClear()
    state.completeOnboarding.mockClear()
    state.navigate.mockClear()
    await goToStep5Member()
    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
  })

  it('labels the final approved member action Finish setup and navigates to /app after saving', async () => {
    state.viewer = unacceptedViewer({ verificationStatus: 'approved', identityEligible: true })
    await goToStep5Member()
    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
    const finishButton = screen.getByRole('button', { name: 'Finish setup' }) as HTMLButtonElement
    expect(screen.queryByRole('button', { name: 'Open bookings' })).toBeNull()
    expect(finishButton.disabled).toBe(true)
    checkBothBoxes()
    await waitFor(() => expect(finishButton.disabled).toBe(false))
    fireEvent.click(finishButton)
    await waitFor(() => expect(state.saveLocation).toHaveBeenCalled())
    await waitFor(() => expect(state.completeOnboarding).toHaveBeenCalledWith({ goal: 'member' }))
    const saveOrder = state.saveLocation.mock.invocationCallOrder[0]
    const completeOrder = state.completeOnboarding.mock.invocationCallOrder[0]
    expect(saveOrder).toBeLessThan(completeOrder)
    await waitFor(() => expect(state.navigate).toHaveBeenCalledWith({ to: '/app' }))
  })

  it('saves a saved invitation when the member finishes setup', async () => {
    window.localStorage.setItem('lets-be-friends-referral-code', 'F9U29D5U')
    state.viewer = unacceptedViewer({ verificationStatus: 'approved', identityEligible: true })
    state.referral = { programActive: true, referredBy: null, promptDismissedAt: null }
    await goToStep5Member()
    checkBothBoxes()
    const finishButton = screen.getByRole('button', { name: 'Finish setup' }) as HTMLButtonElement
    await waitFor(() => expect(finishButton.disabled).toBe(false))
    fireEvent.click(finishButton)

    await waitFor(() => expect(state.attributeReferral).toHaveBeenCalledWith(expect.objectContaining({ code: 'F9U29D5U' })))
    await waitFor(() => expect(window.localStorage.getItem('lets-be-friends-referral-code')).toBeNull())
    await waitFor(() => expect(state.completeOnboarding).toHaveBeenCalledWith({ goal: 'member' }))
  })

  it('blocks completion when the acceptance save fails and supports retry', async () => {
    state.viewer = unacceptedViewer()
    state.saveLocation.mockRejectedValueOnce(new Error('Network error'))
    render(<OnboardingPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Maya' } })
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Santos' } })
    fireEvent.change(screen.getByLabelText(/Tell me about yourself/), { target: { value: 'I can help you practice a new language.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    await screen.findByText('Review and accept to finish.')

    checkBothBoxes()
    const finishButton = await screen.findByRole('button', { name: 'Verify identity' })
    fireEvent.click(finishButton)
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(state.completeOnboarding).not.toHaveBeenCalled()
    expect(state.navigate).not.toHaveBeenCalled()

    state.saveLocation.mockReset()
    state.saveLocation.mockImplementation(async () => undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Verify identity' }))
    await waitFor(() => expect(state.completeOnboarding).toHaveBeenCalledWith({ goal: 'member' }))
  })

  it('does not precheck new acceptance from legacy Terms', async () => {
    state.viewer = acceptedViewer({
      termsVersion: '2026-08-13',
      privacyPolicyVersion: undefined,
      identityConsentVersion: undefined,
      privacyPolicyAcceptedAt: undefined,
      identityConsentAcceptedAt: undefined,
    })
    render(<OnboardingPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Maya' } })
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Santos' } })
    fireEvent.change(screen.getByLabelText(/Tell me about yourself/), { target: { value: 'I can help you practice a new language.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    await screen.findByText('Review and accept to finish.')
    expect((screen.getByRole('checkbox', { name: /I agree to the Terms and Conditions/ }) as HTMLInputElement).checked).toBe(false)
    expect((screen.getByRole('checkbox', { name: /I agree to the Privacy Policy/ }) as HTMLInputElement).checked).toBe(false)
  })

  it('shows the two next-step cards on Step 5 and opens Companion setup without collecting the profile', async () => {
    state.viewer = unacceptedViewer({
      onboardingGoal: 'companion',
      onboardingCategories: ['Good company'],
    })
    render(<OnboardingPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))

    expect(screen.getByText('Verify your identity')).toBeTruthy()
    expect(screen.getByText('Set up your Companion profile')).toBeTruthy()
    expect(screen.queryByLabelText(/Tell me about yourself/)).toBeNull()
    expect(screen.queryByLabelText(/What work or skills could you share/)).toBeNull()

    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
    const setupButton = screen.getByRole('button', { name: 'Set up Companion profile' }) as HTMLButtonElement
    const finishButton = screen.getByRole('button', { name: 'Accept and verify identity' }) as HTMLButtonElement
    expect(setupButton.disabled).toBe(true)
    expect(finishButton.disabled).toBe(true)

    checkBothBoxes()
    await waitFor(() => expect(setupButton.disabled).toBe(false))
    await waitFor(() => expect(finishButton.disabled).toBe(false))
    fireEvent.click(setupButton)

    await waitFor(() => expect(state.saveLocation).toHaveBeenCalled())
    await waitFor(() => expect(state.completeOnboarding).toHaveBeenCalledWith({ goal: 'companion' }))
    await waitFor(() => expect(state.navigate).toHaveBeenCalledWith({ to: '/become-companion' }))
    expect(state.submitCompanionProfile).not.toHaveBeenCalled()
  })

  it('labels the approved Companion final action as Accept and continue', async () => {
    state.viewer = unacceptedViewer({
      onboardingGoal: 'companion',
      onboardingCategories: ['Good company'],
      verificationStatus: 'approved',
      identityEligible: true,
    })
    render(<OnboardingPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))

    expect(screen.queryByRole('button', { name: /Skip for now|Finish and set up later/ })).toBeNull()
    const finishButton = screen.getByRole('button', { name: 'Accept and continue' }) as HTMLButtonElement
    expect(finishButton.disabled).toBe(true)
    checkBothBoxes()
    await waitFor(() => expect(finishButton.disabled).toBe(false))
    fireEvent.click(finishButton)

    await waitFor(() => expect(state.saveLocation).toHaveBeenCalled())
    await waitFor(() => expect(state.completeOnboarding).toHaveBeenCalledWith({ goal: 'companion' }))
    expect(state.navigate).toHaveBeenCalled()
    expect(state.submitCompanionProfile).not.toHaveBeenCalled()
  })

  it('offers the optional earner card at the bottom of the member Step 5', async () => {
    state.viewer = unacceptedViewer()
    render(<OnboardingPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))

    expect(screen.getByText('Want to earn too?')).toBeTruthy()
    const setupButton = screen.getByRole('button', { name: 'Set up Companion profile' }) as HTMLButtonElement
    expect(setupButton.disabled).toBe(true)
    checkBothBoxes()
    await waitFor(() => expect(setupButton.disabled).toBe(false))
    fireEvent.click(setupButton)

    await waitFor(() => expect(state.completeOnboarding).toHaveBeenCalledWith({ goal: 'member' }))
    await waitFor(() => expect(state.navigate).toHaveBeenCalledWith({ to: '/become-companion' }))
  })

  it('lets a returning Companion reaccept with Accept and continue without touching the profile', async () => {
    state.viewer = unacceptedViewer({
      onboardingGoal: 'companion',
      onboardingCompletedAt: 1,
      onboardingCategories: ['Good company'],
    })
    render(<OnboardingPage />)
    await screen.findByText('Review and accept to finish.')
    expect(screen.queryByLabelText(/Tell me about yourself/)).toBeNull()

    const acceptButton = screen.getByRole('button', { name: 'Accept and continue' }) as HTMLButtonElement
    expect(acceptButton.disabled).toBe(true)
    checkBothBoxes()
    await waitFor(() => expect(acceptButton.disabled).toBe(false))
    fireEvent.click(acceptButton)

    await waitFor(() => expect(state.saveLocation).toHaveBeenCalled())
    await waitFor(() => expect(state.completeOnboarding).toHaveBeenCalledWith({ goal: 'companion' }))
    expect(state.submitCompanionProfile).not.toHaveBeenCalled()
  })

  it('resets all per-account state on account switch without leaking the prior draft', async () => {
    state.viewer = unacceptedViewer({ _id: 'user-anna', username: 'anna' })
    const view = render(<OnboardingPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Anna Changed' } })
    fireEvent.change(screen.getByLabelText(/Tell me about yourself/), { target: { value: 'Anna bio.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    await screen.findByText('Review and accept to finish.')
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the Terms and Conditions/ }))
    expect((screen.getByRole('checkbox', { name: /I agree to the Terms and Conditions/ }) as HTMLInputElement).checked).toBe(true)

    state.viewer = unacceptedViewer({ _id: 'user-bob', username: 'bob' })
    view.rerender(<OnboardingPage />)
    await screen.findByText('Choose your unique username.')
    expect(screen.getByText('@bob')).toBeTruthy()
    expect(screen.queryByText('Anna Changed')).toBeNull()

    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    expect((screen.getByLabelText('First name') as HTMLInputElement).value).toBe('Maya')
    fireEvent.change(screen.getByLabelText(/Tell me about yourself/), { target: { value: 'Bob bio.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    await screen.findByText('Review and accept to finish.')
    expect((screen.getByRole('checkbox', { name: /I agree to the Terms and Conditions/ }) as HTMLInputElement).checked).toBe(false)
    expect((screen.getByRole('checkbox', { name: /I agree to the Privacy Policy/ }) as HTMLInputElement).checked).toBe(false)
  })

  it('preserves edits and unchecked boxes on same-account refetch', async () => {
    state.viewer = unacceptedViewer({ _id: 'user-anna', username: 'anna' })
    const view = render(<OnboardingPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Anna Changed' } })
    fireEvent.change(screen.getByLabelText(/Tell me about yourself/), { target: { value: 'Anna bio.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    await screen.findByText('Review and accept to finish.')
    fireEvent.click(screen.getByRole('checkbox', { name: /I agree to the Privacy Policy/ }))

    state.viewer = unacceptedViewer({ _id: 'user-anna', username: 'anna' })
    view.rerender(<OnboardingPage />)
    await screen.findByText('Review and accept to finish.')
    expect((screen.getByRole('checkbox', { name: /I agree to the Terms and Conditions/ }) as HTMLInputElement).checked).toBe(false)
    expect((screen.getByRole('checkbox', { name: /I agree to the Privacy Policy/ }) as HTMLInputElement).checked).toBe(true)
  })
})
