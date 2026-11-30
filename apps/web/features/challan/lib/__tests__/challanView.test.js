import { describe, it, expect } from 'vitest'
import { rupees, challanTotals, isChecking } from '../challanView'

describe('challanView', () => {
  it('formats rupees Indian style', () => { expect(rupees(150000)).toBe('₹1,50,000') })
  it('totals pending across vehicles', () => {
    expect(challanTotals([{ pendingCount: 2, pendingAmount: 1500 }, { pendingCount: 0, pendingAmount: 0 }])).toEqual({ count: 2, amount: 1500 })
    expect(challanTotals(undefined)).toEqual({ count: 0, amount: 0 })
  })
  it('checking while queued', () => { expect(isChecking({ checkStatus: 'queued' })).toBe(true); expect(isChecking({ checkStatus: 'ok' })).toBe(false) })
})
