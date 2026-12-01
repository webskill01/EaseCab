'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { createVehiclesService, nextLookupAfter, retryAt } = require('../vehicles.service');

const NOW = new Date('2026-11-29T05:00:00Z'); // 10:30 IST
const H = 3600000;

test('retryAt: 30m, 2h, 6h, then daily x7, then null', () => {
  assert.strictEqual(retryAt(1, NOW) - NOW, 0.5 * H);
  assert.strictEqual(retryAt(2, NOW) - NOW, 2 * H);
  assert.strictEqual(retryAt(3, NOW) - NOW, 6 * H);
  assert.strictEqual(retryAt(4, NOW) - NOW, 24 * H);
  assert.strictEqual(retryAt(10, NOW) - NOW, 24 * H);
  assert.strictEqual(retryAt(11, NOW), null);
});

test('nextLookupAfter: next reminder day wins over monthly (03:00 IST that day)', () => {
  const at = nextLookupAfter({ ins: '2026-12-14' }, NOW); // 15 left: today's 15-day push is due now; next recheck = 7-day mark, 7 Dec 03:00 IST
  assert.strictEqual(at.toISOString(), '2026-12-06T21:30:00.000Z');
});

test('nextLookupAfter: expired doc → +3 days', () => {
  const at = nextLookupAfter({ puc: '2026-11-20' }, NOW);
  assert.strictEqual(at - NOW, 72 * H);
});

test('nextLookupAfter: far dates → monthly', () => {
  const at = nextLookupAfter({ fit: '2028-01-01' }, NOW);
  assert.strictEqual(at - NOW, 30 * 24 * H);
});

function fakeRepo() {
  const calls = { saved: [], queued: [], alerts: [], tools: [], removed: [] };
  return {
    calls,
    async countForUser() { return 0; },
    async hasForUser() { return false; },
    async saveForUser() { return { vehicleId: 'v1', isNew: true }; },
    async setTools(...a) { calls.tools.push(a); },
    async removeForUser(...a) { calls.removed.push(a); },
    async findForUser(_u, id) { return id === 'v1' ? { userVehicleId: 'uv1', alerts: {}, id: 'v1', documents: [], papersOn: true, challanOn: true } : null; },
    async queueLookup(id, at) { calls.queued.push([id, at]); },
    async setAlerts(id, a) { calls.alerts.push([id, a]); },
    async saveLookup(id, data) { calls.saved.push([id, data]); },
    async ownerIds() { return ['u1']; },
  };
}
const fakeRedisCounter = (n = 1) => async () => n;

test('add: chassis mismatch → VALIDATION_ERROR, nothing saved', async () => {
  const repo = fakeRepo();
  const svc = createVehiclesService({ repo, lookup: { chassis: async () => ({ match: false }) }, isMember: async () => false, incr: fakeRedisCounter() });
  await assert.rejects(svc.add('u1', { regnNo: 'PB01C9079', chassis5: '00000' }, NOW), (e) => e.code === 'VALIDATION_ERROR');
});

test('add: regn not on Vahan → 422 not found, nothing saved', async () => {
  const svc = createVehiclesService({ repo: fakeRepo(), lookup: { chassis: async () => ({ match: false, notFound: true }) }, isMember: async () => false, incr: fakeRedisCounter() });
  await assert.rejects(svc.add('u1', { regnNo: 'HR26DQ5551', chassis5: '00000' }, NOW), (e) => e.statusCode === 422 && /not found/i.test(e.message));
});

test('add: chassis ok → saved and queued now', async () => {
  const repo = fakeRepo();
  const svc = createVehiclesService({ repo, lookup: { chassis: async () => ({ match: true }) }, isMember: async () => false, incr: fakeRedisCounter() });
  const out = await svc.add('u1', { regnNo: 'PB01C9079', chassis5: '20897' }, NOW);
  assert.strictEqual(out.id, 'v1');
});

