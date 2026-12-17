'use strict';

const { WA_INVITE_STATUS, WA_INVITE_JOIN, botInviteJoinKey } = require('@easecab/shared');
const { GONE_CODES, inviteErrorCode } = require('./inviteCatcher');

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Auto-joiner for caught group links: each number switched on in admin → Group Links joins
 * the biggest NEW group first, ~2 an hour in IST daytime, DAILY_MAX a day. Each has its own
 * Redis hash (count, next turn, cooldown) so a restart or deploy never causes a burst. A rate-limit answer, or MAX_FAILS
 * refusals in a row, pauses that number for COOLDOWN_MS and messages the operator.
 *
 * @param {{ prisma: object, redis: object, logger: object, slots: () => string[], sockFor: (slot: string) => ?object,
 *   notify?: ?((text: string) => Promise<void>), random?: () => number }} deps
 */
function createInviteJoiner({ prisma, redis, logger, slots, sockFor, notify, random = Math.random }) {
  let running = false;
  const save = (slot, fields) => redis.hset(botInviteJoinKey(slot), fields);
  const mark = (where, status) => prisma.waInviteLink.updateMany({ where, data: { status } });

  async function pause(slot, now, code) {
    await save(slot, { pausedUntil: now + WA_INVITE_JOIN.COOLDOWN_MS, fails: 0 });
    logger.warn({ slot, errCode: code }, 'invite auto-join paused');
    const days = WA_INVITE_JOIN.COOLDOWN_MS / (24 * 60 * 60 * 1000);
    if (!notify) return;
    const row = await prisma.waSession.findUnique({ where: { slot }, select: { name: true } });
    await notify(`⚠️ EaseCab: WhatsApp refused group joins on ${row?.name || slot} (code ${code || 'none'}). Auto-join paused for ${days} days on that number.`);
  }

  /** WhatsApp refused a join, or a preview with a rate limit. The link is parked so it can't block the list. */
  async function refused(slot, link, code, fails, now) {
    if (code === WA_INVITE_JOIN.RATE_LIMIT_CODE) return pause(slot, now, code); // the link stays new
    await mark({ id: link.id }, WA_INVITE_STATUS.LATER);
    if (fails + 1 >= WA_INVITE_JOIN.MAX_FAILS) return pause(slot, now, code);
    return save(slot, { fails: fails + 1 });
  }

  /** @returns {Promise<boolean>} false = this link can't be joined, the turn is still free */
  async function previewOk(slot, link, sock, now) {
    try {
      await sock.groupGetInviteInfo(link.code);
      return true;
    } catch (err) {
      const code = inviteErrorCode(err);
      logger.warn({ err: err.message, errCode: code }, 'invite auto-join preview failed');
      if (code === WA_INVITE_JOIN.RATE_LIMIT_CODE) await pause(slot, now, code);
      else if (GONE_CODES.has(code)) await mark({ id: link.id }, WA_INVITE_STATUS.INVALID);
      else if (code) await mark({ id: link.id }, WA_INVITE_STATUS.LATER); // e.g. 436 growth-locked
      return false; // no code = dropped socket / timeout: link stays new
    }
  }

  async function join(slot, link, sock, fails, now) {
    try {
      const jid = await sock.groupAcceptInvite(link.code);
      // No jid back = the group's admin must approve us first.
      await mark({ groupJid: link.groupJid, status: WA_INVITE_STATUS.NEW }, jid ? WA_INVITE_STATUS.JOINED : WA_INVITE_STATUS.REQUESTED);
      await save(slot, { fails: 0 });
      logger.info({ slot, size: link.size, approval: !jid }, 'invite auto-joined');
    } catch (err) {
      const code = inviteErrorCode(err);
      logger.warn({ err: err.message, errCode: code }, 'invite auto-join refused');
      if (code === WA_INVITE_JOIN.ALREADY_IN_CODE) await mark({ id: link.id }, WA_INVITE_STATUS.JOINED);
      else await refused(slot, link, code, fails, now);
    }
  }

  async function run(slot, now) {
    const s = await redis.hgetall(botInviteJoinKey(slot));
    if (s.on !== '1' || now < Number(s.pausedUntil || 0) || now < Number(s.nextAt || 0)) return;
    const ist = new Date(now + IST_OFFSET_MS);
    if (ist.getUTCHours() < WA_INVITE_JOIN.START_HOUR_IST || ist.getUTCHours() >= WA_INVITE_JOIN.END_HOUR_IST) return;
    const day = ist.toISOString().slice(0, 10);
    const count = s.day === day ? Number(s.count || 0) : 0;
    if (count >= WA_INVITE_JOIN.DAILY_MAX) return;
    const sock = sockFor(slot);
    if (!sock) return;
    const link = await prisma.waInviteLink.findFirst({
      where: { status: WA_INVITE_STATUS.NEW, groupJid: { not: null }, size: { not: null } },
      orderBy: [{ size: 'desc' }, { id: 'asc' }], select: { id: true, code: true, groupJid: true, size: true },
    });
    if (!link || !(await previewOk(slot, link, sock, now))) return;
    // Spend the turn BEFORE joining: a crash mid-join must not retry at once.
    const gap = WA_INVITE_JOIN.GAP_MIN_MS + random() * (WA_INVITE_JOIN.GAP_MAX_MS - WA_INVITE_JOIN.GAP_MIN_MS);
    await save(slot, { nextAt: Math.round(now + gap), day, count: count + 1 });
    await join(slot, link, sock, Number(s.fails || 0), now);
  }

  return {
    /** Called every TICK_MS; joins at most one group per number, one after another so two never take the same link. Never throws. @param {number} [now] */
    async tick(now = Date.now()) {
      if (running) return;
      running = true;
      for (const slot of slots()) {
        try {
          await run(slot, now);
        } catch (err) {
          logger.warn({ err: err.message, slot }, 'invite auto-join tick failed');
        }
      }
      running = false;
    },
  };
}

module.exports = { createInviteJoiner };
