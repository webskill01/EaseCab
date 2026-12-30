import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

const calls = { months: [], days: [] }
vi.mock('../../hooks/useRenewalCalendar', () => ({
  useRenewalCalendar: (month) => {
    calls.months.push(month)
    const days = Array.from({ length: 31 }, (_, i) => ({ day: `${month}-${String(i + 1).padStart(2, '0')}`, due: i === 29 ? 3 : 0, renewed: i === 29 ? 1 : 0 }))
    return { data: { month, today: '2026-12-30', days } }
  },
  useRenewalDay: (date) => {
    calls.days.push(date)
    return { data: [
      { member: { id: 'u1', name: 'Ravi', phone: '+911111111111' }, endsAt: '2026-12-30T06:00:00Z', renewedAt: null },
      { member: { id: 'u2', name: 'Aman', phone: '+912222222222' }, endsAt: '2026-12-30T06:00:00Z', renewedAt: '2026-12-28T06:00:00Z' },
    ] }
  },
}))
import { RenewalCalendar } from '../RenewalCalendar'
import { timing } from '../RenewalDayList'

beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-12-30T10:00:00Z') }) })
afterEach(() => { vi.useRealTimers() })

describe('RenewalCalendar', () => {
  it('opens a day only when tapped, closes on a second tap or a month change', () => {
    render(<RenewalCalendar />)
    const today = screen.getByLabelText('30 December (today): 3 due, 1 renewed')
    expect(screen.queryByText('Not yet')).toBeNull()
    fireEvent.click(today)
    expect(today.getAttribute('aria-expanded')).toBe('true')
    expect(calls.days.at(-1)).toBe('2026-12-30')
    expect(screen.getByText('Not yet')).toBeTruthy()
    expect(screen.getByText(/2 days early/)).toBeTruthy()
    fireEvent.click(today)
    expect(screen.queryByText('Not yet')).toBeNull()
    fireEvent.click(today)
    fireEvent.click(screen.getByLabelText('Next month'))
    expect(calls.months.at(-1)).toBe('2027-01')
    expect(screen.getByText(/^Tap a day/)).toBeTruthy()
  })
  it('timing compares IST calendar days', () => {
    expect(timing('2026-12-30T06:00:00Z', '2026-12-30T17:00:00Z')).toBe('same day')
    expect(timing('2026-12-30T06:00:00Z', '2026-12-30T19:00:00Z')).toBe('1 day late') // 31 Dec 00:30 IST
  })
})
