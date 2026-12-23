import { describe, it, expect, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import { renderWithIntl } from '@/test/intl'

let filings = []
vi.mock('../../hooks/useBorderTax', () => ({ useFilings: () => ({ data: filings }), useEstimate: () => ({ data: { taxPaise: 23000 } }) }))
import { ConfirmValiditySheet } from '../ConfirmValiditySheet'

const form = { stateCd: 'HP', seats: '4+1', taxMode: '1', days: 1, startAt: new Date('2026-12-05T03:00:00Z').toISOString(), vehicleNo: 'PB01E9454' }

describe('ConfirmValiditySheet', () => {
  it('non-member: tax + ₹15 + big total, two steps, Pay ₹15', () => {
    renderWithIntl(<ConfirmValiditySheet form={form} feePaise={1500} onChange={() => {}} onContinue={() => {}} />)
    expect(screen.getByText('₹230')).toBeInTheDocument()
    expect(screen.getByText('₹245')).toBeInTheDocument()
    expect(screen.getByText('Pay ₹15 service charge')).toBeInTheDocument()
    expect(screen.getByText('Then pay ₹230 border tax on the govt page')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pay ₹15' })).toBeInTheDocument()
  })

  it('₹15 due while another filing is at its QR: says it is already paid there and opens it', () => {
    filings = [{ id: 'f0', status: 'awaiting_payment', vehicleNo: 'PB01G7307', stateCd: 'HR' }]
    const onOpen = vi.fn()
    renderWithIntl(<ConfirmValiditySheet form={form} feePaise={1500} onChange={() => {}} onContinue={() => {}} onOpenFiling={onOpen} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open PB01G7307' }))
    expect(onOpen).toHaveBeenCalledWith('f0')
    filings = []
  })

  it('member: tax only, no steps, Continue', () => {
    renderWithIntl(<ConfirmValiditySheet form={form} onChange={() => {}} onContinue={() => {}} />)
    expect(screen.getAllByText('₹230').length).toBe(2) // tax row + total
    expect(screen.queryByText(/service charge/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
  })

  it('₹15 credit: shown as already paid, not in the total, Continue', () => {
    renderWithIntl(<ConfirmValiditySheet form={form} credit onChange={() => {}} onContinue={() => {}} />)
    expect(screen.getByText('₹15 already paid')).toBeInTheDocument()
    expect(screen.getAllByText('₹230').length).toBe(2)
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
  })
})
