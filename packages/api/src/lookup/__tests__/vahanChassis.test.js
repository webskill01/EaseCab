'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { createVahanChassis, parseTaxResult } = require('../vahanChassis');

const fx = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');

test('match: regn date + tax upto present', () => {
  const r = parseTaxResult(fx('vahan-tax-ok.xml'));
  assert.strictEqual(r.match, true);
  assert.match(r.taxUpto, /^\d{4}-\d{2}-\d{2}$/);
});

test('mismatch: no regn date in reply', () => {
  assert.strictEqual(parseTaxResult(fx('vahan-tax-mismatch.xml')).match, false);
});

/** Portal stand-in: each step is an Error to throw or an HTML body. Records method + body of every call. */
function portal(steps) {
  const calls = [];
  const fetch = async (url, { method = 'GET', body } = {}) => {
    calls.push({ method, body: String(body || '') });
    const step = steps[calls.length - 1] ?? steps.at(-1);
    if (step instanceof Error) throw step;
    return new Response(step);
  };
  return { calls, fetch };
}
const dropped = () => Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
const logger = { warn() {} };
const TERMS = '<input id="j_idt1_input" name="j_idt1_input" type="checkbox">';

test('home page drops once → opened once more, vehicle sent only after that', async () => {
  const p = portal([dropped(), TERMS, '<x/>']);
  await assert.rejects(createVahanChassis({ fetch: p.fetch, logger, retryMs: 0 }).check('PB01C9079', '20897'), /no info-dialog/);
  assert.deepStrictEqual(p.calls.map((c) => c.method), ['GET', 'GET', 'POST', 'POST']);
  assert.ok(p.calls.slice(0, 2).every((c) => !c.body));
});

test('home page keeps dropping → gives up after the second try', async () => {
  const p = portal([dropped()]);
  await assert.rejects(createVahanChassis({ fetch: p.fetch, logger, retryMs: 0 }).check('PB01C9079', '20897'), /fetch failed/);
  assert.strictEqual(p.calls.length, 2);
});

test('timeout on the home page, or a drop after the vehicle is sent → never repeated', async () => {
  const slow = portal([new Error('The operation was aborted due to timeout')]);
  await assert.rejects(createVahanChassis({ fetch: slow.fetch, logger, retryMs: 0 }).check('PB01C9079', '20897'), /timeout/);
  assert.strictEqual(slow.calls.length, 1);
  const late = portal([TERMS, dropped()]);
  await assert.rejects(createVahanChassis({ fetch: late.fetch, logger, retryMs: 0 }).check('PB01C9079', '20897'), /fetch failed/);
  assert.strictEqual(late.calls.length, 2);
});
