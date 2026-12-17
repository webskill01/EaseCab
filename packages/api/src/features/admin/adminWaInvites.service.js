'use strict';

const { AppError, ERROR_CODES, WA_INVITES, WA_INVITE_JOIN, botInviteJoinKey } = require('@easecab/shared');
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
  /** Every session's auto-join switch, today's count and cooldown. */
  async function autoJoin() {
    const sessions = await groupsRepo.sessions();
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const states = await Promise.all(sessions.map(({ slot }) => redis.hgetall(botInviteJoinKey(slot))));
    return {
      dailyMax: WA_INVITE_JOIN.DAILY_MAX,
      sessions: sessions.map(({ slot, name }, i) => {
        const s = states[i];
        const pausedUntil = Number(s.pausedUntil || 0);
        return {
          slot, name, on: s.on === '1',
          today: s.day === today ? Number(s.count || 0) : 0,
          pausedUntil: pausedUntil > Date.now() ? pausedUntil : null,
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
