import { describe, it, expect } from 'vitest'
import { passChip, hoursMinutes, secondsPart, hoursLeft, PASS_CHIP, PASS_TONE } from '../passChip'

const NOW = Date.parse('2026-12-07T10:00:00Z')
const at = (mins) => new Date(NOW + mins * 60000).toISOString()

describe('passChip', () => {
  it('members, ex-members and loading → no chip', () => {
    expect(passChip(undefined, NOW)).toBeNull()
    expect(passChip({ isActive: true, dayPassUntil: at(60) }, NOW)).toBeNull()
    expect(passChip({ isActive: false, expiresAt: at(-9000), dayPassUntil: at(60) }, NOW)).toBeNull()
  })

  it('never bought, or ended over a day ago → offer', () => {
    expect(passChip({ isActive: false, dayPassUntil: null }, NOW)).toEqual({ kind: PASS_CHIP.OFFER })
    expect(passChip({ isActive: false, dayPassUntil: at(-24 * 60 - 1) }, NOW)).toEqual({ kind: PASS_CHIP.OFFER })
  })

  it('ended within the last day → ended', () => {
    expect(passChip({ isActive: false, dayPassUntil: at(-1) }, NOW).kind).toBe(PASS_CHIP.ENDED)
  })

  it('live pass: tone by time left, ring fill capped at full', () => {
    const live = (m) => passChip({ isActive: false, dayPassUntil: at(m) }, NOW)
    expect(live(18 * 60)).toMatchObject({ kind: PASS_CHIP.LIVE, tone: PASS_TONE.CALM, frac: 0.75 })
    expect(live(119).tone).toBe(PASS_TONE.LOW)
    expect(live(120).tone).toBe(PASS_TONE.CALM)
    expect(live(29).tone).toBe(PASS_TONE.LAST)
    expect(live(40 * 60).frac).toBe(1) // stacked pass
  })
})

describe('time labels', () => {
  it('h:mm, seconds and hours on the 24-segment bar', () => {
    const ms = (18 * 3600 + 42 * 60 + 7) * 1000
    expect(hoursMinutes(ms)).toBe('18:42')
    expect(hoursMinutes(65 * 1000)).toBe('0:01')
    expect(hoursMinutes(-5)).toBe('0:00')
    expect(secondsPart(ms)).toBe('07')
    expect(hoursLeft(ms)).toBe(19)
    expect(hoursLeft(40 * 3600e3)).toBe(24)
  })
})