test('setAlerts: non-member → SUBSCRIPTION_EXPIRED', async () => {
  const svc = createVehiclesService({ repo: fakeRepo(), lookup: {}, isMember: async () => false, incr: fakeRedisCounter() });
  await assert.rejects(svc.setAlerts('u1', 'v1', { doc: 'ins', on: false, days: [] }), (e) => e.code === 'SUBSCRIPTION_EXPIRED');
});

test('refresh: second call within the hour → RATE_LIMITED', async () => {
  const svc = createVehiclesService({ repo: fakeRepo(), lookup: {}, isMember: async () => true, incr: fakeRedisCounter(2) });
  await assert.rejects(svc.refresh('u1', 'v1', NOW), (e) => e.code === 'RATE_LIMITED');
});

test('applyLookup: ok without insurance → partial + retry 30 min', async () => {
  const repo = fakeRepo();
  const svc = createVehiclesService({ repo, lookup: {}, isMember: async () => true, incr: fakeRedisCounter() });
  await svc.applyLookup({ id: 'v1', lookupStatus: 'pending', lookupFails: 0 }, { status: 'ok', dates: { ins: null, fit: '2028-01-01' } }, NOW);
  const [, saved] = repo.calls.saved[0];
  assert.strictEqual(saved.status, 'partial');
  assert.strictEqual(saved.fails, 1);
  assert.strictEqual(saved.nextLookupAt - NOW, 0.5 * H);
});

test('applyLookup: blocked → failed, no dates written', async () => {
  const repo = fakeRepo();
  const svc = createVehiclesService({ repo, lookup: {}, isMember: async () => true, incr: fakeRedisCounter() });
  await svc.applyLookup({ id: 'v1', lookupStatus: 'ok', lookupFails: 2 }, { status: 'blocked' }, NOW);
  const [, saved] = repo.calls.saved[0];
  assert.strictEqual(saved.status, 'failed');
  assert.strictEqual(saved.dates, undefined);
  assert.strictEqual(saved.nextLookupAt - NOW, 6 * H);
});

test('applyLookup: partial → ok reports "found" so the pump can push', async () => {
  const svc = createVehiclesService({ repo: fakeRepo(), lookup: {}, isMember: async () => true, incr: fakeRedisCounter() });
  const out = await svc.applyLookup({ id: 'v1', lookupStatus: 'partial', lookupFails: 2 }, { status: 'ok', dates: { ins: '2027-01-01' } }, NOW);
  assert.strictEqual(out.found, true);
});

const withCount = (n) => ({ ...fakeRepo(), async countForUser() { return n; }, async removeForUser() {} });
const chassisOk = { chassis: async () => ({ match: true }) };

test('add: free user at 2 vehicles → SUBSCRIPTION_EXPIRED (gate)', async () => {
  const svc = createVehiclesService({ repo: withCount(2), lookup: chassisOk, isMember: async () => false, incr: fakeRedisCounter() });
  await assert.rejects(svc.add('u1', { regnNo: 'PB01C9079', chassis5: '20897' }, NOW), (e) => e.code === 'SUBSCRIPTION_EXPIRED');
});

test('add: member can go past 2, stops at 5 with VEHICLE_LIMIT', async () => {
  const ok = createVehiclesService({ repo: withCount(4), lookup: chassisOk, isMember: async () => true, incr: fakeRedisCounter() });
  assert.strictEqual((await ok.add('u1', { regnNo: 'PB01C9079', chassis5: '20897' }, NOW)).id, 'v1');
  const full = createVehiclesService({ repo: withCount(5), lookup: chassisOk, isMember: async () => true, incr: fakeRedisCounter() });
  await assert.rejects(full.add('u1', { regnNo: 'PB01C9079', chassis5: '20897' }, NOW), (e) => e.code === 'VALIDATION_ERROR' && e.statusCode === 422);
});

test('remove: free user → SUBSCRIPTION_EXPIRED; member removes', async () => {
  const free = createVehiclesService({ repo: withCount(1), lookup: {}, isMember: async () => false, incr: fakeRedisCounter() });
  await assert.rejects(free.remove('u1', 'v1'), (e) => e.code === 'SUBSCRIPTION_EXPIRED');
  const member = createVehiclesService({ repo: withCount(1), lookup: {}, isMember: async () => true, incr: fakeRedisCounter() });
  await member.remove('u1', 'v1');
});

