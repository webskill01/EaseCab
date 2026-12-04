'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { createBorderTaxEstimateService, agreedAmount } = require('../borderTaxEstimate.service');

const q = (taxPaise, days = 1) => ({ taxPaise, taxFrom: new Date(0), taxUpto: new Date(days * 86_400_000 - 60_000) });

test('agreedAmount: ≥3 quotes and ≥90% on one amount, else null', () => {
  assert.strictEqual(agreedAmount([10000, 10000]), null);
  assert.strictEqual(agreedAmount(Array(9).fill(23000).concat(54500)), 23000);
  assert.strictEqual(agreedAmount([23000, 23000, 54500]), null);
});

test('estimate: days filtered for day mode, cached (misses too)', async () => {
  const cache = {};
  let reads = 0;
  const repo = {
    async getEstimate(c) { return c in cache ? cache[c] : undefined; },
    async setEstimate(c, v) { cache[c] = v; },
    async recentQuotes() { reads += 1; return [q(23000), q(23000), q(23000), q(44000, 2)]; },
  };
  const svc = createBorderTaxEstimateService({ repo });
  assert.deepStrictEqual(await svc.estimate({ stateCd: 'HP', seats: '4+1', taxMode: '1', days: 1 }), { taxPaise: 23000 });
  assert.deepStrictEqual(await svc.estimate({ stateCd: 'HP', seats: '4+1', taxMode: '1', days: 2 }), { taxPaise: null });
  await svc.estimate({ stateCd: 'HP', seats: '4+1', taxMode: '1', days: 2 });
  assert.strictEqual(reads, 2);
});
