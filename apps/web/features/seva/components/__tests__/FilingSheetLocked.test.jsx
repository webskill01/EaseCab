import { describe, it, expect, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import { renderWithIntl } from '@/test/intl'
import { FilingSheet } from '../FilingSheet'

let filing
const unlock = vi.fn()
const cancel = vi.fn((_id, o) => o.onSuccess())
vi.mock('../../services/borderTaxApi', () => ({ sendPayEvent: () => {} }))
vi.mock('../../hooks/useBorderTax', () => ({
  useFiling: () => ({ data: filing }),
  useReceiptUrl: () => ({}),
  useSecondsLeft: () => 200,
  useBorderTaxActions: () => ({ unlock: { mutate: unlock }, cancel: { mutate: cancel } }),
}))

const show = (over, onRetry = () => {}) => {
  filing = {
    id: 'f1', status: 'failed', failureCode: 'vehicle_pending', vehicleNo: 'PB11AB1234', stateCd: 'HP', taxPaise: null, taxMode: 'days',
    taxFrom: new Date().toISOString(), taxUpto: new Date(Date.now() + 86_400_000).toISOString(), unlock: null, live: {}, ...over,
  }
  renderWithIntl(<FilingSheet id="f1" onClose={() => {}} onRetry={onRetry} />)
}
const clear = () => screen.queryByRole('button', { name: /lock/i })
const retry = () => screen.queryByRole('button', { name: /try again/i })

describe('FilingSheet, locked vehicle', () => {
  it('offers only Clear lock while the vehicle is locked', () => {
    show()
    expect(retry()).toBeNull()
    fireEvent.click(clear())
    expect(unlock).toHaveBeenCalledWith('f1')
  })
  it('clear running: neither button; cleared: Try again is back', () => {
    show({ unlock: { status: 'waiting', at: new Date().toISOString() } })
    expect([clear(), retry()]).toEqual([null, null])
    show({ unlock: { status: 'cleared', at: new Date().toISOString() } })
    expect(retry()).toBeInTheDocument()
  })
  it('wrong details at the QR: cancel asks first, then hands the filing back to the form', () => {
    const onRetry = vi.fn()
    show({ status: 'awaiting_payment', taxPaise: 10000, live: { step: 'pay' } }, onRetry)
    fireEvent.click(screen.getByRole('button', { name: /wrong details/i }))
    expect(cancel).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel filing' }))
    expect(cancel.mock.calls[0][0]).toBe('f1')
    expect(onRetry).toHaveBeenCalledWith(filing)
  })
  it('other failures keep Try again', () => {
    show({ failureCode: 'portal_error' })
    expect(retry()).toBeInTheDocument()
    expect(clear()).toBeNull()
  })
})
