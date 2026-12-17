'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { WA_INVITE_JOIN } = require('@easecab/shared');
const { createInviteJoiner } = require('../inviteJoiner');

const NOON = Date.UTC(2026, 11, 18, 6, 30); // 12:00 IST
const HOUR = 60 * 60 * 1000;
const fail = (data) => Object.assign(new Error('refused'), { data });

function setup({ state = {}, info = async () => ({}), accept = async () => 'g1@g.us', sock } = {}) {
  const hash = { on: '1', ...state };
  const marks = [];
  const notes = [];
  const calls = { join: 0, query: null };
  const live = sock === null ? null : { groupGetInviteInfo: info, groupAcceptInvite: async (c) => { calls.join += 1; return accept(c); } };
  const joiner = createInviteJoiner({
    prisma: { waSession: { findUnique: async () => ({ name: 'Pardhan 2' }) }, waInviteLink: {
      findFirst: async (q) => { calls.query = q; return { id: 'l1', code: 'CODE', groupJid: 'g1@g.us', size: 900 }; },
      updateMany: async (a) => { marks.push(a.data.status); },
    } },
    redis: { hgetall: async () => ({ ...hash }), hset: async (_k, f) => { for (const [k, v] of Object.entries(f)) hash[k] = String(v); } },
    logger: { info() {}, warn() {} },
    slots: () => ['wa-1'],
    sockFor: (slot) => (slot === 'wa-1' ? live : null),
    notify: async (t) => { notes.push(t); },
    random: () => 0.5,
  });
  return { joiner, hash, marks, notes, calls };
}

test('joins the biggest new group, then waits out the gap', async () => {
  const s = setup();
  await s.joiner.tick(NOON);
  assert.deepStrictEqual(s.calls.query.orderBy[0], { size: 'desc' });
  assert.strictEqual(s.calls.query.where.status, 'new');
  assert.deepStrictEqual(s.marks, ['joined']);
  assert.strictEqual(s.hash.count, '1');
  await s.joiner.tick(NOON + WA_INVITE_JOIN.GAP_MIN_MS - 1);
  assert.strictEqual(s.calls.join, 1);
  await s.joiner.tick(NOON + WA_INVITE_JOIN.GAP_MAX_MS);
  assert.strictEqual(s.calls.join, 2);
});

test('does nothing when off, at night, at the daily max, paused, or disconnected', async () => {
  const cases = [
    [setup({ state: { on: '0' } }), NOON],
    [setup(), NOON + 10 * HOUR], // 22:00 IST
    [setup(), NOON - 5 * HOUR], // 07:00 IST
    [setup({ state: { day: '2026-12-18', count: String(WA_INVITE_JOIN.DAILY_MAX) } }), NOON],
    [setup({ state: { pausedUntil: String(NOON + 1) } }), NOON],
    [setup({ sock: null }), NOON],
  ];
  for (const [s, at] of cases) {
    await s.joiner.tick(at);
    assert.strictEqual(s.calls.join, 0);
  }
});

test("yesterday's count does not carry over", async () => {
  const s = setup({ state: { day: '2026-12-17', count: String(WA_INVITE_JOIN.DAILY_MAX) } });
  await s.joiner.tick(NOON);
  assert.strictEqual(s.hash.count, '1');
});

test('approval group → requested; already in it → joined', async () => {
  const approval = setup({ accept: async () => undefined });
  await approval.joiner.tick(NOON);
  assert.deepStrictEqual(approval.marks, ['requested']);
  const already = setup({ accept: async () => { throw fail(409); } });
  await already.joiner.tick(NOON);
  assert.deepStrictEqual(already.marks, ['joined']);
});

test('dead link → invalid without spending a turn; a timeout leaves it new', async () => {
  const dead = setup({ info: async () => { throw fail(401); } });
  await dead.joiner.tick(NOON);
  assert.deepStrictEqual([dead.marks, dead.calls.join, dead.hash.nextAt], [['invalid'], 0, undefined]);
  const slow = setup({ info: async () => { throw new Error('Timed Out'); } });
  await slow.joiner.tick(NOON);
  assert.deepStrictEqual([slow.marks, slow.calls.join], [[], 0]);
});

test('rate limit pauses at once and tells the operator; the link stays new', async () => {
  const s = setup({ accept: async () => { throw fail(429); } });
  await s.joiner.tick(NOON);
  assert.strictEqual(Number(s.hash.pausedUntil), NOON + WA_INVITE_JOIN.COOLDOWN_MS);
  assert.deepStrictEqual([s.marks, s.notes.length], [[], 1]);
  assert.match(s.notes[0], /Pardhan 2/);
});

test('three refusals in a row pause it; refused links are parked in Later', async () => {
  const s = setup({ accept: async () => { throw fail(403); } });
  for (let i = 0; i < WA_INVITE_JOIN.MAX_FAILS; i += 1) {
    assert.strictEqual(s.hash.pausedUntil, undefined);
    await s.joiner.tick(NOON + i * HOUR);
  }
  assert.ok(s.hash.pausedUntil);
  assert.deepStrictEqual(s.marks, ['later', 'later', 'later']);
  assert.strictEqual(s.notes.length, 1);
});

test('two numbers run side by side: own counts, different links, one paused or failing never stops the other', async () => {
  const keys = { a: { on: '1' }, b: { on: '1' }, c: { on: '1', pausedUntil: String(NOON + 1) }, d: {} };
  const of = (key) => keys[key.split(':').pop()];
  const links = [{ id: 'l1', code: 'A', groupJid: 'g1', size: 900 }, { id: 'l2', code: 'B', groupJid: 'g2', size: 800 }];
  const joined = [];
  const joiner = createInviteJoiner({
    prisma: { waInviteLink: { findFirst: async () => links[0], updateMany: async () => { links.shift(); } } },
    redis: {
      hgetall: async (k) => { if (k.endsWith(':x')) throw new Error('redis blip'); return { ...of(k) }; },
      hset: async (k, f) => { Object.assign(of(k), f); },
    },
    logger: { info() {}, warn() {} },
    slots: () => ['x', 'a', 'b', 'c', 'd'],
    sockFor: (slot) => ({ groupGetInviteInfo: async () => ({}), groupAcceptInvite: async (code) => { joined.push(`${slot}:${code}`); return 'jid'; } }),
  });
  await joiner.tick(NOON);
  assert.deepStrictEqual(joined, ['a:A', 'b:B']);
  assert.deepStrictEqual([keys.a.count, keys.b.count, keys.c.count], [1, 1, undefined]);
});
