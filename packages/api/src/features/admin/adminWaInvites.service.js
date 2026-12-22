'use strict';

const { AppError, ERROR_CODES, WA_INVITES, WA_INVITE_JOIN, botInviteJoinKey, botSlotGroupsKey, backupNeeds } = require('@easecab/shared');
const { createGroupMembership } = require('./waGroupMembership');

/**
 * Caught group links (Phase 29): each row gets its join URL, the name of the group it
 * was first shared in, and which bot sessions are already in the linked group.
 *
 * @param {object} deps
 * @param {ReturnType<import('./adminWaInvites.repository').createAdminWaInvitesRepository>} deps.repo
 * @param {ReturnType<import('./adminWaGroups.repository').createAdminWaGroupsRepository>} deps.groupsRepo
 * @param {import('ioredis').Redis} deps.redis
 */
function createAdminWaInvitesService({ repo, groupsRepo, redis }) {
  /** How many groups we read have a spare in them (null while no spare is switched on). */
  async function coverage(sessions, states) {
    const running = sessions.filter((s) => s.enabled);
    const spares = sessions.filter((s, i) => s.enabled && states[i].on === '1').map((s) => s.slot);
    if (!spares.length) return null;
    const off = new Set(await groupsRepo.disabledJids());
    const sets = await Promise.all(running.map(({ slot }) => redis.smembers(botSlotGroupsKey(slot))));
    const members = new Map(running.map(({ slot }, i) => [slot, new Set(sets[i].filter((jid) => !off.has(jid)))]));
    const total = new Set([...members.values()].flatMap((set) => [...set])).size;
    const needs = [...backupNeeds(members, spares).keys()];
    const waiting = await repo.countGroupsWithLink(needs);
    return { total, safe: total - needs.length, waiting, noLink: needs.length - waiting };
  }

  /** Every session's auto-join switch, today's count and cooldown, plus backup coverage. */
  async function autoJoin() {
    const sessions = await groupsRepo.sessions();
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const states = await Promise.all(sessions.map(({ slot }) => redis.hgetall(botInviteJoinKey(slot))));
    const groups = await Promise.all(sessions.map(({ slot }) => redis.scard(botSlotGroupsKey(slot))));
    return {
      dailyMax: WA_INVITE_JOIN.DAILY_MAX, maxGroups: WA_INVITE_JOIN.MAX_GROUPS,
      coverage: await coverage(sessions, states),
      sessions: sessions.map(({ slot, name }, i) => {
        const s = states[i];
        const pausedUntil = Number(s.pausedUntil || 0);
        const nextDayAt = s.day === today ? 0 : Number(s.nextDayAt || 0);
        return {
          slot, name, on: s.on === '1', groups: groups[i],
          today: s.day === today ? Number(s.count || 0) : 0,
          pausedUntil: pausedUntil > Date.now() ? pausedUntil : null,
          restUntil: nextDayAt > Date.now() ? nextDayAt : null, // a random day off
        };
      }),
    };
  }

  return {
    autoJoin,

    /** Switch one session on / off; its count and cooldown are kept. NOT_FOUND for an unknown slot. */
    async setAutoJoin({ slot, on }) {
      if (!(await groupsRepo.sessions()).some((x) => x.slot === slot)) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      await redis.hset(botInviteJoinKey(slot), { on: on ? 1 : 0 });
      return autoJoin();
    },

    async list({ page, limit, q, status }) {
      const { rows, total, counts } = await repo.list({ page, limit, q, status });
      const sources = [...new Set(rows.map((r) => r.sourceGroupJid).filter(Boolean))];
      const names = new Map((await groupsRepo.namesByJid(sources)).map((g) => [g.jid, g.name]));
      const members = createGroupMembership({ redis, sessions: await groupsRepo.sessions() });
      const inSessions = await members.of([...new Set(rows.map((r) => r.groupJid).filter(Boolean))]);
      const items = rows.map((r) => ({
        ...r,
        url: `${WA_INVITES.URL_PREFIX}${r.code}`,
        sourceGroupName: names.get(r.sourceGroupJid) || null,
        sessions: (r.groupJid && inSessions.get(r.groupJid)) || [],
      }));
      return { items, total, page, limit, counts };
    },

    /** Avoid a link or restore it to new. NOT_FOUND if the id is unknown. */
    async setStatus(id, status) {
      const link = await repo.setStatus(id, status);
      if (!link) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      return link;
    },
  };
}

module.exports = { createAdminWaInvitesService };
