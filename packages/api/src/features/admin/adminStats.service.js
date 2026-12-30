'use strict';

const { ADMIN_STATISTICS, SUBSCRIPTION_PLAN, SUBSCRIPTION_PLANS, ADMIN_RENEWALS } = require('@easecab/shared');
const { summarizeRenewals } = require('./renewalSummary');
const { paidWindows, monthDays, dayFormatter } = require('./renewalCalendar');

const PLAN_DAYS = Object.freeze(Object.fromEntries(SUBSCRIPTION_PLANS.map((pl) => [pl.pricePaise, pl.days])));

const dayOf = dayFormatter(ADMIN_STATISTICS.TIMEZONE);
const PRICE = SUBSCRIPTION_PLAN.PRICE_PAISE / 100;
/** Percent rounded to 1 decimal; null when there is nothing to divide by. */
const pct = (n, d) => (d > 0 ? Math.round((n / d) * 1000) / 10 : null);

/**
 * One raw weekly row → Track Record week with derived ratios. LTV = price ÷ monthly
 * churn (null until a renewal cohort exists, or when churn is 0).
 * @param {object} r - row from repo.trackRecordWeekly()
 */
function toWeek(r) {
  const rides = r.botRides + r.postedRides;
  const renewalRate = pct(r.renewed, r.renewalsDue);
  const churn = renewalRate === null ? null : 1 - renewalRate / 100;
  return {
    week: r.week.toISOString().slice(0, 10),
    signups: r.signups, newPayers: r.newPayers, payments: r.payments,
    renewals: Math.max(r.payments - r.newPayers, 0), // payments by drivers who had paid before
    revenue: r.revenuePaise / 100,
    activePaid: r.activePaid, mrr: Math.round(r.mrrPaise / 100), // per-plan monthly share (₹1,199/yr → ₹99)
    conversion: pct(r.totalPayers, r.totalSignups),
    renewalsDue: r.renewalsDue, renewalRate,
    ltv: churn ? Math.round(PRICE / churn) : null,
    activeDrivers: r.activeDrivers, contacts: r.contacts,
    rides, liquidity: pct(r.botContactedFast + r.postedContactedFast, rides),
  };
}

/**
 * One raw monthly row → month with renewed (paid before this month) and churn %.
 * Churn % = plans that ended and were not renewed ÷ plans that ended and are settled
 * (grace over or renewed); null until a plan has settled.
 * @param {object} r - row from repo.monthly()
 */
function toMonth(r) {
  const settled = r.plansEnded - r.pending;
  return {
    start: r.start.toISOString().slice(0, 10), end: r.end.toISOString().slice(0, 10),
    newPayers: r.newPayers, renewed: r.payers - r.newPayers, payers: r.payers,
    planRevenue: r.planPaise / 100, dayPassRevenue: r.dayPassPaise / 100, btFeeRevenue: r.btFeePaise / 100,
    revenue: (r.planPaise + r.dayPassPaise + r.btFeePaise) / 100, // all cash in, like growth()
    plansEnded: r.plansEnded, churned: r.churned, pending: r.pending,
    churnRate: pct(r.churned, settled),
    activeEnd: r.activeEnd,
  };
}

/**
 * Admin dashboard stats service (business layer). Thin today — just surfaces the
 * queue/ride counts — but keeps the route handler free of data access (§4 layering).
 *
 * @param {object} deps
 * @param {ReturnType<import('./adminStats.repository').createAdminStatsRepository>} deps.repo
 */
