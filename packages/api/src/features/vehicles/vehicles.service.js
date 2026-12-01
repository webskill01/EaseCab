'use strict';

const {
  AppError, ERROR_CODES, VEHICLE_DOC, VEHICLE_LOOKUP, VEHICLE_LOOKUP_STATUS, VEHICLE_REMINDER, LOOKUP_RESULT, VEHICLE_DOC_SOURCE,
  daysLeft, docTone, istAt, VEHICLE_DOC_TONE, DAY_MS,
} = require('@easecab/shared');

const MIN = 60000;
const CATEGORY_RE = /^[A-Z0-9]{1,10}$/; // node output is written to the DB: re-check

/** Retry time for the nth consecutive failure (1-based), or null when the ladder is spent. */
function retryAt(fails, now) {
  const ladder = VEHICLE_LOOKUP.RETRY_MIN;
  if (fails <= ladder.length) return new Date(now.getTime() + ladder[fails - 1] * MIN);
  if (fails <= ladder.length + VEHICLE_LOOKUP.DAILY_RETRIES) return new Date(now.getTime() + DAY_MS);
  return null;
}

/** Next scheduled recheck after a good read: monthly, before the next reminder day, or +3 d per expired doc. */
function nextLookupAfter(dates, now) {
  let next = now.getTime() + VEHICLE_LOOKUP.MONTHLY_DAYS * DAY_MS;
  for (const iso of Object.values(dates)) {
    const left = daysLeft(iso, now);
    if (left === null) continue;
    if (left < 0) { next = Math.min(next, now.getTime() + VEHICLE_LOOKUP.AFTER_EXPIRY_DAYS * DAY_MS); continue; }
    const day = VEHICLE_REMINDER.DAYS.find((d) => d < left);
    if (day === undefined) continue;
    const reminderIso = new Date(Date.parse(iso) - day * DAY_MS).toISOString().slice(0, 10);
    next = Math.min(next, istAt(reminderIso, VEHICLE_LOOKUP.PRE_REMINDER_HOUR_IST).getTime());
  }
  return new Date(next);
}

/** Shape for the API: docs with daysLeft + tone, and the vehicle's due count. */
function present(v, now = new Date()) {
  const documents = v.documents.map((d) => { const left = daysLeft(d.validUpto, now); return { ...d, daysLeft: left, tone: docTone(left) }; });
  const dueCount = documents.filter((d) => d.tone === VEHICLE_DOC_TONE.EXPIRED || d.tone === VEHICLE_DOC_TONE.SOON).length;
  return { id: v.id, regnNo: v.regnNo, lookupStatus: v.lookupStatus, lastLookupAt: v.lastLookupAt, alerts: v.alerts, papersOn: v.papersOn, challanOn: v.challanOn, documents, dueCount };
}

/** Store one node result + schedule. @returns {Promise<{ found: boolean }>} found = insurance appeared after a miss. */
  async function applyLookup(repo, vehicle, result, now = new Date()) {
    if (result.status === LOOKUP_RESULT.NOT_FOUND) {
      await repo.saveLookup(vehicle.id, { status: VEHICLE_LOOKUP_STATUS.NOT_FOUND, fails: 0, nextLookupAt: null, now });
      return { found: false };
    }
    if (result.status !== LOOKUP_RESULT.OK) {
      const fails = vehicle.lookupFails + 1;
      await repo.saveLookup(vehicle.id, { status: VEHICLE_LOOKUP_STATUS.FAILED, fails, nextLookupAt: retryAt(fails, now), now });
      return { found: false };
    }
    // Vahan fallback (CH plates) never has insurance: complete = tax or fitness read
    const vahan = result.source === VEHICLE_DOC_SOURCE.VAHAN_TAX;
    const done = vahan ? Boolean(result.dates[VEHICLE_DOC.TAX] || result.dates[VEHICLE_DOC.FITNESS]) : Boolean(result.dates[VEHICLE_DOC.INSURANCE]);
    const fails = done ? 0 : vehicle.lookupFails + 1;
    const status = done ? VEHICLE_LOOKUP_STATUS.OK : VEHICLE_LOOKUP_STATUS.PARTIAL;
    const nextLookupAt = done ? nextLookupAfter(result.dates, now) : retryAt(fails, now);
    await repo.saveLookup(vehicle.id, { status, fails, nextLookupAt, regnDate: result.regnDate, category: CATEGORY_RE.test(result.category) ? result.category : null, dates: result.dates, source: vahan ? VEHICLE_DOC_SOURCE.VAHAN_TAX : VEHICLE_DOC_SOURCE.CHECKPOST, now });
    const wasMissing = [VEHICLE_LOOKUP_STATUS.PARTIAL, VEHICLE_LOOKUP_STATUS.FAILED].includes(vehicle.lookupStatus);
    return { found: done && wasMissing };
  }

