'use strict';

const { VEHICLE_DOC_TONE, VEHICLE_DOC_SOON_DAYS } = require('../constants/vehicleDocs');

const IST_MS = 330 * 60 * 1000;
const DAY_MS = 86400000;

/** Checkpost ms epoch (IST midnight) → 'YYYY-MM-DD' IST, or null when absent. */
function epochToIsoDate(ms) {
  if (!ms) return null;
  return new Date(Number(ms) + IST_MS).toISOString().slice(0, 10);
}

/** Today's IST calendar date as 'YYYY-MM-DD'. */
function istToday(now = new Date()) {
  return new Date(now.getTime() + IST_MS).toISOString().slice(0, 10);
}

/** Whole IST days from today to `isoDate` (0 = expires today, negative = expired). */
function daysLeft(isoDate, now = new Date()) {
  if (!isoDate) return null;
  return Math.round((Date.parse(isoDate) - Date.parse(istToday(now))) / DAY_MS);
}

/** Urgency tone for a days-left value. */
function docTone(days) {
  if (days === null || days === undefined) return VEHICLE_DOC_TONE.UNKNOWN;
  if (days < 0) return VEHICLE_DOC_TONE.EXPIRED;
  if (days <= VEHICLE_DOC_SOON_DAYS) return VEHICLE_DOC_TONE.SOON;
  return VEHICLE_DOC_TONE.VALID;
}

/** UTC instant of `hour`:00 IST on IST date `isoDate`. */
function istAt(isoDate, hour) {
  return new Date(Date.parse(isoDate) + hour * 3600000 - IST_MS);
}

module.exports = { epochToIsoDate, istToday, daysLeft, docTone, istAt, IST_MS, DAY_MS };
