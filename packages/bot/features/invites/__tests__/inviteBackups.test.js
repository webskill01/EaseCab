'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { createInviteBackups } = require('../inviteBackups');

const NOW = Date.UTC(2026, 11, 19, 6);

/** main + main2 run other bots; s1 + s2 are the spares. */
function setup({ groups, links = [], tried = {}, on = ['s1', 's2'], code = async () => 'NEWCODE' }) {
  const upserts = [];
  const asked = [];
  const slotOf = (k) => k.split(':').pop();
  const backups = createInviteBackups({
    prisma: {
      waInviteLink: {
        findMany: async ({ where }) => links.filter((l) => where.groupJid.in.includes(l.groupJid)),
        upsert: async (a) => { upserts.push(a.create); },
      },
      waGroup: { findUnique: async () => ({ name: 'Taxi', participants: 77 }) },
    },
    redis: {
      smembers: async (k) => groups[slotOf(k)] || [],
      hget: async (k) => (on.includes(slotOf(k)) ? '1' : null),
      hgetall: async () => ({ ...tried }),
      hset: async (_k, f) => { Object.assign(tried, f); },
    },
    logger: { info() {} },
    slots: () => ['main', 'main2', 's1', 's2'],
    shouldIngest: (jid) => jid !== 'off',
  });
  const sock = { groupInviteCode: async (jid) => { asked.push(jid); return code(jid); } };
  return { backups, sock, tried, upserts, asked };
}
const link = (groupJid, size, code = `c-${groupJid}`) => ({ id: groupJid, code, groupJid, size });

test('pick: only groups no spare is in, single-number ones first, then biggest; each handed out once', async () => {
  const groups = { main: ['one', 'oneBig', 'two', 'covered', 'off'], main2: ['two'], s1: ['lone', 'covered'], s2: [] };
  const links = ['lone', 'two', 'one', 'off', 'covered'].map((g) => link(g, 900)).concat(link('oneBig', 950));
  const s = setup({ groups, links });
  const order = [];
  for (let l = await s.backups.pick(NOW); l; l = await s.backups.pick(NOW)) {
    order.push(l.groupJid);
    await s.backups.skip(l.groupJid);
  }
  assert.deepStrictEqual(order, ['oneBig', 'one', 'two']);
});

test('pick: a dead code falls back to another link; a locked group waits until its retry time', async () => {
  const s = setup({ groups: { main: ['a'] }, links: [link('a', 10, 'old'), link('a', 9, 'fresh')], tried: { old: '0' } });
  assert.strictEqual((await s.backups.pick(NOW)).code, 'fresh');
  await s.backups.skip('a', NOW + 1000);
  assert.strictEqual(await s.backups.pick(NOW), null);
  assert.strictEqual((await s.backups.pick(NOW + 1000)).code, 'fresh');
});

test('ask: only groups this number is in, no spare is in and no link is known for; each once; the link is stored', async () => {
  const s = setup({ groups: { main: ['need', 'covered', 'hasLink'], main2: ['other'], s1: ['covered'] }, links: [link('hasLink', 5)] });
  await s.backups.ask('main', s.sock);
  await s.backups.ask('main', s.sock);
  assert.deepStrictEqual(s.asked, ['need']);
  assert.deepStrictEqual([s.upserts[0].code, s.upserts[0].size, s.upserts[0].status], ['NEWCODE', 77, 'joined']);
});

test('ask: refusal is remembered per number, a dropped socket is not, a rate limit is reported; no spare on = no asking', async () => {
  const groups = { main: ['g'], main2: ['g'] };
  const err = (data) => async () => { throw Object.assign(new Error('x'), { data }); };
  const no = setup({ groups, code: err(403) });
  assert.strictEqual((await no.backups.ask('main', no.sock)).rateLimited, false);
  await no.backups.ask('main', no.sock);
  assert.strictEqual(no.asked.length, 1);
  await no.backups.ask('main2', no.sock); // may be an admin there
  assert.strictEqual(no.asked.length, 2);
  const drop = setup({ groups, code: err(undefined) });
  await drop.backups.ask('main', drop.sock);
  assert.deepStrictEqual(drop.tried, {});
  const limited = setup({ groups, code: err(429) });
  assert.strictEqual((await limited.backups.ask('main', limited.sock)).rateLimited, true);
  const off = setup({ groups, on: [] });
  await off.backups.ask('main', off.sock);
  assert.strictEqual(off.asked.length, 0);
});
