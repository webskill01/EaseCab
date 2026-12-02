import { describe, it, expect } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithIntl } from '@/test/intl'
import { ReceiptPending } from '../ReceiptPending'

const F = {
  id: 'f1', status: 'paid', vehicleNo: 'PB11AB1234', stateCd: 'HR', taxPaise: 30000, taxMode: 'days',
  taxFrom: new Date().toISOString(), taxUpto: new Date(Date.now() + 86_400_000).toISOString(),
  paidAt: new Date().toISOString(), unlock: { status: 'waiting', at: new Date(Date.now() + 20 * 60_000).toISOString() },
}

describe('ReceiptPending', () => {
  it('says the receipt is coming, counts down to the pending check and promises a notification', () => {
    renderWithIntl(<ReceiptPending f={F} onClose={() => {}} />)
    expect(screen.getByRole('heading', { name: /getting your receipt/i })).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveTextContent(/(19|20):\d\d/)
    expect(screen.getByText(/notification/i)).toBeInTheDocument()
    expect(screen.getByText('PB11AB1234')).toBeInTheDocument()
  })
})
