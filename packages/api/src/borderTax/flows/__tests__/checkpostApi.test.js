'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { API, createApi } = require('../checkpostApi');

test('a hung quote call fails after 12s naming the call; Pay Online keeps 30s', async () => {
  const seen = [];
  const fetch = async (url, init) => {
    seen.push(init.signal);
    throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
  };
  const { call } = createApi({ fetch });
  await assert.rejects(call(API.ADMIN, 'urlConfigDetails'), /urlConfigDetails no answer in 12s/);
  await assert.rejects(call(API.PAYMENT, 'submitTaxPaymentDetails1', {}), /submitTaxPaymentDetails1 no answer in 30s/);
  assert.strictEqual(seen.length, 3); // urlConfigDetails asked twice, Pay Online once
  await assert.rejects(call(API.ADMIN, 'taxSlab/getStateWise', {}), (e) => e.slabsHung && /no answer in 90s/.test(e.message)); // HP 31 Dec: 23-48s
  assert.strictEqual(seen.length, 4); // the slow list is waited for, not asked twice
});

test('a hung read-only call is asked once more and its answer used; VahanDtls never twice', async () => {
  let n = 0;
  const hang = () => { throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }); };
  const { call } = createApi({ fetch: async () => (++n === 1 ? hang() : { ok: true, text: async () => '"success"' }) });
  assert.strictEqual(await call(API.ADMIN, 'getAll/districts', 'HR', { plain: true }), 'success');
  assert.strictEqual(n, 2);
  let v = 0;
  const api = createApi({ fetch: async () => { v += 1; return hang(); } });
  await assert.rejects(api.call(API.REPORT, 'rpt/VahanDtls', {}), /VahanDtls no answer/);
  assert.strictEqual(v, 1);
});
