import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderWithIntl } from '@/test/intl'

vi.mock('../../services/ridesApi', () => ({
  contactRide: vi.fn(), contactVerifiedRide: vi.fn(),
  logContactRide: vi.fn(), logContactVerifiedRide: vi.fn(),
}))
import { contactRide, contactVerifiedRide, logContactRide } from '../../services/ridesApi'
import { ContactSheet } from '../ContactSheet'
import { MEMBERSHIP_STATE } from '@/features/subscription/lib/membership'

function renderSheet(ui) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return renderWithIntl(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

beforeEach(() => vi.clearAllMocks())

const ride = { id: 'r1', kind: 'bot' }

describe('ContactSheet', () => {
  it('expired member sees the renew gate (no reveal call)', async () => {
    const onUpgrade = vi.fn()
    const user = userEvent.setup()
    renderSheet(<ContactSheet ride={ride} membershipState={MEMBERSHIP_STATE.EXPIRED} onClose={vi.fn()} onUpgrade={onUpgrade} />)
    expect(screen.getByText(/renew to contact/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^renew now$/i }))
    expect(onUpgrade).toHaveBeenCalled()
    expect(contactRide).not.toHaveBeenCalled()
  })

  it('never-subscribed user sees the subscribe gate (no reveal call)', () => {
    renderSheet(<ContactSheet ride={ride} membershipState={MEMBERSHIP_STATE.NONE} onClose={vi.fn()} onUpgrade={vi.fn()} />)
    expect(screen.getByText(/get this duty's number/i)).toBeInTheDocument()
    expect(screen.queryByText(/₹49|24 hours pass/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /₹149\/month membership/i })).toBeInTheDocument()
    expect(screen.queryByText(/trial/i)).not.toBeInTheDocument()
    expect(contactRide).not.toHaveBeenCalled()
  })

  it('active member auto-reveals the phone with Call + WhatsApp deep links (no second tap)', async () => {
    contactRide.mockResolvedValue({ phoneNumber: '+919876543210' })
    renderSheet(<ContactSheet ride={ride} membershipState={MEMBERSHIP_STATE.ACTIVE} onClose={vi.fn()} onUpgrade={vi.fn()} />)
    await waitFor(() => expect(screen.getByText('+919876543210')).toBeInTheDocument())
    expect(contactRide).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('link', { name: /call/i })).toHaveAttribute('href', 'tel:+919876543210')
    expect(screen.getByRole('link', { name: /whatsapp/i })).toHaveAttribute('href', 'https://wa.me/919876543210')
    // Fraud warning is present on every reveal, before Call/WhatsApp are used.
    expect(screen.getByRole('alert')).toHaveTextContent(/advance/i)
  })

  it('a tap before the number arrives waits for it, then opens the call once', async () => {
    let arrive
    contactRide.mockReturnValue(new Promise((r) => { arrive = r }))
    logContactRide.mockResolvedValue({})
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const user = userEvent.setup()
    renderSheet(<ContactSheet ride={ride} membershipState={MEMBERSHIP_STATE.ACTIVE} onClose={vi.fn()} onUpgrade={vi.fn()} />)
    await user.click(screen.getByRole('link', { name: /call/i }))
    expect(open).not.toHaveBeenCalled()
    arrive({ phoneNumber: '+919876543210' })
    await waitFor(() => expect(open).toHaveBeenCalledWith('tel:+919876543210', '_self'))
    expect(open).toHaveBeenCalledTimes(1)
    expect(logContactRide).toHaveBeenCalledTimes(1)
    open.mockRestore()
  })

  it('driver-posted ride: an ineligible picker sees the profile gate (VERIFICATION_REQUIRED)', async () => {
    contactVerifiedRide.mockRejectedValue({ code: 'VERIFICATION_REQUIRED' })
    const onVerify = vi.fn()
    const user = userEvent.setup()
    renderSheet(<ContactSheet ride={{ id: 'v1', kind: 'verified' }} membershipState={MEMBERSHIP_STATE.ACTIVE} onClose={vi.fn()} onUpgrade={vi.fn()} onVerify={onVerify} />)
    await waitFor(() => expect(screen.getByText(/complete your profile to contact/i)).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: /^complete profile$/i }))
    expect(onVerify).toHaveBeenCalled()
  })

  it('records history only on the Call/WhatsApp tap — opening to peek does not', async () => {
    contactRide.mockResolvedValue({ phoneNumber: '+919876543210' })
    logContactRide.mockResolvedValue({ contactedAt: 't' })
    const user = userEvent.setup()
    renderSheet(<ContactSheet ride={ride} membershipState={MEMBERSHIP_STATE.ACTIVE} onClose={vi.fn()} onUpgrade={vi.fn()} />)
    await waitFor(() => expect(screen.getByText('+919876543210')).toBeInTheDocument())
    expect(logContactRide).not.toHaveBeenCalled() // peek alone logs nothing
    await user.click(screen.getByRole('link', { name: /whatsapp/i }))
    expect(logContactRide).toHaveBeenCalledWith('r1')
  })

  it('falls back to the gate when the server rejects with SUBSCRIPTION_EXPIRED', async () => {
    contactRide.mockRejectedValue({ code: 'SUBSCRIPTION_EXPIRED' })
    renderSheet(<ContactSheet ride={ride} membershipState={MEMBERSHIP_STATE.ACTIVE} onClose={vi.fn()} onUpgrade={vi.fn()} />)
    await waitFor(() => expect(screen.getByText(/get this duty's number/i)).toBeInTheDocument())
  })

  it('shows a friendly error + retry on a non-subscription failure (rate limit)', async () => {
    contactRide.mockRejectedValue({ code: 'RATE_LIMITED' })
    const user = userEvent.setup()
    renderSheet(<ContactSheet ride={ride} membershipState={MEMBERSHIP_STATE.ACTIVE} onClose={vi.fn()} onUpgrade={vi.fn()} />)
    await waitFor(() => expect(screen.getByText(/contacted too many drivers/i)).toBeInTheDocument())
    contactRide.mockResolvedValue({ phoneNumber: '+919876543210', contactedAt: 't' })
    await user.click(screen.getByRole('button', { name: /try again/i }))
    await waitFor(() => expect(screen.getByText('+919876543210')).toBeInTheDocument())
    expect(contactRide).toHaveBeenCalledTimes(2)
  })
})