/**
 * Vehicle papers (Phase 32).
 * @param {{ repo: object, lookup: object, isMember: (userId: string) => Promise<boolean>, incr: (key: string[], windowSec: number) => Promise<number>, onChallanOff?: (vehicleId: string) => Promise<void> }} deps
 */
function createVehiclesService({ repo, lookup, isMember, incr, onChallanOff = async () => {} }) {
  async function mustOwn(userId, vehicleId) {
    const v = await repo.findForUser(userId, vehicleId);
    if (!v) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
    return v;
  }

  return {
    async list(userId) { return (await repo.listForUser(userId)).map((v) => present(v)); },
    async get(userId, vehicleId) { return present(await mustOwn(userId, vehicleId)); },

    /** Verify chassis last 5 on VAHAN, then save with the ticked tools + queue the reads. */
    async add(userId, { regnNo, chassis5, papers = true, challan = true }, now = new Date()) {
      const member = await isMember(userId);
      const saved = await repo.hasForUser(userId, regnNo); // re-adding for the other tool is not a new vehicle
      if (!saved && await repo.countForUser(userId) >= (member ? VEHICLE_LOOKUP.MEMBER_MAX_VEHICLES : VEHICLE_LOOKUP.FREE_MAX_VEHICLES)) {
        if (!member) throw AppError.fromCode(ERROR_CODES.SUBSCRIPTION_EXPIRED); // web shows the membership gate
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Vehicle limit reached', 422);
      }
      if (await incr(['vehicles', 'add', userId], 86400) > VEHICLE_LOOKUP.ADD_PER_DAY) throw AppError.fromCode(ERROR_CODES.RATE_LIMITED);
      const res = await lookup.chassis(regnNo, chassis5);
      if (res.status === LOOKUP_RESULT.BLOCKED) throw new AppError(ERROR_CODES.INTERNAL_ERROR, 'Govt portal not responding', 503);
      if (res.notFound) throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Vehicle not found on Vahan', 422);
      if (!res.match) throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Chassis number does not match', 422);
      const { vehicleId } = await repo.saveForUser(userId, regnNo, now, { papers, challan, chassis5, regnDate: res.regnDate || null });
      return this.get(userId, vehicleId);
    },

    /** Member-only: free users keep their vehicles (the 2-vehicle cap can't be dodged by swapping). */
    async remove(userId, vehicleId) {
      if (!(await isMember(userId))) throw AppError.fromCode(ERROR_CODES.SUBSCRIPTION_EXPIRED);
      await mustOwn(userId, vehicleId);
      await repo.removeForUser(userId, vehicleId);
      await onChallanOff(vehicleId);
    },

    /** Switch RC Details / Challan for one saved vehicle. Last tool off = remove (member-only, like remove). */
    async setTools(userId, vehicleId, { papers, challan }, now = new Date()) {
      const v = await mustOwn(userId, vehicleId);
      const next = { papersOn: papers ?? v.papersOn, challanOn: challan ?? v.challanOn };
      if (!next.papersOn && !next.challanOn) { await this.remove(userId, vehicleId); return next; }
      await repo.setTools(v.userVehicleId, next, vehicleId, !v.challanOn && next.challanOn ? now : null);
      if (v.challanOn && !next.challanOn) await onChallanOff(vehicleId);
      return next;
    },

    /** Manual Refresh: 1/hour per vehicle per user, queued for the pump. */
    async refresh(userId, vehicleId, now = new Date()) {
      await mustOwn(userId, vehicleId);
      if (await incr(['vehicles', 'refresh', userId, vehicleId], VEHICLE_LOOKUP.REFRESH_WINDOW_SEC) > 1) throw AppError.fromCode(ERROR_CODES.RATE_LIMITED);
      await repo.queueLookup(vehicleId, now);
      return { queued: true };
    },

    /** Member-only: one doc's alert on/off + days. */
    async setAlerts(userId, vehicleId, { doc, on, days }) {
      if (!(await isMember(userId))) throw AppError.fromCode(ERROR_CODES.SUBSCRIPTION_EXPIRED);
      const v = await mustOwn(userId, vehicleId);
      const alerts = { ...v.alerts, [doc]: { on, days: [...new Set(days)].sort((a, b) => b - a) } };
      await repo.setAlerts(v.userVehicleId, alerts);
      return { alerts };
    },

    /** Store one node result + schedule. @returns {Promise<{ found: boolean }>} */
    applyLookup: (vehicle, result, now = new Date()) => applyLookup(repo, vehicle, result, now),
  };
}

module.exports = { createVehiclesService, nextLookupAfter, retryAt, present };
