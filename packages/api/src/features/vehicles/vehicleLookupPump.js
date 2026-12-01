'use strict';

const { VEHICLE_LOOKUP } = require('@easecab/shared');
const { NodeDownError } = require('./lookupClient');

/**
 * Every PUMP_INTERVAL_MS: hand one due vehicle to each lookup node, store results. Root never looks up itself.
 * @param {{ repo: object, lookup: object, service: object, notifyFound: (userIds: string[], regnNo: string) => Promise<void>, logger?: object }} deps
 */
function createVehicleLookupPump({ repo, lookup, service, notifyFound, logger = console }) {
  let running = false;

  async function one(vehicle, nodeIdx, now) {
    let result;
    try {
      result = await lookup.checkpost(vehicle.regnNo, nodeIdx, vehicle.chassis5);
    } catch (err) {
      if (!(err instanceof NodeDownError)) throw err;
      logger.warn({ vehicleId: vehicle.id, err: err.message }, 'lookup node down, requeued');
      await repo.queueLookup(vehicle.id, new Date(now.getTime() + VEHICLE_LOOKUP.NODE_DOWN_RETRY_MIN * 60000));
      return;
    }
    const { found } = await service.applyLookup(vehicle, result, now);
    if (found) await notifyFound(await repo.ownerIds(vehicle.id), vehicle.regnNo);
  }

  return {
    async tick(now = new Date()) {
      if (running || lookup.nodeCount === 0) return; // ponytail: overlapping ticks skipped; node holds GAP_SEC when it has no proxy
      running = true;
      try {
        const due = await repo.findDue(now, lookup.nodeCount);
        await Promise.all(due.map((v, i) => one(v, i, now)));
      } finally {
        running = false;
      }
    },
  };
}

module.exports = { createVehicleLookupPump };
