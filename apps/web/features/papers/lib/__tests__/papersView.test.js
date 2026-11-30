import { describe, it, expect } from 'vitest'
import { formatPlate, formatPlateInput, isValidRegn, ringLabel, expiryDate, groupDocs, alertOf, dueTotals, addErrorKey, vehicleLimit } from '../papersView'

describe('papersView', () => {
  it('formatPlate spaces a state-series plate', () => {
    expect(formatPlate('PB01C9079')).toBe('PB 01 C 9079')
    expect(formatPlate('HR26DQ5551')).toBe('HR 26 DQ 5551')
    expect(formatPlate('22BH1234AB')).toBe('22 BH 1234 AB')
  })
  it('ringLabel: days, months, years, today, expired', () => {
    expect(ringLabel(29)).toEqual({ big: '29', unit: 'days' })
    expect(ringLabel(1)).toEqual({ big: '1', unit: 'day' })
    expect(ringLabel(200)).toEqual({ big: '7', unit: 'months' })
    expect(ringLabel(900)).toEqual({ big: '2', unit: 'years' })
    expect(ringLabel(0)).toEqual({ big: '0', unit: 'today' })
    expect(ringLabel(-3)).toEqual({ big: '!', unit: 'expired' })
  })
  it('expiryDate formats the date-only string', () => {
    expect(expiryDate('2026-12-28')).toBe('28 Dec 2026')
  })
  it('groupDocs: needs action (red/amber, soonest first) vs valid', () => {
    const g = groupDocs([{ type: 'fit', tone: 'green', daysLeft: 200 }, { type: 'puc', tone: 'red', daysLeft: -3 }, { type: 'ins', tone: 'amber', daysLeft: 12 }])
    expect(g.needs.map((d) => d.type)).toEqual(['puc', 'ins'])
    expect(g.valid.map((d) => d.type)).toEqual(['fit'])
  })
  it('formatPlateInput spaces a plate as it is typed', () => {
    expect(formatPlateInput('pb')).toBe('PB')
    expect(formatPlateInput('pb01c')).toBe('PB 01 C')
    expect(formatPlateInput('PB 01 C 9079')).toBe('PB 01 C 9079')
    expect(formatPlateInput('22bh1234ab')).toBe('22BH1234AB')
  })
  it('isValidRegn accepts state and BH series, rejects partials', () => {
    expect(isValidRegn('PB 01 C 9079')).toBe(true)
    expect(isValidRegn('22BH1234AB')).toBe(true)
    expect(isValidRegn('PB 0')).toBe(false)
  })
  it('alertOf: missing key = on with all days', () => {
    expect(alertOf({}, 'ins', [30, 0])).toEqual({ on: true, days: [30, 0] })
    expect(alertOf({ ins: { on: false, days: [7] } }, 'ins', [30, 0])).toEqual({ on: false, days: [7] })
  })
  it('dueTotals counts expired and soon across vehicles', () => {
    const v = [{ documents: [{ tone: 'red' }, { tone: 'green' }] }, { documents: [{ tone: 'amber' }] }]
    expect(dueTotals(v)).toEqual({ expired: 1, soon: 1, due: 2 })
    expect(dueTotals(undefined).due).toBe(0)
  })
  it('addErrorKey maps API errors', () => {
    expect(addErrorKey({ status: 422, message: 'Chassis number does not match' })).toBe('mismatch')
    expect(addErrorKey({ status: 422, message: 'Vehicle limit reached' })).toBe('limit')
    expect(addErrorKey({ status: 429 })).toBe('rate')
    expect(addErrorKey({ status: 503 })).toBe('down')
    expect(addErrorKey({ status: 422, message: 'Vehicle not found on Vahan' })).toBe('notFound')
    expect(addErrorKey({ status: 500 })).toBe('generic')
  })
})

describe('vehicleLimit', () => {
  it('free 2, member 5', () => {
    expect(vehicleLimit(false)).toBe(2)
    expect(vehicleLimit(true)).toBe(5)
  })
})
