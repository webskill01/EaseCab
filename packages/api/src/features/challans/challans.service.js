'use strict';

const { AppError, ERROR_CODES, CHALLAN, CHALLAN_CHECK, LOOKUP_RESULT, isPendingChallan } = require('@easecab/shared');

const MAX_PHOTO_BYTES = 400 * 1024; // node shrinks to ~100 KB; anything bigger is not ours
const MAX_PHOTOS = 4;
const TEXT_MAX = 300;
const photoKey = (vehicleId, challanNo, i) => `challans/${vehicleId}/${challanNo.replace(/[^\w-]/g, '')}-${i}.jpg`;
const clip = (s) => (s === null || s === undefined ? null : String(s).slice(0, TEXT_MAX));

/** Node output is written to the DB and R2: keep only known fields, sized. */
function clean(c) {
  return { challanNo: String(c.challanNo).slice(0, 40), issuedOn: /^\d{4}-\d{2}-\d{2}$/.test(c.issuedOn || '') ? c.issuedOn : null, state: clip(c.state), amount: Number.isInteger(c.amount) ? c.amount : null, status: clip(c.status) || 'Unknown', offence: clip(c.offence), section: clip(c.section), location: clip(c.location) };
}

/**
 * Challan check (Phase 33).
 * @param {{ repo: object, r2: object|null, incr: (key: string[], windowSec: number) => Promise<number> }} deps
 */
function createChallansService({ repo, r2, incr }) {
  const dropPhotos = (keys) => Promise.all(keys.map((key) => r2?.deleteObject({ key })));

  async function present(v, now) {
    const stale = v.challanStatus === CHALLAN_CHECK.NEVER || (v.challanStatus === CHALLAN_CHECK.OK && (!v.challanCheckedAt || now - v.challanCheckedAt > CHALLAN.CACHE_SEC * 1000));
    if (stale) await repo.queue(v.id, now);
    const pending = v.challans.filter((c) => isPendingChallan(c.status));
    return { id: v.id, regnNo: v.regnNo, checkStatus: stale ? CHALLAN_CHECK.QUEUED : v.challanStatus, checkedAt: v.challanCheckedAt, pendingCount: pending.length, pendingAmount: pending.reduce((s, c) => s + (c.amount || 0), 0), challans: v.challans.map(({ photoKeys, ...c }) => ({ ...c, pending: isPendingChallan(c.status) })) }; // R2 keys never leave the API
  }

  async function withPhotos(c) {
    const photos = r2 ? await Promise.all(c.photoKeys.map((key) => r2.presignGet({ key, expiresIn: CHALLAN.PHOTO_URL_SEC }))) : [];
    const { photoKeys, ...rest } = c;
    return { ...rest, pending: isPendingChallan(c.status), photos };
  }

  async function savePhotos(vehicleId, saved, incoming) {
    for (const c of incoming) {
      const shots = (c.photos || []).slice(0, MAX_PHOTOS).map((b) => Buffer.from(b, 'base64')).filter((b) => b.length > 0 && b.length <= MAX_PHOTO_BYTES);
      if (!r2 || !shots.length || !isPendingChallan(c.status)) continue;
      const keys = shots.map((_, i) => photoKey(vehicleId, c.challanNo, i));
      await Promise.all(shots.map((body, i) => r2.putObject({ key: keys[i], body, contentType: 'image/jpeg' })));
      await repo.setPhotos(saved.find((s) => s.challanNo === c.challanNo).id, keys);
    }
  }

  return {
    async list(userId, now = new Date()) { return Promise.all((await repo.listForUser(userId)).map((v) => present(v, now))); },

    async get(userId, vehicleId, now = new Date()) {
      const v = await repo.findForUser(userId, vehicleId);
      if (!v) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      const out = await present(v, now);
      return { ...out, challans: await Promise.all(v.challans.map(withPhotos)) };
    },

    /** "Check again": 1/hour per vehicle per user. */
    async checkAgain(userId, vehicleId, now = new Date()) {
      if (!(await repo.findForUser(userId, vehicleId))) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      if (await incr(['challans', 'check', userId, vehicleId], CHALLAN.CHECK_AGAIN_SEC) > 1) throw AppError.fromCode(ERROR_CODES.RATE_LIMITED);
      await repo.queue(vehicleId, now);
      return { queued: true };
    },

    /**
     * Store one node result. Failure keeps the last list and re-queues itself up to
     * CHALLAN.RETRY_MIN.length times (a read, so retrying is free), then every CACHE_SEC. Opening the screen never re-queues a
     * failure, so retries stay with the background pump.
     */
    async applyCheck(vehicle, result, now = new Date()) {
      if (result.status !== LOOKUP_RESULT.OK) {
        const tries = await incr(['challans', 'retry', vehicle.id], CHALLAN.RETRY_WINDOW_SEC);
        const min = CHALLAN.RETRY_MIN[tries - 1];
        return repo.setCheck(vehicle.id, { challanStatus: CHALLAN_CHECK.FAILED, challanNextAt: new Date(now.getTime() + (min ? min * 60000 : CHALLAN.CACHE_SEC * 1000)) });
      }
      const incoming = (result.challans || []).filter((c) => c && c.challanNo).map((c) => ({ ...clean(c), photos: c.photos }));
      const old = await repo.listByVehicle(vehicle.id);
      const byNo = new Map(incoming.map((c) => [c.challanNo, c]));
      const gone = old.filter((o) => !byNo.has(o.challanNo));
      const paid = old.filter((o) => byNo.has(o.challanNo) && !isPendingChallan(byNo.get(o.challanNo).status) && o.photoKeys.length);
      await dropPhotos([...gone, ...paid].flatMap((o) => o.photoKeys));
      await repo.deleteChallans(gone.map((o) => o.id));
      const saved = await repo.saveChallans(vehicle.id, incoming.map(({ photos, ...c }) => ({ ...c, ...(isPendingChallan(c.status) ? {} : { photoKeys: [] }) })), now);
      await savePhotos(vehicle.id, saved, incoming);
      return repo.setCheck(vehicle.id, { challanStatus: CHALLAN_CHECK.OK, challanCheckedAt: now, challanNextAt: null });
    },

    /** Called when a driver switches Challan off / removes the vehicle: wipe once nobody watches it. */
    async dropIfUnwatched(vehicleId) {
      if (await repo.watchers(vehicleId) > 0) return;
      const rows = await repo.listByVehicle(vehicleId);
      await dropPhotos(rows.flatMap((r) => r.photoKeys));
      await repo.deleteChallans(rows.map((r) => r.id));
      await repo.setCheck(vehicleId, { challanStatus: CHALLAN_CHECK.NEVER, challanCheckedAt: null, challanNextAt: null });
    },
  };
}

module.exports = { createChallansService };
