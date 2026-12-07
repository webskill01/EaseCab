'use strict';

const { RENEWAL_REMINDER, DAY_PASS_REMINDER, isSubscriptionActive } = require('@easecab/shared');

const HOUR_MS = 3_600_000;
const IST = 'Asia/Kolkata';

/** Current hour (0–23) in IST. */
function istHour(now) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: IST, hour: '2-digit', hourCycle: 'h23' }).format(now));
}

/** "21 Nov" in IST — the expiry date shown in the push body. */
function istDate(d) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: IST, day: 'numeric', month: 'short' }).format(d);
}

/** "12:50 pm" in IST — the pass end time shown in the push body. */
function istTime(d) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit', hour12: true }).format(d);
}

/** Token rows → Map(userId → { ...first row, tokens }). */
function groupByUser(rows) {
  const byUser = new Map();
  for (const r of rows) {
    const u = byUser.get(r.userId) || { ...r, tokens: [] };
    u.tokens.push(r.deviceToken);
    byUser.set(r.userId, u);
  }
  return byUser;
}

/**
 * Renewal reminder sweep (Phase 21.3). server.js runs `sweep()` on an interval. Sends one
 * push per paid period to every device of members whose window ends within LEAD_HOURS,
 * only during IST daytime. Users with no push token simply never appear in the query.
 *
 * @param {object} deps
 * @param {ReturnType<import('./push.repository').createPushRepository>} deps.repo
 * @param {{ sendToTokens: Function }} deps.pushSender
 */
function createRenewalReminderService({ repo, pushSender }) {
  async function send(tokens, data, out) {
    const { successCount, staleTokens } = await pushSender.sendToTokens({ tokens, data });
    out.users += 1;
    out.sent += successCount;
    if (staleTokens.length > 0) out.pruned += await repo.pruneTokens(staleTokens);
  }

  return {
    /**
     * Phase 39: "about 1 hour left" on a ₹49 day pass, once per pass end time. Runs on the
     * renewal timer. Skips anyone who went monthly during the pass.
     * @param {Date} [now] @returns {Promise<{ users: number, sent: number, pruned: number }>}
     */
    async sweepPasses(now = new Date()) {
      const out = { users: 0, sent: 0, pruned: 0 };
      const hour = istHour(now);
      if (hour < DAY_PASS_REMINDER.SEND_HOUR_START_IST || hour >= DAY_PASS_REMINDER.SEND_HOUR_END_IST) return out;
      const rows = await repo.findPassEndingTokens({ from: now, to: new Date(now.getTime() + DAY_PASS_REMINDER.LEAD_MS) });
      for (const [userId, u] of groupByUser(rows)) {
        if (isSubscriptionActive(u, now)) continue;
        if (!(await repo.claimPassReminder({ userId, until: u.until }))) continue;
        await send(u.tokens, {
          type: DAY_PASS_REMINDER.TYPE,
          source: DAY_PASS_REMINDER.SOURCE,
          title: DAY_PASS_REMINDER.TITLE,
          body: DAY_PASS_REMINDER.BODY.replace('{time}', istTime(u.until)),
          url: DAY_PASS_REMINDER.CLICK_PATH,
          action: DAY_PASS_REMINDER.ACTION,
        }, out);
      }
      return out;
    },

    /** @param {Date} [now] @returns {Promise<{ users: number, sent: number, pruned: number }>} */
    async sweep(now = new Date()) {
      const out = { users: 0, sent: 0, pruned: 0 };
      const hour = istHour(now);
      if (hour < RENEWAL_REMINDER.SEND_HOUR_START_IST || hour >= RENEWAL_REMINDER.SEND_HOUR_END_IST) return out;

      const rows = await repo.findRenewalDueTokens({ from: now, to: new Date(now.getTime() + RENEWAL_REMINDER.LEAD_HOURS * HOUR_MS) });
      const byUser = new Map();
      for (const r of rows) {
        const u = byUser.get(r.userId) || { expiresAt: r.expiresAt, tokens: [] };
        u.tokens.push(r.deviceToken);
        byUser.set(r.userId, u);
      }

      for (const [userId, { expiresAt, tokens }] of byUser) {
        if (!(await repo.claimRenewalReminder({ userId, expiresAt }))) continue;
        const { successCount, staleTokens } = await pushSender.sendToTokens({
          tokens,
          data: {
            type: RENEWAL_REMINDER.TYPE,
            source: RENEWAL_REMINDER.SOURCE,
            title: RENEWAL_REMINDER.TITLE,
            body: RENEWAL_REMINDER.BODY.replace('{date}', istDate(expiresAt)),
            url: RENEWAL_REMINDER.CLICK_PATH,
            action: RENEWAL_REMINDER.ACTION,
          },
        });
        out.users += 1;
        out.sent += successCount;
        if (staleTokens.length > 0) out.pruned += await repo.pruneTokens(staleTokens);
      }
      return out;
    },
  };
}

module.exports = { createRenewalReminderService };
