import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithIntl } from '@/test/intl'

vi.mock('../../hooks/useBorderTax', () => ({ useFilings: () => ({ data: [] }), useEstimate: () => ({ data: { taxPaise: 23000 } }) }))
import { ConfirmValiditySheet } from '../ConfirmValiditySheet'

const form = { stateCd: 'HP', seats: '4+1', taxMode: '1', days: 1, startAt: new Date('2026-12-05T03:00:00Z').toISOString(), vehicleNo: 'PB01E9454' }

describe('ConfirmValiditySheet', () => {
  it('non-member: tax + ₹25 + big total, two steps, Pay ₹25', () => {
    renderWithIntl(<ConfirmValiditySheet form={form} feePaise={2500} onChange={() => {}} onContinue={() => {}} />)
    expect(screen.getByText('₹230')).toBeInTheDocument()
    expect(screen.getByText('₹255')).toBeInTheDocument()
    expect(screen.getByText('Pay ₹25 service charge')).toBeInTheDocument()
    expect(screen.getByText('Then pay ₹230 border tax on the govt page')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pay ₹25' })).toBeInTheDocument()
  })

  it('member: tax only, no steps, Continue', () => {
    renderWithIntl(<ConfirmValiditySheet form={form} onChange={() => {}} onContinue={() => {}} />)
    expect(screen.getAllByText('₹230').length).toBe(2) // tax row + total
    expect(screen.queryByText(/service charge/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
  })
})
