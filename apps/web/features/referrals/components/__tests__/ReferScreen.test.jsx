import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, fireEvent, waitFor } from '@testing-library/react'
import { renderWithIntl } from '@/test/intl'

vi.mock('../../hooks/useReferrals', () => ({ useReferrals: vi.fn(), useClaimReferrer: vi.fn() }))

import { useReferrals, useClaimReferrer } from '../../hooks/useReferrals'
import { ReferScreen } from '../ReferScreen'
import { AutoClaimReferral } from '../AutoClaimReferral'
import { saveInvite, readInvite, captureInviteFromUrl } from '../../lib/invite'

const CODE = '11111111-1111-4111-8111-111111111111'
const overview = (over = {}) => ({
  enabled: true,
  code: CODE,
  referrals: [
    { id: 'a', name: 'SUNIL', joinedAt: '2026-10-18T00:00:00Z', paid: true, rewarded: false },
    { id: 'b', name: null, joinedAt: '2026-10-19T00:00:00Z', paid: false, rewarded: false },
  ],
  perReward: 2, monthsEarned: 0, towardNext: 1, referredBy: null, canClaim: false, ...over,
})
const claimStub = (over = {}) => ({ mutate: vi.fn(), isPending: false, isSuccess: false, isError: false, ...over })

beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); useClaimReferrer.mockReturnValue(claimStub()) })
afterEach(() => { delete navigator.share })

