'use strict';

const { LOOKUP_RESULT, VEHICLE_DOC, VEHICLE_DOC_SOURCE, VEHICLE_LOOKUP } = require('@easecab/shared');

/** Plates Checkpost has no data for (CH: no border tax), so the node reads Vahan + PUC instead. */
const isVahanOnly = (regnNo) => VEHICLE_LOOKUP.VAHAN_ONLY_PREFIXES.some((p) => regnNo.startsWith(p));

/**
 * Pay Your Tax (tax, fitness, regn date) + PUC portal. Insurance and permit stay unknown.
 * @param {{ chassis: { check: Function }, puc: { validity: Function }, logger?: object }} deps
 */
function createVahanFallback({ chassis, puc, logger = console }) {
  /** @returns {Promise<{ status: string, source?: string, dates?: object, regnDate?: string|null, category?: null }>} */
  async function lookup(regnNo, chassis5) {
    if (!chassis5) return { status: LOOKUP_RESULT.BLOCKED }; // saved before chassis5 was stored: driver re-adds the vehicle
    const t = await chassis.check(regnNo, chassis5);
    if (t.notFound) return { status: LOOKUP_RESULT.NOT_FOUND };
    if (!t.match) return { status: LOOKUP_RESULT.BLOCKED };
    const pucUpto = await puc.validity(regnNo, chassis5).catch((err) => {
      logger.error({ msg: err.message }, 'puc portal error'); // message only: never regn/chassis
      return null;
    });
    const all = { [VEHICLE_DOC.TAX]: t.taxUpto, [VEHICLE_DOC.FITNESS]: t.fitUpto, [VEHICLE_DOC.PUC]: pucUpto };
    const dates = Object.fromEntries(Object.entries(all).filter(([, d]) => d)); // a missed read never wipes a stored date
    return { status: LOOKUP_RESULT.OK, source: VEHICLE_DOC_SOURCE.VAHAN_TAX, dates, regnDate: t.regnDate, category: null };
  }
  return { lookup };
}

module.exports = { createVahanFallback, isVahanOnly };
