'use strict';

const DAY_MS = 86_400_000;

/**
 * Every paid plan as one window with the moment it runs out and when it was paid again (null = not
 * yet). Plans stack like the app does, so an early renewal still belongs to the old plan's end day.
 * The driver's current plan uses the app's own expiry when that is later (bonus / gifted days).
 * ponytail: gifted days inside an older, already renewed plan are not known, so that one is by payment dates.
 *
 * @param {{ uid: string, amount: number, at: Date, expiresAt?: Date|null }[]} payments - oldest first
 * @param {{ planDays: Record<number, number>, fallbackDays: number }} opts
 * @returns {{ uid: string, amount: number, endsAt: Date, renewedAt: Date|null }[]}
 */
function paidWindows(payments, { planDays, fallbackDays }) {
  const open = new Map(); // uid → that driver's latest window
  const windows = [];
  for (const p of payments) {
    const prev = open.get(p.uid);
    const paidAt = p.at.getTime();
    if (prev) prev.renewedAt = p.at;
    const end = Math.max(prev ? prev.endsAt.getTime() : 0, paidAt) + (planDays[p.amount] ?? fallbackDays) * DAY_MS;
    const w = { uid: p.uid, amount: p.amount, endsAt: new Date(end), renewedAt: null, appExpiry: p.expiresAt ?? null };
    open.set(p.uid, w);
    windows.push(w);
  }
  return windows.map(({ appExpiry, ...w }) => (
    !w.renewedAt && appExpiry && appExpiry > w.endsAt ? { ...w, endsAt: appExpiry } : w
  ));
}

/** @param {string} timeZone @returns {(d: Date) => string} Date → 'YYYY-MM-DD' in that zone */
function dayFormatter(timeZone) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  return (d) => f.format(d);
}

/**
 * All days of a month with how many plans run out that day and how many of those were paid again
 * (before, on or any time after the day), so a past day still grows when a driver comes back late.
 * @param {ReturnType<typeof paidWindows>} windows
 * @param {{ month: string, dayOf: (d: Date) => string }} opts - month 'YYYY-MM'
 * @returns {{ day: string, due: number, renewed: number }[]}
 */
function monthDays(windows, { month, dayOf }) {
  const [y, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days = Array.from({ length: count }, (_, i) => ({ day: `${month}-${String(i + 1).padStart(2, '0')}`, due: 0, renewed: 0 }));
  for (const w of windows) {
    const day = dayOf(w.endsAt);
    if (!day.startsWith(month)) continue;
    const row = days[Number(day.slice(8)) - 1];
    row.due++;
    if (w.renewedAt) row.renewed++;
  }
  return days;
}

module.exports = { paidWindows, monthDays, dayFormatter };
