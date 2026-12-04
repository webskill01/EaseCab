/**
 * Pure membership-state derivation for the feed banner, Membership screen and Profile row.
 * NONE = never had a paid window (new users since the trial was removed 2026-10-13);
 * EXPIRED = a paid window existed and lapsed.
 */

export const MEMBERSHIP_STATE = Object.freeze({ ACTIVE: 'active', EXPIRED: 'expired', NONE: 'none' })

/** Feed renewal banner shows once an ACTIVE window has this many days or fewer left (Phase 21.2). */
export const RENEWAL_BANNER_DAYS = 7

const DAY_MS = 86400000

/**
 * @param {?{ status: ?string, isActive: boolean, expiresAt?: ?string, dayPassUntil?: ?string }} sub
 * @param {Date} [now]
 * @returns {{ state: string, daysLeft?: number, passUntil?: string }} passUntil only for a non-member with a live day pass. daysLeft (ACTIVE only) rounds up: 3h left → 1.
 */
export function membershipView(sub, now = new Date()) {
  if (sub && sub.isActive) {
    if (!sub.expiresAt) return { state: MEMBERSHIP_STATE.ACTIVE }
    return { state: MEMBERSHIP_STATE.ACTIVE, daysLeft: Math.max(1, Math.ceil((new Date(sub.expiresAt) - now) / DAY_MS)) }
  }
  const state = sub && sub.expiresAt ? MEMBERSHIP_STATE.EXPIRED : MEMBERSHIP_STATE.NONE
  // A live ₹49 day pass rides on a non-member state (it never makes a member).
  const pass = sub && sub.dayPassUntil && new Date(sub.dayPassUntil) > now
  return pass ? { state, passUntil: sub.dayPassUntil } : { state }
}

/**
 * "6:40 PM" for a pass ending today (IST), "5 Dec, 6:40 PM" otherwise (stacked passes).
 * @param {string|Date} until
 * @param {Date} [now]
 */
export function passTimeLabel(until, now = new Date()) {
  const d = new Date(until)
  const tz = { timeZone: 'Asia/Kolkata' }
  const time = d.toLocaleTimeString('en-IN', { ...tz, hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase()
  const day = (x) => x.toLocaleDateString('en-IN', tz)
  if (day(d) === day(now)) return time
  return `${d.toLocaleDateString('en-IN', { ...tz, day: 'numeric', month: 'short' })}, ${time}`
}

/**
 * Unlocks paid features (contacts, border tax, group mode, papers): a member OR a live ₹49
 * day pass. Display (badges, banners, membership card) keeps using membershipView.
 * Falls back to isActive for an API that predates hasAccess.
 * @param {?{ isActive: boolean, hasAccess?: boolean }} sub
 */
export const hasAppAccess = (sub) => Boolean(sub && (sub.hasAccess ?? sub.isActive))
