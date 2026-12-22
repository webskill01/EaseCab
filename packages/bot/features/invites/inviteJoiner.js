'use strict';

const { WA_INVITE_STATUS, WA_INVITE_JOIN, botInviteJoinKey, botSlotGroupsKey, inviteRegion } = require('@easecab/shared');
const { GONE_CODES, inviteErrorCode } = require('./inviteCatcher');

const HOUR_MS = 60 * 60 * 1000;
const IST_OFFSET_MS = 5.5 * HOUR_MS;
const between = (min, max, random) => Math.round(min + random() * (max - min));

/** When a number that joins on `day` (IST, YYYY-MM-DD) may join again: 1-3 days off, then a random morning time. */
function nextJoinDay(day, random) {
  const rest = WA_INVITE_JOIN.REST_DAYS_MIN + Math.floor(random() * (WA_INVITE_JOIN.REST_DAYS_MAX - WA_INVITE_JOIN.REST_DAYS_MIN + 1));
  const start = Date.parse(day) - IST_OFFSET_MS + ((rest + 1) * 24 + WA_INVITE_JOIN.START_HOUR_IST) * HOUR_MS;
  return start + between(0, WA_INVITE_JOIN.START_JITTER_MS, random);
}

/**
 * Auto-joiner for caught group links: each number switched on in admin → Group Links joins
 * NEW groups, northern names first, then all-India / unclear ones, biggest first, ~2 an hour in
 * IST daytime, up to DAILY_MAX a day with random days off between, and MAX_GROUPS in all. Groups clearly elsewhere stay NEW,
 * unjoined. With `backups` (on hold) it then joins backup groups, and numbers that are off ask
 * for links of those but never join. Each number has its own Redis hash
 * (count, next turn, cooldown) so a restart never causes a burst. A rate-limit answer, or
 * MAX_FAILS refusals in a row, pauses that number for COOLDOWN_MS and messages the operator.
 *
 * @param {{ prisma: object, redis: object, logger: object, backups?: ?object, slots: () => string[],
 *   sockFor: (slot: string) => ?object, notify?: ?((text: string) => Promise<void>), random?: () => number }} deps
 */
