'use strict';

/** Phase 32 vehicle papers. Codes are stored in vehicle_documents.type. */
const VEHICLE_DOC = Object.freeze({
  INSURANCE: 'ins', FITNESS: 'fit', PUC: 'puc', TAX: 'tax', PERMIT: 'pmt', // AITP left out on purpose (user 2026-11-30), not shown in mParivahan
});
const VEHICLE_DOC_TYPES = Object.freeze(Object.values(VEHICLE_DOC));

/** Checkpost VahanDtls field (ms epoch at IST midnight) for each doc. */
const CHECKPOST_DOC_FIELD = Object.freeze({
  ins: 'insUpto', fit: 'fitValid', puc: 'puccValidity', tax: 'taxValidity', pmt: 'permitUptoDate',
});

const VEHICLE_DOC_SOURCE = Object.freeze({ CHECKPOST: 'checkpost', VAHAN_TAX: 'vahan_tax' });

const VEHICLE_LOOKUP_STATUS = Object.freeze({
  PENDING: 'pending', // queued, never fetched yet
  OK: 'ok', // all dates the portal knows were read, insurance present
  PARTIAL: 'partial', // read but insurance empty — retry schedule runs
  FAILED: 'failed', // portal blocked / captcha failed — retry schedule runs
  NOT_FOUND: 'not_found', // portal says no such vehicle — no retries
});

/** Lookup node result codes (node → root). */
const LOOKUP_RESULT = Object.freeze({ OK: 'ok', BLOCKED: 'blocked', CAPTCHA_FAILED: 'captcha_failed', NOT_FOUND: 'not_found' });

const VEHICLE_LOOKUP = Object.freeze({
  GAP_SEC: 160, // server-IP fallback only (no LOOKUP_PROXY_URL): Vahan locks on the ~7th lookup in a sliding ~10 min (lockout 15 min); 120 s proven safe
  CAPTCHA_TRIES: 4, // portal refuses turn >= 4
  CAPTCHA_LEN: 6,
  CHECKPOST_STATE: 'HR', // stateCd the Checkpost report accepts for any regn…
  CHECKPOST_STATE_ALT: 'PB', // …except HR plates: "Payment of same state vehicle is not allowed"
  VAHAN_ONLY_PREFIXES: Object.freeze(['CH']), // Checkpost has no data for CH plates (no border tax): Pay Your Tax + PUC portal instead
  PROXY_TRIES: 3, // ~45% of proxy exits 502 the CONNECT (2026-12-01): fresh sid each try
  REFRESH_WINDOW_SEC: 3600, // manual Refresh 1/hour per vehicle per user
  MONTHLY_DAYS: 30,
  AFTER_EXPIRY_DAYS: 3,
  RETRY_MIN: Object.freeze([30, 120, 360]), // then daily
  DAILY_RETRIES: 7,
  NODE_DOWN_RETRY_MIN: 5, // node unreachable → retry, never root
  PRE_REMINDER_HOUR_IST: 3, // recheck from 03:00 IST on a reminder day
  PUMP_INTERVAL_MS: 15 * 1000, // lookups go via proxy (2-3 s each); without it the node still holds GAP_SEC
  CHASSIS_VERIFY_TIMEOUT_MS: 180 * 1000, // VAHAN validate step took 125 s once (2026-11-30); other portal calls 20 s
  NODE_TIMEOUT_MS: 200 * 1000, // root → node; must exceed CHASSIS_VERIFY_TIMEOUT_MS
  FREE_MAX_VEHICLES: 2, // free: add up to 2, no remove (gate)
  MEMBER_MAX_VEHICLES: 5, // member: up to 5, can remove
  ADMIN_PAGE_SIZE: 25,
  ADMIN_MAX_PAGE_SIZE: 100,
  ADD_PER_DAY: 10,
});

const VEHICLE_REMINDER = Object.freeze({
  DAYS: Object.freeze([30, 15, 7, 1, 0]),
  SEND_HOUR_IST: 9,
  LAST_HOUR_IST: 21, // stale docs wait for a recheck until 21:00, then skip the day
  SWEEP_INTERVAL_MS: 15 * 60 * 1000,
  TYPE: 'vehicle_reminder',
  SOURCE: 'vehicle_docs',
  URL: '/seva/papers',
});

/** Urgency tones shared by API (dueCount) and web (colours). */
const VEHICLE_DOC_TONE = Object.freeze({ EXPIRED: 'red', SOON: 'amber', VALID: 'green', UNKNOWN: 'unknown' });
const VEHICLE_DOC_SOON_DAYS = 30;

module.exports = {
  VEHICLE_DOC, VEHICLE_DOC_TYPES, CHECKPOST_DOC_FIELD, VEHICLE_DOC_SOURCE, VEHICLE_LOOKUP_STATUS,
  LOOKUP_RESULT, VEHICLE_LOOKUP, VEHICLE_REMINDER, VEHICLE_DOC_TONE, VEHICLE_DOC_SOON_DAYS,
};
