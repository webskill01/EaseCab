import { apiFetch } from '@/lib/api/client'

/** GET /admin/stats/renewals → { renewals[], meta } — payments after a member's first, newest first. */
export async function fetchRenewals({ page, q = '', nth = 'all', sort = 'newest' }) {
  const qs = new URLSearchParams({ page: String(page), nth, sort, ...(q ? { q } : {}) })
  const { data, meta } = await apiFetch(`/admin/stats/renewals?${qs}`)
  return { renewals: data.renewals, meta }
}

/** GET /admin/stats/renewals/summary → renewal rate, churn, driver split, renewal timing. */
export async function fetchRenewalSummary() {
  const { data } = await apiFetch('/admin/stats/renewals/summary')
  return data.summary
}

/** GET /admin/stats/renewals/calendar → { month, today, days: [{ day, due, renewed }] }. */
export async function fetchRenewalCalendar(month) {
  const { data } = await apiFetch(`/admin/stats/renewals/calendar?month=${month}`)
  return data.calendar
}

/** GET /admin/stats/renewals/calendar/day → [{ member, endsAt, renewedAt }], not renewed first. */
export async function fetchRenewalDay(date) {
  const { data } = await apiFetch(`/admin/stats/renewals/calendar/day?date=${date}`)
  return data.day.drivers
}
