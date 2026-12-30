'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { createAdminStatsService } = require('../adminStats.service');

test('get returns the repository counts unchanged', async () => {
  const counts = { pendingVerifications: 2, openReports: 1, unresolvedCities: 5, ridesToday: 30 };
  const svc = createAdminStatsService({ repo: { async counts() { return counts; } } });
  assert.deepStrictEqual(await svc.get(), counts);
});

test('growth maps rows, converts paise to rupees and sums totals', async () => {
  const rows = [
    { day: new Date('2026-10-17T00:00:00Z'), signups: 40, paidAccounts: 2, payments: 3, revenuePaise: 54500, dayPasses: 2, dayPassPaise: 9800, btFees: 2, btFeePaise: 5000 },
    { day: new Date('2026-10-15T00:00:00Z'), signups: 50, paidAccounts: 1, payments: 1, revenuePaise: 14900, dayPasses: 0, dayPassPaise: 0, btFees: 0, btFeePaise: 0 },
  ];
  const svc = createAdminStatsService({
    repo: { async growthDaily() { return rows; }, async activeMembers() { return 3; } },
  });
  const g = await svc.growth();
  assert.strictEqual(g.since, '2026-10-15');
  assert.deepStrictEqual(g.days[0], { day: '2026-10-17', signups: 40, paidAccounts: 2, payments: 3, renewals: 1, dayPasses: 2, dayPassRevenue: 98, btFees: 2, btFeeRevenue: 50, revenue: 595 });
  assert.deepStrictEqual(g.totals, { signups: 90, paidAccounts: 3, payments: 4, renewals: 1, dayPasses: 2, dayPassRevenue: 98, btFees: 2, btFeeRevenue: 50, revenue: 744, activeMembers: 3 });
});

const raw = (o = {}) => ({
  week: new Date('2026-10-12T00:00:00Z'), signups: 100, totalSignups: 200, newPayers: 10, totalPayers: 30,
  payments: 12, revenuePaise: 178800, activePaid: 25, mrrPaise: 372500, renewalsDue: 20, renewed: 15, contacts: 60,
  activeDrivers: 40, botRides: 90, botContactedFast: 50, postedRides: 10, postedContactedFast: 5, ...o,
});

test('trackRecord derives MRR, conversion, renewal, LTV and liquidity', async () => {
  const svc = createAdminStatsService({ repo: { async trackRecordWeekly() { return [raw()]; }, async activeMembers() { return 25; } } });
  const t = await svc.trackRecord();
  assert.deepStrictEqual(t.targets, { renewalRate: 70, conversion: 10, liquidity: 60 });
  assert.deepStrictEqual(t.weeks[0], {
    week: '2026-10-12', signups: 100, newPayers: 10, payments: 12, renewals: 2, revenue: 1788,
    activePaid: 25, mrr: 3725, conversion: 15, renewalsDue: 20, renewalRate: 75,
    ltv: 596, activeDrivers: 40, contacts: 60, rides: 100, liquidity: 55,
  });
});

test('trackRecord returns null ratios when there is nothing to divide', async () => {
  const empty = raw({ totalSignups: 0, renewalsDue: 0, renewed: 0, botRides: 0, postedRides: 0 });
  const full = raw({ renewalsDue: 4, renewed: 4 });
  const svc = createAdminStatsService({ repo: { async trackRecordWeekly() { return [empty, full]; }, async activeMembers() { return 25; } } });
  const [a, b] = (await svc.trackRecord()).weeks;
  assert.strictEqual(a.conversion, null);
  assert.strictEqual(a.renewalRate, null);
  assert.strictEqual(a.ltv, null);
  assert.strictEqual(a.liquidity, null);
  assert.strictEqual(b.renewalRate, 100);
  assert.strictEqual(b.ltv, null); // zero churn → no finite LTV
});