function createAdminStatsService({ repo }) {
  return {
    /** @returns {Promise<{ pendingVerifications, openReports, unresolvedCities, ridesToday }>} */
    async get() {
      return repo.counts();
    },

    /**
     * Statistics tab: per-day growth since launch (newest first) + summed totals.
     * @returns {Promise<{ since: string, totals: object, days: object[] }>}
     */
    async growth() {
      const [rows, activeMembers] = await Promise.all([repo.growthDaily(), repo.activeMembers()]);
      const days = rows.map((r) => ({
        day: r.day.toISOString().slice(0, 10),
        signups: r.signups,
        paidAccounts: r.paidAccounts,
        payments: r.payments,
        renewals: r.payments - r.paidAccounts, // every payment that isn't a member's first
        dayPasses: r.dayPasses, // ₹49 passes: never in paidAccounts/payments/renewals
        dayPassRevenue: r.dayPassPaise / 100,
        btFees: r.btFees, // ₹15 border-tax fees (border_tax_fees, not payments)
        btFeeRevenue: r.btFeePaise / 100,
        revenue: (r.revenuePaise + r.btFeePaise) / 100, // all cash in: memberships + day passes + fees
      }));
      const sum = (k) => days.reduce((t, d) => t + d[k], 0);
      const totals = {
        signups: sum('signups'), paidAccounts: sum('paidAccounts'),
        payments: sum('payments'), renewals: sum('renewals'),
        dayPasses: sum('dayPasses'), dayPassRevenue: sum('dayPassRevenue'), btFees: sum('btFees'), btFeeRevenue: sum('btFeeRevenue'), revenue: sum('revenue'), activeMembers,
      };
      return { since: ADMIN_STATISTICS.LAUNCH_DATE, totals, days };
    },

    /**
     * Renewals page: payments after a member's first, newest first.
     * @param {{ page: number, limit: number }} q
     * @returns {Promise<{ items: object[], page: number, limit: number, total: number }>}
     */
    async renewals({ page, limit, q = '', nth = ADMIN_RENEWALS.NTH.ALL, sort = ADMIN_RENEWALS.SORT.NEWEST }) {
      const rows = await repo.renewals({ offset: (page - 1) * limit, limit, q, nth, sort });
      const items = rows.map((r) => ({
        id: r.id, paidAt: r.paidAt, amount: r.amount, nth: r.nth,
        months: SUBSCRIPTION_PLANS.find((pl) => pl.pricePaise === r.amount)?.months ?? null, // null = off-plan amount
        member: { id: r.userId, name: r.name, phone: r.phone },
      }));
      return { items, page, limit, total: rows[0]?.total ?? 0 };
    },

    /**
     * Renewals tab summary: renewal rate + churn (settled plans only), drivers running /
     * deciding / left, and how long after expiry renewals come in.
     */
    async renewalSummary() {
      return summarizeRenewals(await repo.capturedPayments(), {
        now: new Date(), graceDays: ADMIN_STATISTICS.RENEWAL_GRACE_DAYS,
        planDays: PLAN_DAYS, fallbackDays: SUBSCRIPTION_PLAN.PERIOD_DAYS,
      });
    },

    /**
     * Renewal calendar: every day of the month with plans due that day and how many were paid again.
     * @param {{ month: string }} q - 'YYYY-MM' (IST)
     */
    async renewalCalendar({ month }) {
      const windows = paidWindows(await repo.capturedPayments(), { planDays: PLAN_DAYS, fallbackDays: SUBSCRIPTION_PLAN.PERIOD_DAYS });
      return { month, today: dayOf(new Date()), days: monthDays(windows, { month, dayOf }) };
    },

    /**
     * Drivers whose plan runs out on one day: not renewed first, then renewed (latest first).
     * ponytail: whole day in one response (tens of drivers); page it if a day passes a few hundred.
     * @param {{ date: string }} q - 'YYYY-MM-DD' (IST)
     */
    async renewalDay({ date }) {
      const windows = paidWindows(await repo.capturedPayments(), { planDays: PLAN_DAYS, fallbackDays: SUBSCRIPTION_PLAN.PERIOD_DAYS });
      const due = windows.filter((w) => dayOf(w.endsAt) === date)
        .sort((a, b) => (b.renewedAt ?? Infinity) - (a.renewedAt ?? Infinity) || a.endsAt - b.endsAt);
      const members = new Map((await repo.membersByIds([...new Set(due.map((w) => w.uid))])).map((u) => [u.id, u]));
      return { date, drivers: due.map((w) => ({ member: members.get(w.uid), endsAt: w.endsAt, renewedAt: w.renewedAt })) };
    },

    /**
     * Track Record tab: weekly health metrics since launch (newest first) + targets.
     * @returns {Promise<{ since: string, targets: object, weeks: object[] }>}
     */
    async trackRecord() {
      // activePaid/MRR come from captured payments only, so plans given without a
      // payment (free members, hand grants) never inflate them.
      const rows = await repo.trackRecordWeekly();
      const { TARGETS, LAUNCH_DATE } = ADMIN_STATISTICS;
      const targets = { renewalRate: TARGETS.RENEWAL_PCT, conversion: TARGETS.CONVERSION_PCT, liquidity: TARGETS.LIQUIDITY_PCT };
      return { since: LAUNCH_DATE, targets, weeks: rows.map(toWeek) };
    },

    /**
     * Track Record monthly view: per billing month (16th → 15th IST), newest first.
     * @returns {Promise<{ months: object[] }>}
     */
    async monthly() {
      const rows = await repo.monthly();
      return { months: rows.map(toMonth) };
    },
  };
}

module.exports = { createAdminStatsService };