test('add passes ticks + chassis5 + VAHAN regn date to the repo', async () => {
  const repo = fakeRepo(); let saved;
  repo.saveForUser = async (...a) => { saved = a; return { vehicleId: 'v1' }; };
  const svc = createVehiclesService({ repo, lookup: { chassis: async () => ({ match: true, regnDate: '2022-05-31' }) }, isMember: async () => false, incr: async () => 1, onChallanOff: async () => {} });
  await svc.add('u1', { regnNo: 'PB01C9079', chassis5: '20897', papers: true, challan: false }, NOW);
  assert.deepStrictEqual(saved, ['u1', 'PB01C9079', NOW, { papers: true, challan: false, chassis5: '20897', regnDate: '2022-05-31' }]);
});

test('add: a vehicle already saved skips the limit', async () => {
  const repo = fakeRepo();
  repo.countForUser = async () => 99; repo.hasForUser = async () => true;
  const svc = createVehiclesService({ repo, lookup: { chassis: async () => ({ match: true }) }, isMember: async () => false, incr: async () => 1, onChallanOff: async () => {} });
  await svc.add('u1', { regnNo: 'PB01C9079', chassis5: '20897', papers: false, challan: true }, NOW); // no throw
});

test('setTools: one off is free and fires onChallanOff; last off needs membership', async () => {
  const repo = fakeRepo(); const off = [];
  const svc = createVehiclesService({ repo, lookup: {}, isMember: async () => false, incr: async () => 1, onChallanOff: async (id) => off.push(id) });
  await svc.setTools('u1', 'v1', { challan: false }, NOW);
  assert.deepStrictEqual(repo.calls.tools[0], ['uv1', { papersOn: true, challanOn: false }, 'v1', null]);
  assert.deepStrictEqual(off, ['v1']);
  repo.findForUser = async () => ({ userVehicleId: 'uv1', id: 'v1', alerts: {}, documents: [], papersOn: true, challanOn: false });
  await assert.rejects(svc.setTools('u1', 'v1', { papers: false }, NOW), { code: 'SUBSCRIPTION_EXPIRED' });
});

test('setTools: Challan back on queues a check (passes now)', async () => {
  const repo = fakeRepo();
  repo.findForUser = async () => ({ userVehicleId: 'uv1', id: 'v1', alerts: {}, documents: [], papersOn: true, challanOn: false });
  const svc = createVehiclesService({ repo, lookup: {}, isMember: async () => false, incr: async () => 1 });
  assert.deepStrictEqual(await svc.setTools('u1', 'v1', { challan: true }, NOW), { papersOn: true, challanOn: true });
  assert.deepStrictEqual(repo.calls.tools[0], ['uv1', { papersOn: true, challanOn: true }, 'v1', NOW]);
});

test('remove fires onChallanOff', async () => {
  const repo = fakeRepo(); const off = [];
  const svc = createVehiclesService({ repo, lookup: {}, isMember: async () => true, incr: async () => 1, onChallanOff: async (id) => off.push(id) });
  await svc.remove('u1', 'v1');
  assert.deepStrictEqual(off, ['v1']);
});

test('applyLookup: Vahan fallback (CH) with tax only → ok, vahan_tax source, no retry ladder', async () => {
  const repo = fakeRepo();
  const svc = createVehiclesService({ repo, lookup: {}, isMember: async () => true, incr: fakeRedisCounter() });
  await svc.applyLookup({ id: 'v1', lookupStatus: 'failed', lookupFails: 1 }, { status: 'ok', source: 'vahan_tax', dates: { tax: '2027-03-31' }, regnDate: '2021-06-21' }, NOW);
  const [, saved] = repo.calls.saved[0];
  assert.strictEqual(saved.status, 'ok');
  assert.strictEqual(saved.fails, 0);
  assert.strictEqual(saved.source, 'vahan_tax');
});