function createInviteJoiner({ prisma, redis, logger, backups, slots, sockFor, notify, random = Math.random }) {
  let running = false;
  const save = (slot, fields) => redis.hset(botInviteJoinKey(slot), fields);

  async function pause(slot, now, code) {
    await save(slot, { pausedUntil: now + WA_INVITE_JOIN.COOLDOWN_MS, fails: 0 });
    logger.warn({ slot, errCode: code }, 'invite auto-join paused');
    const days = WA_INVITE_JOIN.COOLDOWN_MS / (24 * 60 * 60 * 1000);
    if (!notify) return;
    const row = await prisma.waSession.findUnique({ where: { slot }, select: { name: true } });
    await notify(`⚠️ EaseCab: WhatsApp refused group joins or link requests on ${row?.name || slot} (code ${code || 'none'}). Paused for ${days} days on that number.`);
  }

  /** Take a link off the list. A backup's link belongs to a group we are in: only backups skip it. */
  function shelve(link, status, field, retryAt) {
    if (link.backup) return backups.skip(field, retryAt);
    return prisma.waInviteLink.updateMany({ where: { id: link.id }, data: { status } });
  }

  /** @returns {Promise<boolean>} false = this link can't be joined, the turn is still free */
  async function previewOk(slot, link, sock, now) {
    try {
      await sock.groupGetInviteInfo(link.code);
      return true;
    } catch (err) {
      const code = inviteErrorCode(err);
      logger.warn({ err: err.message, errCode: code, slot }, 'invite auto-join preview failed');
      if (code === WA_INVITE_JOIN.RATE_LIMIT_CODE) await pause(slot, now, code);
      else if (GONE_CODES.has(code)) await shelve(link, WA_INVITE_STATUS.INVALID, link.code);
      else if (code) await shelve(link, WA_INVITE_STATUS.LATER, link.groupJid, now + WA_INVITE_JOIN.LOCKED_RETRY_MS); // e.g. 436 growth-locked
      return false; // no code = dropped socket / timeout: try again later
    }
  }

  /** In the group, or the request is sent: no other number of ours needs it. */
  function done(link, status) {
    if (link.backup) return backups.skip(link.groupJid); // never re-join a group that later removes us
    return prisma.waInviteLink.updateMany({ where: { groupJid: link.groupJid, status: WA_INVITE_STATUS.NEW }, data: { status } });
  }

  async function joinFailed(slot, link, err, fails, now) {
    const code = inviteErrorCode(err);
    logger.warn({ err: err.message, errCode: code, slot }, 'invite auto-join refused');
    if (!code) return; // our connection dropped: not WhatsApp saying no
    if (code === WA_INVITE_JOIN.RATE_LIMIT_CODE) await pause(slot, now, code); // the link stays
    else if (code === WA_INVITE_JOIN.ALREADY_IN_CODE) await done(link, WA_INVITE_STATUS.JOINED);
    else if (code === WA_INVITE_JOIN.ALREADY_ASKED_CODE) await done(link, WA_INVITE_STATUS.REQUESTED);
    else {
      await shelve(link, WA_INVITE_STATUS.LATER, link.groupJid);
      if (fails + 1 >= WA_INVITE_JOIN.MAX_FAILS) await pause(slot, now, code);
      else await save(slot, { fails: fails + 1 });
    }
  }

  async function join(slot, link, sock, fails, now) {
    let jid;
    try {
      jid = await sock.groupAcceptInvite(link.code);
    } catch (err) {
      await joinFailed(slot, link, err, fails, now);
      return;
    }
    // No jid back = the group's admin must approve us first.
    await done(link, jid ? WA_INVITE_STATUS.JOINED : WA_INVITE_STATUS.REQUESTED);
    await save(slot, { fails: 0 });
    logger.info({ slot, size: link.size, backup: Boolean(link.backup), approval: !jid }, 'invite auto-joined');
  }

  /** The number's state when it may act now (not paused, daytime, connected), else null. */
  async function ready(slot, now) {
    const s = await redis.hgetall(botInviteJoinKey(slot));
    if (now < Number(s.pausedUntil || 0)) return null;
    const ist = new Date(now + IST_OFFSET_MS);
    if (ist.getUTCHours() < WA_INVITE_JOIN.START_HOUR_IST || ist.getUTCHours() >= WA_INVITE_JOIN.END_HOUR_IST) return null;
    const sock = sockFor(slot);
    return sock && { s, sock, day: ist.toISOString().slice(0, 10) };
  }

  /** The next NEW group to join. ponytail: reads every NEW row (~300); store the region if that grows to thousands. */
  async function nextNew() {
    const rows = await prisma.waInviteLink.findMany({
      where: { status: WA_INVITE_STATUS.NEW, groupJid: { not: null }, size: { not: null } },
      orderBy: [{ size: 'desc' }, { id: 'asc' }], select: { id: true, code: true, groupJid: true, size: true, name: true },
    });
    return rows.find((r) => inviteRegion(r.name) === 0) || rows.find((r) => inviteRegion(r.name) === 1);
  }

  async function joinNext(slot, now) {
    const r = await ready(slot, now);
    if (!r || r.s.on !== '1' || now < Number(r.s.nextAt || 0)) return;
    const { s, sock, day } = r;
    if (s.day !== day && now < Number(s.nextDayAt || 0)) return; // day off
    const count = s.day === day ? Number(s.count || 0) : 0;
    if (count >= WA_INVITE_JOIN.DAILY_MAX) return;
    if ((await redis.scard(botSlotGroupsKey(slot))) >= WA_INVITE_JOIN.MAX_GROUPS) return;
    const link = (await nextNew()) || (backups && (await backups.pick(now)));
    if (!link || !(await previewOk(slot, link, sock, now))) return;
    // Spend the turn BEFORE joining: a crash mid-join must not retry at once.
    await save(slot, { nextAt: now + between(WA_INVITE_JOIN.GAP_MIN_MS, WA_INVITE_JOIN.GAP_MAX_MS, random), day, count: count + 1 });
    if (!count) await save(slot, { nextDayAt: nextJoinDay(day, random) });
    await join(slot, link, sock, Number(s.fails || 0), now);
  }

  /** Only numbers that are off ask: a spare is already in any group it could ask about. */
  async function askNext(slot, now) {
    const r = await ready(slot, now);
    if (!r || r.s.on === '1' || now < Number(r.s.nextAskAt || 0)) return;
    await save(slot, { nextAskAt: now + between(WA_INVITE_JOIN.ASK_GAP_MIN_MS, WA_INVITE_JOIN.ASK_GAP_MAX_MS, random) });
    const { rateLimited } = await backups.ask(slot, r.sock);
    if (rateLimited) await pause(slot, now, WA_INVITE_JOIN.RATE_LIMIT_CODE);
  }

  return {
    /** Called every TICK_MS; at most one join and one link request per number, one after another so two never take the same link. Never throws. @param {number} [now] */
    async tick(now = Date.now()) {
      if (running) return;
      running = true;
      for (const slot of slots()) {
        try {
          await joinNext(slot, now);
          if (backups) await askNext(slot, now);
        } catch (err) {
          logger.warn({ err: err.message, slot }, 'invite auto-join tick failed');
        }
      }
      running = false;
    },
  };
}

module.exports = { createInviteJoiner };
