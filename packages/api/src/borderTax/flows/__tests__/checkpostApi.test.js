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
  assert.strictEqual(seen.length, 2);
});
