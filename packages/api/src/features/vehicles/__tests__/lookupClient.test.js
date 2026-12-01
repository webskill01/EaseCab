'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { createLookupClient, NodeDownError } = require('../lookupClient');

test('round-robins nodes and sends the secret', async () => {
  const seen = [];
  const fetch = async (url, opt) => { seen.push([url, opt.headers['x-lookup-secret']]); return { ok: true, status: 200, json: async () => ({ status: 'ok', dates: {} }) }; };
  const c = createLookupClient({ nodes: ['http://a:4100', 'http://b:4100'], secret: 'k', fetch });
  await c.checkpost('PB01C9079', 0);
  await c.checkpost('PB01C9079', 1);
  assert.deepStrictEqual(seen.map((s) => s[0]), ['http://a:4100/checkpost', 'http://b:4100/checkpost']);
  assert.strictEqual(seen[0][1], 'k');
});

test('network failure → NodeDownError (caller retries later, never falls back)', async () => {
  const fetch = async () => { throw new TypeError('fetch failed'); };
  const c = createLookupClient({ nodes: ['http://a:4100'], secret: 'k', fetch });
  await assert.rejects(c.chassis('PB01C9079', '20897'), NodeDownError);
});

test('stub mode returns plausible dates without network', async () => {
  const c = createLookupClient({ stub: true });
  const r = await c.checkpost('PB01C9079', 0);
  assert.strictEqual(r.status, 'ok');
  assert.match(r.dates.ins, /^\d{4}-\d{2}-\d{2}$/);
  assert.strictEqual((await c.chassis('PB01C9079', '20897')).match, true);
});

test('challan: posts regn + date + skip list with the long timeout', async () => {
  let seen;
  const fetch = async (url, init) => { seen = { url, body: JSON.parse(init.body) }; return { ok: true, status: 200, json: async () => ({ status: 'ok', challans: [] }) }; };
  const c = createLookupClient({ nodes: ['http://n1'], secret: 's', fetch });
  assert.deepStrictEqual(await c.challan('PB01C9079', '2022-05-31', ['A1']), { status: 'ok', challans: [] });
  assert.deepStrictEqual(seen, { url: 'http://n1/challan', body: { regnNo: 'PB01C9079', regnDate: '2022-05-31', skipPhotos: ['A1'] } });
});

test('challan stub: one pending + one disposed, no photos', async () => {
  const r = await createLookupClient({ stub: true }).challan('PB01C9079', '2022-05-31', []);
  assert.deepStrictEqual(r.challans.map((c) => c.status), ['Pending', 'Disposed']);
});

test('checkpost sends chassis5 only when stored', async () => {
  const bodies = [];
  const fetch = async (_u, opt) => { bodies.push(JSON.parse(opt.body)); return { ok: true, status: 200, json: async () => ({ status: 'ok', dates: {} }) }; };
  const c = createLookupClient({ nodes: ['http://a:4100'], secret: 'k', fetch });
  await c.checkpost('CH01CE7100', 0, 'AB123');
  await c.checkpost('PB01C9079', 0, null);
  assert.deepStrictEqual(bodies, [{ regnNo: 'CH01CE7100', chassis5: 'AB123' }, { regnNo: 'PB01C9079' }]);
});
