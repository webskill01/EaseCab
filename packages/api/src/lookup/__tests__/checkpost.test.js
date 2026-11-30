'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { createCheckpost, createProxiedCheckpost, toDates } = require('../checkpost');
const { encrypt, RES_KEY } = require('../checkpostCipher');
const FIXTURE = require('./fixtures/checkpost-vahandtls.json');

/** fetch stub: replies[path] is an array of bodies consumed in order. */
function fakeFetch(replies) {
  const calls = [];
  const fn = async (url) => {
    const path = url.split('reportServiceApi/')[1];
    calls.push(path);
    const body = replies[path].shift();
    return { status: 200, text: async () => encrypt(body, RES_KEY) };
  };
  fn.calls = calls;
  return fn;
}
const IMG = { imageData: 'iVBORw0KGgo=', turn: 1 };

test('toDates maps fields to IST dates and drops PII', () => {
  const out = toDates(FIXTURE);
  assert.deepStrictEqual(out.dates, { ins: '2026-12-28', fit: '2027-02-21', puc: '2027-01-31', tax: '2026-12-31', pmt: '2030-07-09' });
  assert.strictEqual(out.regnDate, '2022-05-31');
  assert.strictEqual(out.category, 'LPV');
  assert.ok(!JSON.stringify(out).includes('ownerName'));
});

test('lookup: OCR short read refetches captcha, then succeeds', async () => {
  const fetch = fakeFetch({ 'report/gencode': [IMG, IMG], 'rpt/VahanDtls': [FIXTURE] });
  const reads = ['abc', 'abc123'];
  const cp = createCheckpost({ fetch, readCaptcha: async () => reads.shift() });
  const r = await cp.lookup('PB01C9079');
  assert.strictEqual(r.status, 'ok');
  assert.strictEqual(r.dates.ins, '2026-12-28');
  assert.deepStrictEqual(fetch.calls, ['report/gencode', 'report/gencode', 'rpt/VahanDtls']);
});

test('lookup: no captcha image → blocked, stops', async () => {
  const fetch = fakeFetch({ 'report/gencode': [{ message: 'Too many requests' }] });
  const r = await createCheckpost({ fetch, readCaptcha: async () => 'abc123' }).lookup('PB01C9079');
  assert.strictEqual(r.status, 'blocked');
});

test('lookup: 4 wrong captchas → captcha_failed', async () => {
  const bad = { status: 'Failure', message: 'Invalid Captcha' };
  const fetch = fakeFetch({ 'report/gencode': [IMG, IMG, IMG, IMG], 'rpt/VahanDtls': [bad, bad, bad, bad] });
  const r = await createCheckpost({ fetch, readCaptcha: async () => 'abc123' }).lookup('PB01C9079');
  assert.strictEqual(r.status, 'captcha_failed');
});

test('lookup: portal says record not found → not_found', async () => {
  const fetch = fakeFetch({ 'report/gencode': [IMG], 'rpt/VahanDtls': [{ status: 'Failure', message: 'Record Not Found' }] });
  const r = await createCheckpost({ fetch, readCaptcha: async () => 'abc123' }).lookup('PB01C9079');
  assert.strictEqual(r.status, 'not_found');
});

test('proxied: each lookup gets a fresh sid, its calls share one fetch', async () => {
  const sids = [];
  const fetchFor = (url, job) => { sids.push(job.sid); assert.strictEqual(url, 'http://u:p@proxy:1'); return fakeFetch({ 'report/gencode': [IMG], 'rpt/VahanDtls': [FIXTURE] }); };
  const cp = createProxiedCheckpost({ proxyUrl: 'http://u:p@proxy:1', readCaptcha: async () => 'abc123', fetchFor });
  assert.strictEqual((await cp.lookup('PB01C9079')).status, 'ok');
  assert.strictEqual((await cp.lookup('PB01C9079')).status, 'ok');
  assert.strictEqual(sids.length, 2);
  assert.notStrictEqual(sids[0], sids[1]);
});
