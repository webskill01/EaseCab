import { describe, it, expect, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import { renderWithIntl } from '@/test/intl'
import { FilingSheet } from '../FilingSheet'

let filing
const unlock = vi.fn()
vi.mock('../../hooks/useBorderTax', () => ({
  useFiling: () => ({ data: filing }),
  useReceiptUrl: () => ({}),
  useBorderTaxActions: () => ({ unlock: { mutate: unlock } }),
}))

const show = (over) => {
  filing = {
    id: 'f1', status: 'failed', failureCode: 'vehicle_pending', vehicleNo: 'PB11AB1234', stateCd: 'HP', taxPaise: null, taxMode: 'days',
    taxFrom: new Date().toISOString(), taxUpto: new Date(Date.now() + 86_400_000).toISOString(), unlock: null, live: {}, ...over,
  }
  renderWithIntl(<FilingSheet id="f1" onClose={() => {}} onRetry={() => {}} />)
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
  it('other failures keep Try again', () => {
    show({ failureCode: 'portal_error' })
    expect(retry()).toBeInTheDocument()
    expect(clear()).toBeNull()
  })
})
