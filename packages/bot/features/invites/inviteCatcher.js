'use strict';

const { WA_INVITES, WA_INVITE_STATUS, extractInviteCodes, isSpamGroupName } = require('@easecab/shared');

// WhatsApp's answer for a revoked / expired / unknown invite (Boom status codes).
// Avoided / joined / dead links are never looked up again.
const OPEN = [WA_INVITE_STATUS.NEW, WA_INVITE_STATUS.REQUESTED, WA_INVITE_STATUS.LATER];
const PREVIEW_STATUSES = new Set(OPEN);
// Spam names are auto-avoided only while nobody has acted on them (a Join request stays).
const AUTO_AVOID = [WA_INVITE_STATUS.NEW, WA_INVITE_STATUS.LATER];
const GONE_CODES = new Set([400, 401, 404, 406, 410]); // 400 bad-request = reset link (seen live 2026-11-19)

/**
 * WhatsApp's own code for a failed invite call (Baileys puts it in err.data), else null. Boom's
 * output.statusCode is Baileys' own (428 connection closed, 408 timeout) and says nothing about the link.
 */
const inviteErrorCode = (err) => Number(err?.data) || null;

/**
 * Group-link catcher (Phase 29). Every group message on every session goes through
 * `see`; chat.whatsapp.com invite codes are upserted once into wa_invite_links (a
 * re-sighting only bumps seenCount, at most once per RESEEN_WINDOW_MS per code). A NEW
 * code is previewed with groupGetInviteInfo — an IQ query, nothing is sent to any chat —
 * on the socket that saw it, one at a time RESOLVE_GAP_MS apart, to learn the group's
 * name, size and jid. A jid one of our sessions is already in → joined straight away.
 * Trading / investment spam names are avoided by the bot itself, and open links are
 * re-previewed once a day (recheck) so a group that died later is marked invalid.
 *
 * @param {{ prisma: object, logger: { info: Function, warn: Function }, isKnownGroup: (jid: string) => boolean }} deps
 */
