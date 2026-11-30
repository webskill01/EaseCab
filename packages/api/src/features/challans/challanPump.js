'use strict';

const { VEHICLE_LOOKUP, LOOKUP_RESULT } = require('@easecab/shared');
const { NodeDownError } = require('../vehicles/lookupClient');

/**
 * Every CHALLAN.PUMP_INTERVAL_MS: one due vehicle → node /challan → store. Root never opens eChallan itself.
 * ponytail: one vehicle per tick on node 0; spread over nodes when there are more.
 * @param {{ repo: object, lookup: object, service: object, logger?: object }} deps
 */
function createChallanPump({ repo, lookup, service, logger = console }) {
  let running = false;
  return {
    async tick(now = new Date()) {
      if (running) return;
      running = true;
      try {
        const v = await repo.findDue(now);
        if (!v) return;
        const skip = (await repo.listByVehicle(v.id)).filter((c) => c.photoKeys.length).map((c) => c.challanNo);
        let result;
        const t0 = Date.now();
        try {
          result = await lookup.challan(v.regnNo, v.regnDate, skip);
        } catch (err) {
          if (!(err instanceof NodeDownError)) throw err;
          logger.warn({ vehicleId: v.id, err: err.message }, 'challan node down, requeued');
          return await repo.queue(v.id, new Date(now.getTime() + VEHICLE_LOOKUP.NODE_DOWN_RETRY_MIN * 60000));
        }
        // timing for tuning: node round trip incl. eChallan, captcha and photos (no regn logged)
        logger.info({ vehicleId: v.id, status: result.status, challans: result.challans?.length ?? 0, ms: Date.now() - t0 }, 'challan check done');
        if (result.status === LOOKUP_RESULT.BLOCKED) logger.warn({ vehicleId: v.id }, 'challan portal error');
        await service.applyCheck(v, result, now);
      } finally {
        running = false;
      }
    },
  };
}

module.exports = { createChallanPump };
