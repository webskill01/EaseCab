'use strict';

const { VEHICLE_REMINDER, daysLeft, istToday, istAt, DAY_MS, IST_MS } = require('@easecab/shared');

const DOC_LABEL = Object.freeze({ ins: 'Insurance', fit: 'Fitness', puc: 'PUC', tax: 'Road tax', pmt: 'Permit' });
const istHour = (now) => new Date(now.getTime() + IST_MS).getUTCHours();
const PAPERS_READY_TITLE = 'Papers mil gaye';

/** Push copy in Hinglish (user 2026-11-30); phrased without gendered verbs so it fits every paper. */
function copy(docType, regnNo, left) {
  const label = DOC_LABEL[docType];
  return left === 0
    ? { title: `${label}: aaj aakhri din`, body: `${regnNo} — ${label} aaj khatam. Renew karwa lo taaki gaadi chalti rahe.` }
    : { title: `${label}: ${left} din baaki`, body: `${regnNo} — ${label} ${left} din mein khatam. Time pe renew karwa lo.` };
}

/** Is `left` one of this owner's chosen days for this doc? Missing prefs = on, all days. */
function wants(alerts, docType, left) {
  const pref = alerts?.[docType];
  if (pref && !pref.on) return false;
  return (pref?.days ?? VEHICLE_REMINDER.DAYS).includes(left);
}

/**
 * Push `data` to one user's devices and prune dead tokens.
 * @returns {Promise<number>} 1 if a push went out, else 0
 */
async function pushToUser(userId, data, { pushRepo, pushSender }) {
  const tokens = await pushRepo.findUserTokens(userId);
  if (tokens.length === 0) return 0;
  const { staleTokens } = await pushSender.sendToTokens({ tokens, data });
  if (staleTokens.length) await pushRepo.pruneTokens(staleTokens);
  return 1;
}

/**
 * "Papers found" push to each owner of a vehicle whose lookup just succeeded.
 * @param {{ userIds: string[], regnNo: string, pushRepo: object, pushSender: object }} deps
 */
async function notifyPapersReady({ userIds, regnNo, pushRepo, pushSender }) {
  const data = {
    type: VEHICLE_REMINDER.TYPE,
    source: VEHICLE_REMINDER.SOURCE,
    url: VEHICLE_REMINDER.URL,
    title: PAPERS_READY_TITLE,
    body: `${regnNo} — Insurance aur baaki papers ki dates aa gayi. Dekhne ke liye tap karo.`,
  };
  for (const userId of userIds) await pushToUser(userId, data, { pushRepo, pushSender });
}

/**
 * 09:00–21:00 IST sweep. A doc is only reminded about when its date was re-read today (IST); otherwise the vehicle
 * is queued for the pump and the next sweep tries again. Renewed (date moved) → it simply no longer matches a day.
 */
function createVehicleReminderService({ repo, pushRepo, pushSender, isMember, logger = console }) {
  async function sendOne(owner, d, left) {
    if (!wants(owner.alerts, d.type, left) || !(await isMember(owner.userId))) return 0;
    const validUpto = d.validUpto.toISOString().slice(0, 10);
    if (!(await repo.claimReminder({ userVehicleId: owner.id, docType: d.type, validUpto, day: left }))) return 0;
    const data = { type: VEHICLE_REMINDER.TYPE, source: VEHICLE_REMINDER.SOURCE, url: `${VEHICLE_REMINDER.URL}/${d.vehicle.id}`, ...copy(d.type, d.vehicle.regnNo, left) };
    return pushToUser(owner.userId, data, { pushRepo, pushSender });
  }

  return {
    /** @returns {Promise<{ sent: number, queued: number }>} */
    async sweep(now = new Date()) {
      const h = istHour(now);
      if (h < VEHICLE_REMINDER.SEND_HOUR_IST || h >= VEHICLE_REMINDER.LAST_HOUR_IST) return { sent: 0, queued: 0 };
      const today = istToday(now);
      const maxDay = Math.max(...VEHICLE_REMINDER.DAYS);
      const docs = await repo.findExpiring(today, new Date(Date.parse(today) + maxDay * DAY_MS).toISOString().slice(0, 10));
      const startOfDay = istAt(today, 0);
      let sent = 0;
      const stale = new Set();
      for (const d of docs) {
        const left = daysLeft(d.validUpto.toISOString().slice(0, 10), now);
        if (!VEHICLE_REMINDER.DAYS.includes(left)) continue;
        if (d.fetchedAt < startOfDay) {
          // Queue only if not looked up yet today: a lookup that already ran (and failed) has its own retry ladder
          // (30m/2h/6h) in nextLookupAt, and re-queueing every sweep would override it and hammer the portal.
          if (!d.vehicle.lastLookupAt || d.vehicle.lastLookupAt < startOfDay) stale.add(d.vehicle.id);
          continue;
        }
        for (const owner of d.vehicle.owners) sent += await sendOne(owner, d, left);
      }
      for (const id of stale) await repo.queueLookup(id, now);
      if (stale.size) logger.info({ count: stale.size }, 'vehicle reminders waiting on recheck');
      return { sent, queued: stale.size };
    },
  };
}

module.exports = { createVehicleReminderService, notifyPapersReady };