describe('ReferScreen', () => {
  it('shows progress + statuses and shares my invite link through the OS share sheet', async () => {
    navigator.share = vi.fn().mockResolvedValue()
    useReferrals.mockReturnValue({ data: overview(), isLoading: false, isError: false })
    renderWithIntl(<ReferScreen />)
    expect(screen.getByText('1 of 2 toward your next free month')).toBeInTheDocument()
    expect(screen.getByText('Paid')).toBeInTheDocument()
    expect(screen.getByText('Not paid yet')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Share invite link'))
    await waitFor(() => expect(navigator.share).toHaveBeenCalledTimes(1))
    const { text } = navigator.share.mock.calls[0][0]
    expect(text).toContain(`https://easecab.com/r/${CODE}`)
    expect(text).toMatch(/^Veer, EaseCab app use karo/)
  })

  it('falls back to wa.me without Web Share', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    useReferrals.mockReturnValue({ data: overview({ monthsEarned: 2 }), isLoading: false, isError: false })
    renderWithIntl(<ReferScreen />)
    expect(screen.getByText('2 free months earned')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Share invite link'))
    expect(open.mock.calls[0][0]).toMatch(/^https:\/\/wa\.me\/\?text=/)
    open.mockRestore()
  })

  it('shows reward history, valid-till, and celebrates a new free month once', () => {
    localStorage.setItem('ec.refer.seenMonths', '1')
    useReferrals.mockReturnValue({ data: overview({
      monthsEarned: 2, validUntil: '2027-01-10T00:00:00Z',
      history: [{ at: '2026-11-01T00:00:00Z', days: 30, names: ['SUNIL', null] }],
    }), isLoading: false, isError: false })
    const { unmount } = renderWithIntl(<ReferScreen />)
    expect(screen.getByText(/^Plan valid till/)).toBeInTheDocument()
    expect(screen.getByText('+30 days added')).toBeInTheDocument()
    expect(screen.getByText('From SUNIL, Driver')).toBeInTheDocument()
    expect(screen.getByText('+30 days free!')).toBeInTheDocument()
    expect(localStorage.getItem('ec.refer.seenMonths')).toBe('2')
    unmount()
    renderWithIntl(<ReferScreen />)
    expect(screen.queryByText('+30 days free!')).toBeNull()
  })

  it('copies the plain invite link', async () => {
    const writeText = vi.fn().mockResolvedValue()
    Object.assign(navigator, { clipboard: { writeText } })
    useReferrals.mockReturnValue({ data: overview(), isLoading: false, isError: false })
    renderWithIntl(<ReferScreen />)
    expect(screen.getByText('1 more paid friend for your next free month')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Copy invite link'))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`https://easecab.com/r/${CODE}`))
    expect(await screen.findByText('Invite link copied')).toBeInTheDocument()
  })

  it('each friend links to their profile, shows their DP, and the bar legend explains the 3 parts', () => {
    useReferrals.mockReturnValue({ data: overview({ referrals: [
      { id: 'a', name: 'SUNIL', profilePicUrl: 'https://cdn.test/a.jpg', joinedAt: '2026-10-18T00:00:00Z', paid: true, rewarded: false },
    ] }), isLoading: false, isError: false })
    const { container } = renderWithIntl(<ReferScreen />)
    expect(screen.getByText('SUNIL').closest('a')).toHaveAttribute('href', '/u/a')
    expect(container.querySelector('img[src="https://cdn.test/a.jpg"]')).not.toBeNull()
    expect(screen.getByText('1. Joined')).toBeInTheDocument()
    expect(screen.getByText('3. Counted')).toBeInTheDocument()
  })

  it('renders nothing outside the rollout', () => {
    useReferrals.mockReturnValue({ data: { enabled: false }, isLoading: false, isError: false })
    const { container } = renderWithIntl(<ReferScreen />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('AutoClaimReferral', () => {
  it('claims a stored invite once and clears it', () => {
    saveInvite(CODE)
    const mutate = vi.fn((_b, { onSuccess }) => onSuccess({ referrer: { name: 'ROHIT' } }))
    useClaimReferrer.mockReturnValue(claimStub({ mutate }))
    useReferrals.mockReturnValue({ data: overview({ canClaim: true }) })
    renderWithIntl(<AutoClaimReferral />)
    expect(screen.getByText('You joined through ROHIT')).toBeInTheDocument()
    expect(useReferrals).toHaveBeenCalledWith({ enabled: true })
    expect(mutate).toHaveBeenCalledWith({ code: CODE }, expect.any(Object))
    expect(readInvite()).toBeNull()
  })

  it('keeps the invite after a network/5xx failure (retry next open), drops it on a final 409', () => {
    saveInvite(CODE)
    let fail = { status: 0 }
    const mutate = vi.fn((_b, { onError }) => onError(fail))
    useClaimReferrer.mockReturnValue(claimStub({ mutate }))
    useReferrals.mockReturnValue({ data: overview({ canClaim: true }) })
    const { unmount } = renderWithIntl(<AutoClaimReferral />)
    expect(readInvite()).toBe(CODE)
    unmount()
    fail = { status: 409 }
    renderWithIntl(<AutoClaimReferral />)
    expect(readInvite()).toBeNull()
  })

  it('captures ?ref=<code> from the Android app launch URL; ignores junk', () => {
    window.history.replaceState(null, '', '/feed?bubble=1&ref=not-a-code')
    captureInviteFromUrl()
    expect(readInvite()).toBeNull()
    window.history.replaceState(null, '', `/feed?bubble=1&ref=${CODE}`)
    captureInviteFromUrl()
    expect(readInvite()).toBe(CODE)
    window.history.replaceState(null, '', '/')
  })

  it('drops the invite when the claim window is over; does nothing without one', () => {
    saveInvite(CODE)
    useReferrals.mockReturnValue({ data: overview({ canClaim: false }) })
    const { unmount } = renderWithIntl(<AutoClaimReferral />)
    expect(readInvite()).toBeNull()
    unmount()
    const mutate = vi.fn()
    useClaimReferrer.mockReturnValue(claimStub({ mutate }))
    useReferrals.mockReturnValue({ data: undefined })
    renderWithIntl(<AutoClaimReferral />)
    expect(useReferrals).toHaveBeenLastCalledWith({ enabled: false })
    expect(mutate).not.toHaveBeenCalled()
  })

  it('ignores a malformed code', () => {
    saveInvite('../../evil')
    expect(readInvite()).toBeNull()
  })
})
