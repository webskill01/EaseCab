'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { summarizeRenewals } = require('../renewalSummary');

const DAY = 86_400_000;
const NOW = new Date('2026-12-31T00:00:00Z');
const ago = (d) => new Date(NOW.getTime() - d * DAY);
const OPTS = { now: NOW, graceDays: 7, planDays: { 14900: 30, 39900: 90 }, fallbackDays: 30 };
const pay = (uid, daysAgo, amount = 14900) => ({ uid, amount, at: ago(daysAgo) });

test('splits drivers into running / deciding / left and rates only settled plans', () => {
  const s = summarizeRenewals([
    pay('left', 50), //            ended 20d ago, never paid again → left
    pay('late', 50), pay('late', 15), // ended 20d ago, renewed 5d late → running
    pay('early', 40), pay('early', 12), // renewed 2d before expiry; 2nd plan stacks → running
    pay('deciding', 33), //        ended 3d ago → deciding, not churn yet
    pay('new', 5, 39900), //       3-month plan → running, nothing settled
  ].sort((a, b) => a.at - b.at), OPTS);

  assert.deepStrictEqual(s.drivers, { paid: 5, running: 3, deciding: 1, left: 1 });
  assert.deepStrictEqual(s.plans, { settled: 3, renewed: 2, left: 1 });
  assert.strictEqual(s.renewalRate, 66.7);
  assert.strictEqual(s.churnRate, 33.3);
  const timing = Object.fromEntries(s.timing.map((t) => [t.key, t.count]));
  assert.deepStrictEqual(timing, { before: 1, d1: 0, d3: 0, d7: 1, late: 0 });
});

test('no settled plans yet → null rates', () => {
  const s = summarizeRenewals([pay('a', 2)], OPTS);
  assert.strictEqual(s.renewalRate, null);
  assert.strictEqual(s.churnRate, null);
  assert.deepStrictEqual(s.drivers, { paid: 1, running: 1, deciding: 0, left: 0 });
});
