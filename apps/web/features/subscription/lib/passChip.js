/**
 * Top-bar 24 hours pass chip (Phase 39): which face it shows and how much time is left.
 * Pure, so the countdown can be tested without a clock.
 */

export const PASS_CHIP = Object.freeze({ OFFER: 'offer', LIVE: 'live', ENDED: 'ended' })
export const PASS_TONE = Object.freeze({ CALM: 'calm', LOW: 'low', LAST: 'last' })

const MIN_MS = 60000
const HOUR_MS = 60 * MIN_MS
export const PASS_HOURS = 24
const LOW_MS = 2 * HOUR_MS // amber below this
const LAST_MS = 30 * MIN_MS // red + pulse below this
const ENDED_SHOW_MS = 24 * HOUR_MS // "Ended" face lasts this long, then back to the offer

/**
 * Only for drivers who never had a paid month (decided 2026-12-07: 7 of the first 9 buyers were
 * new users; ex-members get the ₹149 renew banner instead, so the chip can't undercut renewals).
 * @param {?{ isActive: boolean, expiresAt?: ?string, dayPassUntil?: ?string }} sub membership API payload
 * @param {number} [now] epoch ms
 * @returns {null | { kind: string, left?: number, tone?: string, frac?: number }}
 *   null = member, ex-member or still loading (no chip). frac = ring fill 0..1 (a stacked pass over 24 h stays full).
 */
export function passChip(sub, now = Date.now()) {
  if (!sub || sub.isActive || sub.expiresAt) return null
  const end = sub.dayPassUntil ? Date.parse(sub.dayPassUntil) : 0
  const left = end - now
  if (left > 0) {
    const tone = left < LAST_MS ? PASS_TONE.LAST : left < LOW_MS ? PASS_TONE.LOW : PASS_TONE.CALM
    return { kind: PASS_CHIP.LIVE, left, tone, frac: Math.min(1, left / (PASS_HOURS * HOUR_MS)) }
  }
  if (end && -left < ENDED_SHOW_MS) return { kind: PASS_CHIP.ENDED }
  return { kind: PASS_CHIP.OFFER }
}

/** "18:42" = hours:minutes left (hours can pass 24 on a stacked pass). */
export function hoursMinutes(ms) {
  const m = Math.floor(Math.max(0, ms) / MIN_MS)
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}

/** "07" = the seconds part of the time left. */
export const secondsPart = (ms) => String(Math.floor(Math.max(0, ms) / 1000) % 60).padStart(2, '0')

/** Hours still to run on the 24-segment bar (0..24). */
export const hoursLeft = (ms) => Math.min(PASS_HOURS, Math.ceil(Math.max(0, ms) / HOUR_MS))
