'use strict';

/** Phase 33 — challan check on NextGen eChallan, run by the botuser lookup node. */
const CHALLAN = Object.freeze({
  ORIGIN: 'https://echallan.parivahan.nic.in/',
  CAPTCHA_TRIES: 6,
  GAP_SEC: 20, // ponytail: per-IP limit unknown; raise if the portal starts refusing
  STEP_MS: 20_000,
  IMAGE_MS: 25_000, // VIEW IMAGE took ~20 s in the spike
  PHOTO_MAX_PX: 1280,
  PHOTO_QUALITY: 0.75,
  PHOTO_MAX_CHALLANS: 6, // per check; the rest arrive with the next check
  SKIP_MAX: 200,
  NODE_TIMEOUT_MS: 6 * 60_000, // root → node; list ~11 s + up to 6 × (details 6 s + photos 25 s)
  CACHE_SEC: 6 * 3600, // a result older than this is re-checked when the screen opens
  CHECK_AGAIN_SEC: 3600, // "Check again" 1/hour per vehicle per user
  RETRY_MIN: Object.freeze([30, 60, 120]), // failed check (portal down, captcha) re-runs itself; then waits for the driver
  RETRY_WINDOW_SEC: 6 * 3600, // try counter resets this long after the first failure
  PUMP_INTERVAL_MS: 60_000,
  PHOTO_URL_SEC: 3600,
});

/** vehicles.challan_status */
const CHALLAN_CHECK = Object.freeze({ NEVER: 'never', QUEUED: 'queued', OK: 'ok', FAILED: 'failed' });

/** Which tool a saved vehicle is on (user_vehicles.papers_on / challan_on). */
const VEHICLE_TOOL = Object.freeze({ PAPERS: 'papers', CHALLAN: 'challan' });

/** Portal status text → still to pay? ("Pending", "Pending at Virtual Court"). */
const isPendingChallan = (status) => /pending/i.test(String(status || ''));

module.exports = { CHALLAN, CHALLAN_CHECK, VEHICLE_TOOL, isPendingChallan };
