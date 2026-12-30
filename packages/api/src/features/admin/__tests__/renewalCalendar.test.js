'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { paidWindows, monthDays, dayFormatter } = require('../renewalCalendar');

const OPTS = { planDays: { 14900: 30, 39900: 90 }, fallbackDays: 30 };
const dayOf = dayFormatter('Asia/Kolkata');
const pay = (uid, at, extra = {}) => ({ uid, amount: 14900, at: new Date(at), ...extra });
const on = (days, d) => days.find((x) => x.day === d);

test('a renewal counts on the day the plan was due, whether paid early or late', () => {
  const w = paidWindows([
    pay('early', '2026-11-10T06:00:00Z'), pay('late', '2026-11-10T06:00:00Z'), pay('gone', '2026-11-10T06:00:00Z'),
    pay('early', '2026-12-05T06:00:00Z'), //  5 days early: next plan stacks → due 9 Jan
    pay('late', '2026-12-20T06:00:00Z'), //  10 days late: next plan starts then → due 19 Jan
  ], OPTS);
  const dec = monthDays(w, { month: '2026-12', dayOf });
  assert.strictEqual(dec.length, 31);
  assert.deepStrictEqual(on(dec, '2026-12-10'), { day: '2026-12-10', due: 3, renewed: 2 });
  assert.strictEqual(dec.reduce((a, d) => a + d.due, 0), 3);
  const jan = monthDays(w, { month: '2027-01', dayOf });
  assert.deepStrictEqual(jan.filter((d) => d.due).map((d) => [d.day, d.due, d.renewed]), [['2027-01-09', 1, 0], ['2027-01-19', 1, 0]]);
});

test('days are IST and the current plan uses a later app expiry (bonus days), never an earlier one', () => {
  const w = paidWindows([
    pay('ist', '2026-11-10T20:00:00Z'), // ends 10 Dec 20:00 UTC = 11 Dec IST
    pay('bonus', '2026-11-10T06:00:00Z', { expiresAt: new Date('2027-01-09T06:00:00Z') }),
    pay('short', '2026-11-10T06:00:00Z', { expiresAt: new Date('2026-12-01T06:00:00Z') }),
  ], OPTS);
  assert.deepStrictEqual(w.map((x) => dayOf(x.endsAt)), ['2026-12-11', '2027-01-09', '2026-12-10']);
  assert.ok(!('appExpiry' in w[0]));
});

test('a February has 28 days', () => {
  assert.strictEqual(monthDays([], { month: '2027-02', dayOf }).length, 28);
});
