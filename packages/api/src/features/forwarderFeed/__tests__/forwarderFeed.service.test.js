'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const { RIDES_NEW_CHANNEL } = require('@easecab/shared');
const { createForwarderFeedService } = require('../forwarderFeed.service');
const { encodeCursor, decodeCursor } = require('../../../lib/cursor');

const NOW = Date.parse('2026-12-01T10:00:00Z');
const ID = '00000000-0000-4000-8000-000000000001';
const logger = { warn() {} };

function svc({ rows = [], byId = {} } = {}) {
  const calls = [];
  const repo = {
    async listRides(a) { calls.push(a); return rows; },
    async findRideById(id) { if (byId[id] instanceof Error) throw byId[id]; return byId[id] || null; },
  };
  const subscriber = new EventEmitter();
  subscriber.subscribe = async () => {}; subscriber.unsubscribe = async () => {};
  return { service: createForwarderFeedService({ repo, subscriber, logger, now: () => NOW }), calls, subscriber };
}

test('catch-up window starts 10 minutes ago', async () => {
  const { service, calls } = svc();
  await service.listRides({ limit: 100 });
  assert.strictEqual(calls[0].from.toISOString(), '2026-12-01T09:50:00.000Z');
  assert.strictEqual(calls[0].after, undefined);
});

test('cursor keeps microseconds through to the repository and back', async () => {
  const ts = '2026-12-01T09:55:00.123456Z';
  const { service, calls } = svc({ rows: [{ id: ID, receivedAt: ts }] });
  const { nextCursor } = await service.listRides({ after: encodeCursor({ receivedAt: ts, id: ID }), limit: 1 });
  assert.deepStrictEqual(calls[0].after, { ts, id: ID });
  assert.strictEqual(decodeCursor(nextCursor).raw, ts);
});

test('empty page echoes the incoming cursor (null on first poll)', async () => {
  const after = encodeCursor({ receivedAt: '2026-12-01T09:55:00.000001Z', id: ID });
  assert.strictEqual((await svc().service.listRides({ after, limit: 5 })).nextCursor, after);
  assert.strictEqual((await svc().service.listRides({ limit: 5 })).nextCursor, null);
});

test('cursor with a non-uuid id is a validation error, not a DB error', async () => {
  const after = encodeCursor({ receivedAt: '2026-12-01T09:55:00Z', id: 'x; drop' });
  await assert.rejects(svc().service.listRides({ after, limit: 5 }), { code: 'VALIDATION_ERROR' });
});

test('publish → loaded ride emitted; bad payloads, missing rides and DB errors emit nothing', async () => {
  const bad = '00000000-0000-4000-8000-00000000000e';
  const { service, subscriber } = svc({ byId: { [ID]: { id: ID }, [bad]: new Error('db down') } });
  await service.start();
  const got = [];
  const off = service.onRide((r) => got.push(r.id));
  const publish = async (raw) => { subscriber.emit('message', RIDES_NEW_CHANNEL, raw); await new Promise((r) => setImmediate(r)); };
  await publish('nope');
  await publish(JSON.stringify({ id: 'not-a-uuid' }));
  await publish(JSON.stringify({ id: bad }));
  await publish(JSON.stringify({ id: '00000000-0000-4000-8000-000000000009' }));
  await publish(JSON.stringify({ id: ID }));
  off();
  await publish(JSON.stringify({ id: ID }));
  assert.deepStrictEqual(got, [ID]);
  await service.close();
  assert.strictEqual(subscriber.listenerCount('message'), 0);
});
