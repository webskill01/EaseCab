import { CHALLAN_CHECK } from '@easecab/shared'

const INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
export const rupees = (n) => INR.format(n ?? 0)
export function challanTotals(vehicles) {
  return (vehicles ?? []).reduce((t, v) => ({ count: t.count + v.pendingCount, amount: t.amount + v.pendingAmount }), { count: 0, amount: 0 })
}
export const isChecking = (v) => v?.checkStatus === CHALLAN_CHECK.QUEUED
/** '2024-04-28' → '28 Apr 2024' in the app locale. */
export const dateLabel = (iso, locale) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : null)
/** Distinct state codes of the pending challans, in first-seen order. */
export const pendingStates = (challans) => [...new Set((challans ?? []).filter((c) => c.pending && c.state).map((c) => c.state))]
