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

test('lookup: HR plate is sent with stateCd PB (portal refuses same-state)', async () => {
  const { decrypt, REQ_KEY } = require('../checkpostCipher');
  const sent = [];
  const fetch = async (url, opts) => {
    sent.push(decrypt(opts.body, REQ_KEY));
    const body = url.includes('gencode') ? IMG : FIXTURE;
    return { status: 200, text: async () => encrypt(body, RES_KEY) };
  };
  const cp = createCheckpost({ fetch, readCaptcha: async () => 'abc123' });
  await cp.lookup('HR55BA2083');
  await cp.lookup('PB01C9079');
  assert.deepStrictEqual(sent.filter((b) => b.token).map((b) => b.stateCd), ['PB', 'HR']);
});

test('lookup: portal status Failed → blocked, no more captchas', async () => {
  const fetch = fakeFetch({ 'report/gencode': [IMG], 'rpt/VahanDtls': [{ status: 'Failed', aitpStatusDesc: 'We are unable to get the details of this vehicle..' }] });
  const r = await createCheckpost({ fetch, readCaptcha: async () => 'abc123' }).lookup('CH01CE7100');
  assert.strictEqual(r.status, 'blocked');
  assert.strictEqual(fetch.calls.length, 2);
});

test('proxied: dead proxy exit (fetch failed) retries on a fresh sid, gives up after PROXY_TRIES', async () => {
  const dead = async () => { throw new TypeError('fetch failed'); };
  let n = 0;
  const flaky = createProxiedCheckpost({ readCaptcha: async () => 'abc123', fetchFor: () => (++n < 3 ? dead : fakeFetch({ 'report/gencode': [IMG], 'rpt/VahanDtls': [FIXTURE] })) });
  assert.strictEqual((await flaky.lookup('PB01C9079')).status, 'ok');
  assert.strictEqual(n, 3);
  const allDead = createProxiedCheckpost({ readCaptcha: async () => 'abc123', fetchFor: () => dead });
  await assert.rejects(allDead.lookup('PB01C9079'), /fetch failed/);
});