test('trackRecord counts active paid from payments only, never the live member count', async () => {
  const svc = createAdminStatsService({
    repo: { async trackRecordWeekly() { return [raw({ activePaid: 30, mrrPaise: 447000 }), raw({ activePaid: 20 })]; }, async activeMembers() { return 32; } },
  });
  const [now, prev] = (await svc.trackRecord()).weeks;
  assert.strictEqual(now.activePaid, 30);
  assert.strictEqual(now.mrr, 4470); // the repo's per-plan monthly share, not activePaid × ₹149
  assert.strictEqual(prev.activePaid, 20);
});

test('renewals pages rows, maps plan months and the member', async () => {
  let asked;
  const at = new Date('2026-11-14T03:00:00Z');
  const svc = createAdminStatsService({
    repo: {
      async renewals(q) {
        asked = q;
        return [
          { id: 'p1', paidAt: at, amount: 14900, nth: 2, userId: 'u1', name: 'Ravi', phone: '+911111111111', total: 41 },
          { id: 'p2', paidAt: at, amount: 12345, nth: 3, userId: 'u2', name: null, phone: '+912222222222', total: 41 },
        ];
      },
    },
  });
  const r = await svc.renewals({ page: 2, limit: 30 });
  assert.deepStrictEqual(asked, { offset: 30, limit: 30, q: '', nth: 'all', sort: 'newest' });
  await svc.renewals({ page: 1, limit: 30, q: 'ravi', nth: '4plus', sort: 'amount' });
  assert.deepStrictEqual(asked, { offset: 0, limit: 30, q: 'ravi', nth: '4plus', sort: 'amount' });
  assert.strictEqual(r.total, 41);
  assert.deepStrictEqual(r.items[0], { id: 'p1', paidAt: at, amount: 14900, nth: 2, months: 1, member: { id: 'u1', name: 'Ravi', phone: '+911111111111' } });
  assert.strictEqual(r.items[1].months, null);
  assert.strictEqual((await createAdminStatsService({ repo: { async renewals() { return []; } } }).renewals({ page: 1, limit: 30 })).total, 0);
});

test('monthly derives renewed and churn % from settled plans', async () => {
  const row = {
    start: new Date('2026-10-15T00:00:00Z'), end: new Date('2026-11-15T00:00:00Z'),
    newPayers: 16, payers: 20, planPaise: 298000, dayPassPaise: 9800, btFeePaise: 1500, plansEnded: 10, churned: 2, pending: 2, activeEnd: 18,
  };
  const empty = { ...row, plansEnded: 1, churned: 0, pending: 1 };
  const svc = createAdminStatsService({ repo: { async monthly() { return [row, empty]; } } });
  const [a, b] = (await svc.monthly()).months;
  assert.deepStrictEqual(a, {
    start: '2026-10-15', end: '2026-11-15', newPayers: 16, renewed: 4, payers: 20,
    planRevenue: 2980, dayPassRevenue: 98, btFeeRevenue: 15, revenue: 3093,
    plansEnded: 10, churned: 2, pending: 2, churnRate: 25, activeEnd: 18,
  });
  assert.strictEqual(b.churnRate, null); // nothing settled yet
});

test('renewalCalendar + renewalDay count a due day and list who has not renewed first', async () => {
  const pay = (uid, at) => ({ uid, amount: 14900, at: new Date(at), expiresAt: null });
  let asked;
  const svc = createAdminStatsService({ repo: {
    async capturedPayments() {
      return [pay('u1', '2026-11-10T06:00:00Z'), pay('u2', '2026-11-10T07:00:00Z'), pay('u1', '2026-12-08T06:00:00Z')];
    },
    async membersByIds(ids) { asked = ids; return ids.map((id) => ({ id, name: id, phone: '+911111111111' })); },
  } });
  const cal = await svc.renewalCalendar({ month: '2026-12' });
  assert.deepStrictEqual(cal.days.filter((d) => d.due), [{ day: '2026-12-10', due: 2, renewed: 1 }]);
  const day = await svc.renewalDay({ date: '2026-12-10' });
  assert.deepStrictEqual(day.drivers.map((d) => [d.member.id, Boolean(d.renewedAt)]), [['u2', false], ['u1', true]]);
  assert.strictEqual(asked.length, 2);
});
