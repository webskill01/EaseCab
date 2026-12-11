'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { createChallansService } = require('../challans.service');

const NOW = new Date('2026-11-30T10:00:00Z');
const V = { id: 'v1', regnNo: 'PB01C9079', regnDate: '2022-05-31', challanStatus: 'ok', challanCheckedAt: new Date(NOW - 3600e3) };
const row = (o) => ({ id: o.challanNo, vehicleId: 'v1', issuedOn: '2026-11-20', state: 'Punjab', amount: 500, offence: null, section: null, location: null, photoKeys: [], ...o });

function setup({ rows = [], vehicle = V, watchers = 1, tries = 1 } = {}) {
  const calls = { put: [], del: [], saved: null, queued: [], dropped: [], check: [] };
  const repo = {
    calls,
    async listForUser() { return [{ ...vehicle, challans: rows }]; },
    async findForUser(_u, id) { return id === 'v1' ? { ...vehicle, challans: rows } : null; },
    async listByVehicle() { return rows; },
    async saveChallans(_vehicleId, list) { calls.saved = list; return list.map((c) => ({ ...c, id: c.challanNo })); },
    async setPhotos(id, keys) { calls.put.push([id, keys]); },
    async deleteChallans(ids) { calls.dropped.push(...ids); },
    async setCheck(id, s) { calls.check.push([id, s]); },
    async queue(id, at) { calls.queued.push([id, at]); },
    async watchers() { return watchers; },
  };
  const r2 = { putObject: async ({ key }) => calls.put.push(key), deleteObject: async ({ key }) => calls.del.push(key), presignGet: async ({ key }) => `https://r2/${key}` };
  const svc = createChallansService({ repo, r2, incr: async (key, sec) => { calls.incr = [key, sec]; return tries; } });
  return { svc, calls };
}

test('apply ok: saves rows, uploads pending photos, drops photos of no-longer-pending', async () => {
  const old = row({ challanNo: 'A1', status: 'Pending', photoKeys: ['challans/v1/A1-0.jpg'] });
  const { svc, calls } = setup({ rows: [old] });
  await svc.applyCheck(V, { status: 'ok', challans: [
    { challanNo: 'A1', status: 'Disposed', photos: [] },
    { challanNo: 'B2', status: 'Pending', photos: ['aGk='] },
  ] }, NOW);
  assert.deepStrictEqual(calls.saved.map((c) => c.challanNo), ['A1', 'B2']);
  assert.ok(!('photos' in calls.saved[0]));
  assert.deepStrictEqual(calls.del, ['challans/v1/A1-0.jpg']);
  assert.ok(calls.put.includes('challans/v1/B2-0.jpg'));
  assert.deepStrictEqual(calls.check.at(-1), ['v1', { challanStatus: 'ok', challanCheckedAt: NOW, challanNextAt: null }]);
});

test('apply ok: a challan gone from the portal is deleted with its photos', async () => {
  const { svc, calls } = setup({ rows: [row({ challanNo: 'A1', status: 'Pending', photoKeys: ['k1'] })] });
  await svc.applyCheck(V, { status: 'ok', challans: [] }, NOW);
  assert.deepStrictEqual(calls.dropped, ['A1']);
  assert.deepStrictEqual(calls.del, ['k1']);
});

test('apply failure keeps old rows, marks failed, retries itself 30 min / 1 h / 2 h', async () => {
  for (const [tries, min] of [[1, 30], [2, 60], [3, 120]]) {
    const { svc, calls } = setup({ tries });
    await svc.applyCheck(V, { status: 'captcha_failed' }, NOW);
    assert.strictEqual(calls.saved, null);
    assert.deepStrictEqual(calls.incr, [['challans', 'retry', 'v1'], 6 * 3600]);
    assert.deepStrictEqual(calls.check[0], ['v1', { challanStatus: 'failed', challanNextAt: new Date(NOW.getTime() + min * 60000) }]);
  }
});

test('apply failure after 3 retries keeps retrying in the background every 6 h', async () => {
  const { svc, calls } = setup({ tries: 4 });
  await svc.applyCheck(V, { status: 'blocked' }, NOW);
  assert.deepStrictEqual(calls.check[0], ['v1', { challanStatus: 'failed', challanNextAt: new Date(NOW.getTime() + 6 * 3600e3) }]);
});

test('opening the screen never re-queues a failed check', async () => {
  const { svc, calls } = setup({ vehicle: { ...V, challanStatus: 'failed', challanCheckedAt: null } });
  const [v] = await svc.list('u1', NOW);
  assert.strictEqual(v.checkStatus, 'failed');
  assert.deepStrictEqual(calls.queued, []);
});

test('list re-queues results older than 6 h', async () => {
  const stale = { ...V, challanCheckedAt: new Date(NOW - 7 * 3600e3) };
  const { svc, calls } = setup({ vehicle: stale });
  const [v] = await svc.list('u1', NOW);
  assert.strictEqual(v.checkStatus, 'queued');
  assert.deepStrictEqual(calls.queued, [['v1', NOW]]);
});

test('get presigns photos and sums pending', async () => {
  const { svc } = setup({ rows: [row({ challanNo: 'A1', status: 'Pending', amount: 1500, photoKeys: ['k1'] }), row({ challanNo: 'B2', status: 'Disposed', amount: 500 })] });
  const v = await svc.get('u1', 'v1', NOW);
  assert.strictEqual(v.pendingAmount, 1500);
  assert.strictEqual(v.pendingCount, 1);
  assert.deepStrictEqual(v.challans[0].photos, ['https://r2/k1']);
  assert.strictEqual(v.challans[0].pending, true);
});

test('dropIfUnwatched deletes everything only when no one has Challan on', async () => {
  const kept = setup({ rows: [row({ challanNo: 'A1', status: 'Pending', photoKeys: ['k1'] })], watchers: 1 });
  await kept.svc.dropIfUnwatched('v1');
  assert.deepStrictEqual(kept.calls.dropped, []);
  const gone = setup({ rows: [row({ challanNo: 'A1', status: 'Pending', photoKeys: ['k1'] })], watchers: 0 });
  await gone.svc.dropIfUnwatched('v1');
  assert.deepStrictEqual(gone.calls.dropped, ['A1']);
  assert.deepStrictEqual(gone.calls.del, ['k1']);
});
