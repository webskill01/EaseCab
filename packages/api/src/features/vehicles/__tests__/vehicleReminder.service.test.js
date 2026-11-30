'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { createVehicleReminderService, notifyPapersReady } = require('../vehicleReminder.service');

const AT_9_IST = new Date('2026-11-29T03:45:00Z'); // 09:15 IST
const AT_8_IST = new Date('2026-11-29T02:30:00Z'); // 08:00 IST
const FRESH = new Date('2026-11-28T22:00:00Z'); // 03:30 IST today
const STALE = new Date('2026-11-20T00:00:00Z');
const LOOKED_TODAY = new Date('2026-11-29T01:00:00Z'); // 06:30 IST today

function setup({ docs, member = true, claimed = new Set() }) {
  const sent = [];
  const queued = [];
  const svc = createVehicleReminderService({
    repo: {
      findExpiring: async () => docs,
      claimReminder: async (k) => { const key = JSON.stringify(k); if (claimed.has(key)) return false; claimed.add(key); return true; },
      queueLookup: async (id) => queued.push(id),
    },
    pushRepo: { findUserTokens: async () => ['tok'], pruneTokens: async () => {} },
    pushSender: { sendToTokens: async (m) => { sent.push(m); return { successCount: 1, staleTokens: [] }; } },
    isMember: async () => member,
    logger: { info() {}, warn() {} },
  });
  return { svc, sent, queued };
}
const doc = (validUpto, fetchedAt, alerts = {}, lastLookupAt = null) => ({ type: 'ins', validUpto: new Date(`${validUpto}T00:00:00Z`), fetchedAt, vehicle: { id: 'v1', regnNo: 'PB01C9079', lastLookupAt, owners: [{ id: 'uv1', userId: 'u1', alerts }] } });

test('before 9 AM IST: nothing', async () => {
  const { svc, sent } = setup({ docs: [doc('2026-12-06', FRESH)] });
  await svc.sweep(AT_8_IST);
  assert.strictEqual(sent.length, 0);
});

test('7 days left + fresh read → one push, deduped on a second sweep', async () => {
  const { svc, sent } = setup({ docs: [doc('2026-12-06', FRESH)] });
  await svc.sweep(AT_9_IST);
  await svc.sweep(AT_9_IST);
  assert.strictEqual(sent.length, 1);
  assert.match(sent[0].data.body, /7 din/);
});

test('stale read → no push, vehicle queued for recheck', async () => {
  const { svc, sent, queued } = setup({ docs: [doc('2026-12-06', STALE)] });
  await svc.sweep(AT_9_IST);
  assert.strictEqual(sent.length, 0);
  assert.deepStrictEqual(queued, ['v1']);
});

test('stale read but vehicle already looked up today → no push, not re-queued (retry ladder wins)', async () => {
  const { svc, sent, queued } = setup({ docs: [doc('2026-12-06', STALE, {}, LOOKED_TODAY)] });
  await svc.sweep(AT_9_IST);
  assert.strictEqual(sent.length, 0);
  assert.deepStrictEqual(queued, []);
});

test('non-member, alert off, or day not chosen → no push', async () => {
  for (const s of [
    setup({ docs: [doc('2026-12-06', FRESH)], member: false }),
    setup({ docs: [doc('2026-12-06', FRESH, { ins: { on: false, days: [30, 15, 7, 1, 0] } })] }),
    setup({ docs: [doc('2026-12-06', FRESH, { ins: { on: true, days: [30] } })] }),
  ]) { await s.svc.sweep(AT_9_IST); assert.strictEqual(s.sent.length, 0); }
});

test('10 days left is not a reminder day → no push', async () => {
  const { svc, sent } = setup({ docs: [doc('2026-12-09', FRESH)] });
  await svc.sweep(AT_9_IST);
  assert.strictEqual(sent.length, 0);
});

test('notifyPapersReady → one push per user with tokens, stale tokens pruned', async () => {
  const sent = [];
  const pruned = [];
  await notifyPapersReady({
    userIds: ['u1', 'u2'], regnNo: 'PB01C9079',
    pushRepo: { findUserTokens: async (u) => (u === 'u1' ? ['t1'] : []), pruneTokens: async (t) => pruned.push(...t) },
    pushSender: { sendToTokens: async (m) => { sent.push(m); return { successCount: 1, staleTokens: ['t1'] }; } },
  });
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].data.title, 'Papers mil gaye');
  assert.strictEqual(sent[0].data.url, '/seva/papers');
  assert.deepStrictEqual(pruned, ['t1']);
});
