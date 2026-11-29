'use strict';

const DAY_MS = 86_400_000;

/** Renewal lag buckets (days after the plan ran out), in display order. */
const TIMING = Object.freeze([
  { key: 'before', label: 'Before it ran out', max: 0 },
  { key: 'd1', label: 'Within 1 day after', max: 1 },
  { key: 'd3', label: '2–3 days after', max: 3 },
  { key: 'd7', label: '4–7 days after', max: 7 },
  { key: 'late', label: 'More than 7 days after', max: Infinity },
]);

/**
 * Turn captured payments into the Renewals-tab summary. Plans stack like the app does
 * (a renewal before expiry starts when the old plan ends).
 *
 * - Renewal rate / churn: plans that ended more than `graceDays` ago — renewed = paid again
 *   (any time), left = never paid again. Recent endings are "deciding", not churn yet.
 * - Drivers: running (time left), deciding (ran out ≤ graceDays ago), left (ran out earlier).
 *
 * @param {{ uid: string, amount: number, at: Date }[]} payments - oldest first
 * @param {{ now: Date, graceDays: number, planDays: Record<number, number>, fallbackDays: number }} opts
 */
function summarizeRenewals(payments, { now, graceDays, planDays, fallbackDays }) {
  const byUser = new Map();
  for (const p of payments) (byUser.get(p.uid) ?? byUser.set(p.uid, []).get(p.uid)).push(p);

  const cutoff = now.getTime() - graceDays * DAY_MS;
  const drivers = { paid: byUser.size, running: 0, deciding: 0, left: 0 };
  const plans = { settled: 0, renewed: 0 };
  const timing = Object.fromEntries(TIMING.map((t) => [t.key, 0]));

  for (const list of byUser.values()) {
    let end = 0;
    list.forEach((p, i) => {
      const paidAt = p.at.getTime();
      if (i > 0) {
        const lagDays = (paidAt - end) / DAY_MS;
        timing[TIMING.find((t) => lagDays <= t.max).key]++;
      }
      end = Math.max(end, paidAt) + (planDays[p.amount] ?? fallbackDays) * DAY_MS;
      const renewed = i < list.length - 1;
      if (end <= cutoff) {
        plans.settled++;
        if (renewed) plans.renewed++;
      }
    });
    if (end > now.getTime()) drivers.running++;
    else if (end > cutoff) drivers.deciding++;
    else drivers.left++;
  }

  const rate = plans.settled ? Math.round((plans.renewed / plans.settled) * 1000) / 10 : null;
  return {
    graceDays,
    drivers,
    plans: { ...plans, left: plans.settled - plans.renewed },
    renewalRate: rate,
    churnRate: rate === null ? null : Math.round((100 - rate) * 10) / 10,
    timing: TIMING.map((t) => ({ key: t.key, label: t.label, count: timing[t.key] })),
  };
}

module.exports = { summarizeRenewals };
