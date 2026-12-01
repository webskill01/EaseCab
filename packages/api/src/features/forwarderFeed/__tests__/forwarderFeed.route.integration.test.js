'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { EventEmitter } = require('node:events');
const request = require('supertest');
const pino = require('pino');
const { RIDES_NEW_CHANNEL, POSTED_RIDES_NEW_CHANNEL } = require('@easecab/shared');
const { buildApp } = require('../../../app');

const TOKEN = 'f'.repeat(40);
const CONFIG = {
  corsOrigins: ['http://localhost:3001'],
  cookie: { secure: false },
  jwt: { accessSecret: 'a'.repeat(32), refreshSecret: 'b'.repeat(32), accessTtl: '15m', refreshTtl: '30d' },
  adminJwt: { accessSecret: 'c'.repeat(32), refreshSecret: 'd'.repeat(32), accessTtl: '15m', refreshTtl: '8h' },
  forwarder: { token: TOKEN },
  cashfree: { secretKey: 'x'.repeat(16) },
};

function fakeRedis(failures = null) {
  return {
    async ttl() { return -2; }, async eval() { return 1; },
    async set() { return 'OK'; }, async get() { return failures; }, async del() { return 0; },
    async publish() { return 1; },
  };
}
function fakeSubscriber() {
  const s = new EventEmitter();
  s.subscribe = async () => {}; s.unsubscribe = async () => {};
  return s;
}

// µs ISO timestamps as the SQL emits them. r1..r3 tie exactly; r0 shares their millisecond.
const ago = (sec) => `${new Date(Date.now() - sec * 1000).toISOString().slice(0, 23)}000Z`;
const T = ago(120);
const uid = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const ROWS = [
  { id: uid(3), receivedAt: T }, { id: uid(1), receivedAt: T }, { id: uid(2), receivedAt: T },
  { id: uid(0), receivedAt: T.replace('000Z', '500Z') },
  { id: uid(8), receivedAt: ago(11 * 60) }, // outside the 10-min catch-up window
].map((r) => ({
  ...r, rawText: 'Mohali to Kotkapura 98xxxxxxxx', pickupCity: 'Mohali', dropCity: 'Kotkapura',
  pickupRaw: 'mohali', dropRaw: 'kotakpur', vehicleType: 'Sedan', sourceGroupId: 'g@g.us', sourceGroupName: 'G',
}));

const seen = {};
// Mirrors the repository SQL from its bound values: listRides → (SELECT, from, after, limit);
// findRideById → (SELECT, id).
const prisma = {
  async $transaction(arg) { return typeof arg === 'function' ? arg(this) : Promise.all(arg); },
  adminUser: { async findUnique() { return null; }, async findFirst() { return null; } },
  async $queryRaw(_strings, _select, ...v) {
    if (v.length === 1) return ROWS.filter((r) => r.id === v[0]);
    const [from, after, limit] = v;
    Object.assign(seen, { from, limit });
    const [ts, id] = after.values;
    const gt = (a, b) => a.receivedAt > b.receivedAt || (a.receivedAt === b.receivedAt && a.id > b.id);
    return ROWS
      .filter((r) => new Date(r.receivedAt) >= from && (!ts || gt(r, { receivedAt: ts, id })))
      .sort((a, b) => (gt(a, b) ? 1 : -1))
      .slice(0, limit);
  },
};

const inertSubscriber = { on() {}, removeListener() {}, async subscribe() {}, async unsubscribe() {} };
function app({ config = CONFIG, redis = fakeRedis(), forwarderSubscriber = fakeSubscriber() } = {}) {
  return buildApp({
    prisma, redis, logger: pino({ level: 'silent' }), config, forwarderSubscriber,
    identity: { verifyOtpToken: async () => ({ phone: '+910000000000' }), mintCustomToken: async () => 'ct' },
    subscriber: inertSubscriber, cashfree: { async createOrder() { return { id: 'o' }; } }, surepass: {},
  });
}
const get = (qs = '') => request(app()).get(`/api/v1/internal/forwarder/rides${qs}`).set('x-forwarder-token', TOKEN);

