import { describe, it, expect } from 'vitest'
import { membershipView, hasAppAccess, passTimeLabel, MEMBERSHIP_STATE } from '../membership'

describe('membershipView', () => {
  it('active paid → ACTIVE with days left (rounded up)', () => {
    const now = new Date('2026-11-10T00:00:00Z')
    expect(membershipView({ status: 'active', isActive: true, expiresAt: '2026-11-13T03:00:00Z' }, now)).toEqual({ state: MEMBERSHIP_STATE.ACTIVE, daysLeft: 4 })
    expect(membershipView({ status: 'active', isActive: true, expiresAt: '2026-11-10T02:00:00Z' }, now).daysLeft).toBe(1)
  })

  it('never had a membership → NONE', () => {
    expect(membershipView({ status: 'expired', isActive: false, expiresAt: null })).toEqual({ state: MEMBERSHIP_STATE.NONE })
  })

  it('no subscription payload → NONE', () => {
    expect(membershipView(null)).toEqual({ state: MEMBERSHIP_STATE.NONE })
  })

  it('paid window lapsed → EXPIRED', () => {
    expect(membershipView({ status: 'active', isActive: false, expiresAt: '2026-09-01T00:00:00Z' })).toEqual({ state: MEMBERSHIP_STATE.EXPIRED })
  })
})

describe('hasAppAccess', () => {
  it('opens for a member or a day pass, falls back to isActive on an older API', () => {
    expect(hasAppAccess(undefined)).toBe(false)
    expect(hasAppAccess({ isActive: false, hasAccess: true })).toBe(true)
    expect(hasAppAccess({ isActive: false, hasAccess: false })).toBe(false)
    expect(hasAppAccess({ isActive: true })).toBe(true)
  })
})

describe('day pass in membershipView', () => {
  const now = new Date('2026-12-04T08:00:00Z') // 1:30 PM IST
  it('exposes a live pass on a non-member, never makes them a member', () => {
    const v = membershipView({ status: 'expired', isActive: false, expiresAt: null, dayPassUntil: '2026-12-04T13:10:00Z' }, now)
    expect(v).toEqual({ state: MEMBERSHIP_STATE.NONE, passUntil: '2026-12-04T13:10:00Z' })
  })
  it('drops a run-out pass', () => {
    expect(membershipView({ status: 'expired', isActive: false, expiresAt: null, dayPassUntil: '2026-12-04T07:00:00Z' }, now)).toEqual({ state: MEMBERSHIP_STATE.NONE })
  })
  it('labels today with the time only, another day with the date', () => {
    expect(passTimeLabel('2026-12-04T13:10:00Z', now)).toBe('6:40 PM')
    expect(passTimeLabel('2026-12-05T13:10:00Z', now)).toBe('5 Dec, 6:40 PM')
  })
})
