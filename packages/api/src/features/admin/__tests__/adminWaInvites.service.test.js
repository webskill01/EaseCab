'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { createAdminWaInvitesService } = require('../adminWaInvites.service');

const ID = '11111111-1111-1111-1111-111111111111';
const COUNTS = { new: 3, joined: 1, avoided: 2, invalid: 0 };

function setup(hash = {}, groups = {}) {
  const repo = {
    async list() {
      return {
        rows: [
          { id: ID, code: 'AbCdEfGhIjKlMnOpQrStUv', groupJid: 'g1@g.us', sourceGroupJid: 'src@g.us' },
          { id: 'x', code: 'ZzZzZzZzZzZzZzZzZzZzZz', groupJid: null, sourceGroupJid: 'gone@g.us' },
        ],
        total: 2, counts: COUNTS,
      };
    },
    async countGroupsWithLink(jids) { return jids.filter((j) => j === 'g1@g.us').length; },
    async setStatus(id, status) { return id === ID ? { id, status } : null; },
  };
  const groupsRepo = {
    async namesByJid() { return [{ jid: 'src@g.us', name: 'PB Taxi Rides' }]; },
    async sessions() { return [{ slot: 'slot-1', name: 'Tanishq', enabled: true }, { slot: 'wa-2', name: 'Pardhan 2', enabled: true }, { slot: 'wa-3', name: 'Paused', enabled: false }]; },
    async disabledJids() { return ['off@g.us']; },
  };
  const redis = {
    async smismember(k, ...jids) { return jids.map((j) => (k.endsWith(':slot-1') && j === 'g1@g.us' ? 1 : 0)); },
    async hgetall(k) { return k.endsWith(':wa-2') ? { ...hash } : {}; },
    async scard(k) { return (groups[k.split(':').pop()] || []).length; },
    async smembers(k) { return groups[k.split(':').pop()] || []; },
    async hset(_k, f) { for (const [k, v] of Object.entries(f)) hash[k] = String(v); },
  };
  return createAdminWaInvitesService({ repo, groupsRepo, redis });
}

test('list adds the join URL, the source group name and the sessions in the group', async () => {
  const out = await setup().list({ page: 1, limit: 50, status: 'new' });
  assert.deepStrictEqual(out.counts, COUNTS);
  assert.strictEqual(out.items[0].url, 'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv');
  assert.strictEqual(out.items[0].sourceGroupName, 'PB Taxi Rides');
  assert.deepStrictEqual(out.items[0].sessions, ['Tanishq']);
  assert.strictEqual(out.items[1].sourceGroupName, null);
  assert.deepStrictEqual(out.items[1].sessions, []);
});

test('setStatus avoids a link; an unknown id is NOT_FOUND', async () => {
  const svc = setup();
  assert.deepStrictEqual(await svc.setStatus(ID, 'avoided'), { id: ID, status: 'avoided' });
  await assert.rejects(svc.setStatus('22222222-2222-2222-2222-222222222222', 'avoided'), { code: 'NOT_FOUND' });
});

test('auto-join: switching off and on keeps count and cooldown; unknown slot 404', async () => {
  const until = Date.now() + 60000;
  const svc = setup({ on: '1', pausedUntil: String(until) });
  assert.strictEqual((await svc.setAutoJoin({ slot: 'wa-2', on: false })).sessions[1].on, false);
  const [, s] = (await svc.setAutoJoin({ slot: 'wa-2', on: true })).sessions;
  assert.deepStrictEqual([s.name, s.on, s.pausedUntil], ['Pardhan 2', true, until]);
  await assert.rejects(svc.setAutoJoin({ slot: 'nope', on: true }), { code: 'NOT_FOUND' });
});

test('auto-join: coverage counts groups a spare is in, ones with a link to join by, and ones with none', async () => {
  const groups = { 'slot-1': ['g1@g.us', 'g2@g.us', 'both@g.us', 'off@g.us'], 'wa-2': ['both@g.us'], 'wa-3': ['g1@g.us'] };
  assert.deepStrictEqual((await setup({ on: '1' }, groups).autoJoin()).coverage, { total: 3, safe: 1, waiting: 1, noLink: 1 });
  assert.strictEqual((await setup({}, groups).autoJoin()).coverage, null); // no spare switched on
});

test('auto-join: a day off shows as restUntil, a joining day does not', async () => {
  const back = Date.now() + 60000;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  assert.strictEqual((await setup({ on: '1', day: '2026-01-01', nextDayAt: String(back) }).autoJoin()).sessions[1].restUntil, back);
  assert.strictEqual((await setup({ on: '1', day: today, nextDayAt: String(back) }).autoJoin()).sessions[1].restUntil, null);
});
