'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { buildLookupApp } = require('../app');

const SECRET = 's'.repeat(32);
const deps = (over = {}) => ({
  secret: SECRET,
  gapMs: 0,
  checkpost: { lookup: async () => ({ status: 'ok', dates: { ins: '2026-12-28' }, regnDate: '2022-05-31' }) },
  chassis: { check: async () => ({ match: true, taxUpto: null, fitUpto: null, regnDate: '2022-05-31' }) },
  echallan: { check: async (b) => ({ status: 'ok', challans: [], got: b }) },
  ...over,
});

test('rejects missing / wrong secret', async () => {
  const app = buildLookupApp(deps());
  await request(app).post('/checkpost').send({ regnNo: 'PB01C9079' }).expect(401);
  await request(app).post('/checkpost').set('x-lookup-secret', 'nope').send({ regnNo: 'PB01C9079' }).expect(401);
});

test('checkpost returns dates', async () => {
  const res = await request(buildLookupApp(deps())).post('/checkpost').set('x-lookup-secret', SECRET).send({ regnNo: 'PB01C9079' }).expect(200);
  assert.strictEqual(res.body.dates.ins, '2026-12-28');
});

test('validates body', async () => {
  await request(buildLookupApp(deps())).post('/chassis').set('x-lookup-secret', SECRET).send({ regnNo: 'PB01C9079', chassis5: '1' }).expect(400);
});

test('checkpost calls are serialised (never two at once)', async () => {
  let live = 0; let peak = 0;
  const checkpost = { lookup: async () => { live += 1; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 20)); live -= 1; return { status: 'ok', dates: {} }; } };
  const app = buildLookupApp(deps({ checkpost }));
  await Promise.all([1, 2, 3].map(() => request(app).post('/checkpost').set('x-lookup-secret', SECRET).send({ regnNo: 'PB01C9079' })));
  assert.strictEqual(peak, 1);
});

test('portal throw → 502 with no detail', async () => {
  const chassis = { check: async () => { throw new Error('vahan: no redirect'); } };
  const res = await request(buildLookupApp(deps({ chassis }))).post('/chassis').set('x-lookup-secret', SECRET).send({ regnNo: 'PB01C9079', chassis5: '20897' }).expect(502);
  assert.deepStrictEqual(res.body, { error: 'portal_error' });
});

test('challan: validates, passes skip list, returns result', async () => {
  const app = buildLookupApp(deps());
  await request(app).post('/challan').set('x-lookup-secret', SECRET).send({ regnNo: 'PB01C9079', regnDate: 'x' }).expect(400);
  const res = await request(app).post('/challan').set('x-lookup-secret', SECRET).send({ regnNo: 'PB01C9079', regnDate: '2022-05-31', skipPhotos: ['A1'] }).expect(200);
  assert.deepStrictEqual(res.body.got, { regnNo: 'PB01C9079', regnDate: '2022-05-31', skipPhotos: ['A1'] });
});

test('challan: a full skip list (200 challan nos) fits the body limit', async () => {
  const skipPhotos = Array.from({ length: 200 }, (_, i) => `HP${String(i).padStart(19, '0')}`);
  await request(buildLookupApp(deps())).post('/challan').set('x-lookup-secret', SECRET).send({ regnNo: 'PB01C9079', regnDate: '2022-05-31', skipPhotos }).expect(200);
});

test('challan runs one browser at a time, separate from checkpost', async () => {
  let live = 0; let peak = 0;
  const echallan = { check: async () => { live += 1; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 20)); live -= 1; return { status: 'ok', challans: [] }; } };
  const app = buildLookupApp(deps({ echallan }));
  await Promise.all([1, 2, 3].map(() => request(app).post('/challan').set('x-lookup-secret', SECRET).send({ regnNo: 'PB01C9079', regnDate: '2022-05-31' })));
  assert.strictEqual(peak, 1);
});

test('CH plate skips Checkpost and goes to the Vahan fallback with chassis5', async () => {
  const seen = [];
  const vahan = { lookup: async (r, c) => { seen.push([r, c]); return { status: 'ok', source: 'vahan_tax', dates: { tax: '2027-03-31' } }; } };
  const checkpost = { lookup: async () => assert.fail('CH must not hit Checkpost') };
  const res = await request(buildLookupApp(deps({ vahan, checkpost }))).post('/checkpost').set('x-lookup-secret', SECRET).send({ regnNo: 'CH01CE7100', chassis5: 'ab123' }).expect(200);
  assert.strictEqual(res.body.source, 'vahan_tax');
  assert.deepStrictEqual(seen, [['CH01CE7100', 'AB123']]);
});

test('challan: eChallan throws once → one retry, then the answer', async () => {
  let n = 0;
  const echallan = { check: async () => { n += 1; if (n === 1) throw new Error('echallan no answer'); return { status: 'ok', challans: [] }; } };
  const app = buildLookupApp(deps({ echallan, logger: { error() {} } }));
  await request(app).post('/challan').set('x-lookup-secret', SECRET).send({ regnNo: 'CH01CE7100', regnDate: '2021-06-21' }).expect(200);
  assert.strictEqual(n, 2);
});