function createInviteCatcher({ prisma, logger, isKnownGroup }) {
  const seenAt = new Map(); // code → ms of the last DB write
  const queue = [];
  let draining = false;
  let lastSock = null; // any live socket, for the recheck sweep

  function fresh(code, now) {
    const last = seenAt.get(code);
    if (last && now - last < WA_INVITES.RESEEN_WINDOW_MS) return false;
    if (seenAt.size >= WA_INVITES.SEEN_CACHE_MAX) seenAt.clear(); // ponytail: crude cap, the DB still dedups
    seenAt.set(code, now);
    return true;
  }

  async function resolve(code, sock) {
    try {
      const info = await sock.groupGetInviteInfo(code);
      const joined = info && info.id && isKnownGroup(info.id);
      await prisma.waInviteLink.updateMany({
        where: { code },
        data: {
          groupJid: info?.id || null, name: info?.subject ? info.subject.replaceAll('\u0000', '') : null,
          size: Number.isInteger(info?.size) ? info.size : null, resolvedAt: new Date(),
          ...(joined ? { status: WA_INVITE_STATUS.JOINED } : {}),
        },
      });
      if (!joined && isSpamGroupName(info?.subject)) {
        await prisma.waInviteLink.updateMany({ where: { code, status: { in: AUTO_AVOID } }, data: { status: WA_INVITE_STATUS.AVOIDED } });
      }
    } catch (err) {
      const errCode = inviteErrorCode(err); // not `code`: that is the invite code below
      if (!GONE_CODES.has(errCode)) {
        logger.warn({ err: err.message, errCode }, 'invite preview failed; left unresolved');
        // a recheck that fails (436 growth-locked, dropped socket) waits a full day, not every sweep; first previews stay null → retried on next sighting
        return prisma.waInviteLink.updateMany({ where: { code, resolvedAt: { not: null } }, data: { resolvedAt: new Date() } })
          .catch((e) => logger.warn({ err: e.message }, 'could not bump invite recheck'));
      }
      await prisma.waInviteLink.updateMany({ where: { code }, data: { status: WA_INVITE_STATUS.INVALID, resolvedAt: new Date() } })
        .catch((e) => logger.warn({ err: e.message }, 'could not mark invite invalid'));
    }
  }

  async function drain() {
    if (draining) return;
    draining = true;
    try {
      while (queue.length) {
        const { code, sock } = queue.shift();
        if (sock.user) await resolve(code, sock); // that session went away → stays unresolved
        await new Promise((r) => setTimeout(r, WA_INVITES.RESOLVE_GAP_MS).unref?.());
      }
    } finally {
      draining = false;
    }
  }

  /** Upsert one code; queue a preview while it is still unresolved (new row, or an earlier preview failed). */
  async function record(code, groupId, sock, now) {
    const at = new Date(now);
    const row = await prisma.waInviteLink.upsert({
      where: { code },
      create: { code, sourceGroupJid: groupId, firstSeenAt: at, lastSeenAt: at },
      update: { seenCount: { increment: 1 }, lastSeenAt: at },
      select: { status: true, resolvedAt: true },
    });
    // ponytail: retry rides on re-sightings (≤ once per RESEEN_WINDOW_MS per code), no retry timer
    if (!row.resolvedAt && PREVIEW_STATUSES.has(row.status) && sock && queue.length < WA_INVITES.RESOLVE_QUEUE_MAX) {
      queue.push({ code, sock });
      drain().catch((err) => logger.warn({ err: err.message }, 'invite preview queue failed'));
    }
  }

  return {
    /**
     * Catch invite links in one group message. Never throws (the message listener must survive).
     * @param {string} text @param {string} groupId @param {object} [sock] the session's socket
     */
    async see(text, groupId, sock) {
      if (sock && sock.user) lastSock = sock;
      if (!text || !text.includes('chat.whatsapp.com')) return;
      const now = Date.now();
      for (const code of extractInviteCodes(text)) {
        if (!fresh(code, now)) continue;
        try {
          await record(code, groupId, sock, now);
        } catch (err) {
          logger.warn({ err: err.message }, 'could not record invite link');
        }
      }
    },

    /**
     * Dead-link sweep: re-preview the open links looked at longest ago (over RECHECK_AFTER_MS), a
     * batch at a time, through the same one-at-a-time queue. Gone → invalid; spam name → avoided.
     * Never throws. @param {number} [now]
     */
    async recheck(now = Date.now()) {
      if (!lastSock || !lastSock.user) return;
      try {
        const rows = await prisma.waInviteLink.findMany({
          where: { status: { in: OPEN }, resolvedAt: { lt: new Date(now - WA_INVITES.RECHECK_AFTER_MS) } },
          orderBy: { resolvedAt: 'asc' }, take: WA_INVITES.RECHECK_BATCH, select: { code: true },
        });
        for (const { code } of rows) if (queue.length < WA_INVITES.RESOLVE_QUEUE_MAX) queue.push({ code, sock: lastSock });
        drain().catch((err) => logger.warn({ err: err.message }, 'invite recheck queue failed'));
      } catch (err) {
        logger.warn({ err: err.message }, 'invite recheck failed');
      }
    },

    /** Startup: avoid already-previewed spam names still sitting in New / Later. Never throws. */
    async avoidSpam() {
      try {
        const rows = await prisma.waInviteLink.findMany({ where: { status: { in: AUTO_AVOID }, name: { not: null } }, select: { id: true, name: true } });
        const ids = rows.filter((r) => isSpamGroupName(r.name)).map((r) => r.id);
        if (ids.length) await prisma.waInviteLink.updateMany({ where: { id: { in: ids } }, data: { status: WA_INVITE_STATUS.AVOIDED } });
        if (ids.length) logger.info({ count: ids.length }, 'spam invite links avoided');
      } catch (err) {
        logger.warn({ err: err.message }, 'could not avoid spam invite links');
      }
    },

    /**
     * A session is (now) in these groups → their new / requested / later / dead links are joined. Avoided ones stay avoided.
     * @param {string[]} jids
     */
    async markJoined(jids) {
      if (!jids.length) return;
      try {
        await prisma.waInviteLink.updateMany({
          where: { groupJid: { in: jids }, status: { in: [WA_INVITE_STATUS.NEW, WA_INVITE_STATUS.REQUESTED, WA_INVITE_STATUS.LATER, WA_INVITE_STATUS.INVALID] } },
          data: { status: WA_INVITE_STATUS.JOINED },
        });
      } catch (err) {
        logger.warn({ err: err.message }, 'could not mark invite links joined');
      }
    },
  };
}

module.exports = { createInviteCatcher, GONE_CODES, inviteErrorCode };