test('both endpoints: wrong token or plain x-token → 401 envelope', async () => {
  for (const path of ['/rides', '/rides/stream']) {
    for (const h of [{ 'x-forwarder-token': 'nope' }, { 'x-token': TOKEN }]) {
      const res = await request(app()).get(`/api/v1/internal/forwarder${path}`).set(h);
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.body.error.code, 'AUTH_REQUIRED');
    }
  }
});

test('an IP over the failed-token limit gets 429 even with the right token', async () => {
  const res = await request(app({ redis: fakeRedis('20') })).get('/api/v1/internal/forwarder/rides').set('x-forwarder-token', TOKEN);
  assert.strictEqual(res.status, 429);
});

test('not mounted without FORWARDER_TOKEN', async () => {
  const res = await request(app({ config: { ...CONFIG, forwarder: {} } })).get('/api/v1/internal/forwarder/rides').set('x-forwarder-token', TOKEN);
  assert.strictEqual(res.status, 404);
});

test('catch-up: envelope, oldest first, only the last 10 minutes, item shape', async () => {
  const res = await get();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.success, true);
  assert.deepStrictEqual(res.body.data.items.map((r) => r.id.slice(-1)), ['1', '2', '3', '0']); // r8 too old
  assert.ok(Math.abs(Date.now() - 600000 - seen.from.getTime()) < 5000);
  assert.deepStrictEqual(Object.keys(res.body.data.items[0]).sort(), [
    'dropCity', 'dropRaw', 'id', 'pickupCity', 'pickupRaw', 'rawText', 'receivedAt', 'sourceGroupId', 'sourceGroupName', 'vehicleType',
  ]);
});

test('catch-up paging walks receivedAt ties exactly once, then holds the cursor', async () => {
  const got = [];
  let cursor;
  for (let i = 0; i < 4; i += 1) {
    const res = await get(`?limit=2${cursor ? `&after=${cursor}` : ''}`);
    got.push(...res.body.data.items.map((r) => r.id.slice(-1)));
    if (res.body.data.items.length === 0) assert.strictEqual(res.body.data.nextCursor, cursor);
    cursor = res.body.data.nextCursor;
  }
  assert.deepStrictEqual(got, ['1', '2', '3', '0']);
});

test('catch-up: limit capped at 200; bad limit / cursor → 422', async () => {
  await get('?limit=999');
  assert.strictEqual(seen.limit, 200);
  assert.strictEqual((await get('?limit=0')).status, 422);
  assert.strictEqual((await get('?after=garbage')).status, 422);
});

test('stream emits one `ride` event per bot-ride publish, ignores posted rides', async () => {
  const sub = fakeSubscriber();
  const server = app({ forwarderSubscriber: sub }).listen(0);
  try {
    const body = await new Promise((resolve, reject) => {
      const req = http.get({ port: server.address().port, path: '/api/v1/internal/forwarder/rides/stream', headers: { 'x-forwarder-token': TOKEN } }, (res) => {
        assert.strictEqual(res.headers['x-accel-buffering'], 'no');
        let buf = '';
        res.on('data', (c) => {
          buf += c;
          if (buf.includes(': connected') && !buf.includes('published')) {
            buf += '<!--published-->';
            sub.emit('message', POSTED_RIDES_NEW_CHANNEL, JSON.stringify({ id: uid(2) }));
            sub.emit('message', RIDES_NEW_CHANNEL, 'not json');
            sub.emit('message', RIDES_NEW_CHANNEL, JSON.stringify({ id: uid(1) }));
          }
          if (buf.includes('event: ride')) { req.destroy(); resolve(buf); }
        });
      });
      req.on('error', reject);
    });
    const events = body.split('event: ride').length - 1;
    assert.strictEqual(events, 1);
    const ride = JSON.parse(body.split('event: ride\ndata: ')[1].split('\n')[0]);
    assert.strictEqual(ride.id, uid(1));
    assert.strictEqual(ride.rawText, ROWS[1].rawText);
  } finally {
    server.close();
  }
});
