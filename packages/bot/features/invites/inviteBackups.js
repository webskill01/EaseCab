'use strict';

const {
  WA_INVITE_STATUS, WA_INVITE_JOIN, botInviteJoinKey, botInviteTriedKey, botSlotGroupsKey, backupNeeds,
} = require('@easecab/shared');
const { inviteErrorCode } = require('./inviteCatcher');

const UNUSABLE = [WA_INVITE_STATUS.INVALID, WA_INVITE_STATUS.AVOIDED];
const askField = (slot, jid) => `ask:${slot}:${jid}`;

/**
 * Backup groups (Phase 29.7): the numbers switched on for auto-join ("spares") between them join
 * the groups our other numbers are in, one spare per group. That needs a link: one we caught, or
 * one a number already in the group asks WhatsApp for. The other numbers only ask, never join.
 *
 * @param {{ prisma: object, redis: object, logger: object, slots: () => string[], shouldIngest: (jid: string) => boolean }} deps
 */
function createInviteBackups({ prisma, redis, logger, slots, shouldIngest }) {
  /** Every running number's groups, the groups no spare is in, and what was tried before. */
  async function fleet() {
    const list = slots();
    const [groups, on, tried] = await Promise.all([
      Promise.all(list.map((s) => redis.smembers(botSlotGroupsKey(s)))),
      Promise.all(list.map((s) => redis.hget(botInviteJoinKey(s), 'on'))),
      redis.hgetall(botInviteTriedKey()),
    ]);
    const members = new Map(list.map((s, i) => [s, new Set(groups[i].filter(shouldIngest))]));
    const spares = list.filter((_, i) => on[i] === '1');
    return { members, spares, tried, needs: backupNeeds(members, spares) };
  }

  /** Usable links of these groups. */
  const linksOf = (jids) => prisma.waInviteLink.findMany({
    where: { groupJid: { in: jids }, status: { notIn: UNUSABLE } },
    select: { id: true, code: true, groupJid: true, size: true },
  });

  async function store(jid, code) {
    const group = await prisma.waGroup.findUnique({ where: { jid }, select: { name: true, participants: true } });
    await prisma.waInviteLink.upsert({
      where: { code },
      create: {
        code, groupJid: jid, sourceGroupJid: jid, name: group?.name || null, size: group?.participants ?? null,
        status: WA_INVITE_STATUS.JOINED, resolvedAt: new Date(),
      },
      update: { groupJid: jid },
    });
  }

  /** A group this number is in that no spare is in, with no usable link, not asked about by it yet. */
  async function nextToAsk(slot) {
    const { members, spares, tried, needs } = await fleet();
    if (!spares.length) return null; // nobody to join it
    const jids = [...needs.keys()].filter((jid) => members.get(slot).has(jid)
      && tried[jid] === undefined && tried[askField(slot, jid)] === undefined);
    if (!jids.length) return null;
    const have = new Set((await linksOf(jids)).filter((l) => tried[l.code] === undefined).map((l) => l.groupJid));
    return jids.find((j) => !have.has(j)) || null;
  }

  const skip = (field, retryAt = 0) => redis.hset(botInviteTriedKey(), { [field]: retryAt });

  return {
    /** The next group to back up: held by the fewest of our numbers first, then biggest. Null = none. */
    async pick(now) {
      const { needs, tried } = await fleet();
      const open = (field) => tried[field] === undefined || (Number(tried[field]) > 0 && now >= Number(tried[field]));
      const jids = [...needs.keys()].filter(open);
      if (!jids.length) return null;
      const links = (await linksOf(jids)).filter((l) => open(l.code));
      links.sort((a, b) => needs.get(a.groupJid) - needs.get(b.groupJid) || (b.size || 0) - (a.size || 0));
      return links.length ? { ...links[0], backup: true } : null;
    },

    /** No spare tries this group jid / invite code again (until `retryAt`, or ever). */
    skip,

    /**
     * Ask WhatsApp for one group's link. A read; most groups say no to non-admins, so a number
     * asks once per group. @returns {Promise<{ rateLimited: boolean }>}
     */
    async ask(slot, sock) {
      const jid = await nextToAsk(slot);
      if (!jid) return { rateLimited: false };
      try {
        const code = await sock.groupInviteCode(jid);
        if (code) await store(jid, code);
        logger.info({ slot, found: Boolean(code) }, 'invite link asked');
      } catch (err) {
        const errCode = inviteErrorCode(err);
        logger.info({ slot, errCode, err: err.message }, 'invite link asked: refused');
        if (errCode === WA_INVITE_JOIN.RATE_LIMIT_CODE) return { rateLimited: true };
        if (!errCode) return { rateLimited: false }; // dropped socket: ask again another time
      }
      await skip(askField(slot, jid));
      return { rateLimited: false };
    },
  };
}

module.exports = { createInviteBackups };
