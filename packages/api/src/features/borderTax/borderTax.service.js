'use strict';

const {
  AppError, ERROR_CODES, BORDER_TAX, BORDER_TAX_STATUS: S, BORDER_TAX_STATES, BORDER_TAX_LIVE_STATES, BORDER_TAX_FAILURE: F,
  BORDER_TAX_UNLOCK: U,
  borderTaxWindow, hasAppAccess, TAX_MODE,
} = require('@easecab/shared');
const { encodeCursor, decodeCursor } = require('../../lib/cursor');

const IN_FLIGHT = Object.freeze([S.QUEUED, S.FILLING, S.AWAITING_CAPTCHA]);
const TIMEOUTS = Object.freeze([F.CAPTCHA_TIMEOUT, F.PAYMENT_TIMEOUT]);
// In-app QR: the bot's browser holds the driver's payment. Cancelling there = EXPIRED (cancel), never CANCELLED.
const RUNNING = Object.freeze([...IN_FLIGHT, S.AWAITING_PAYMENT]);
// An unpaid attempt on the portal can still turn out paid (driver paid as the bot lost the page): the unlock finds its receipt.
const LATE_PAID_FROM = Object.freeze([S.FAILED, S.EXPIRED]);

/** Redis unlock hash → what the app shows (null = no unlock for this filing). */
const toUnlock = (u) => (u.status ? { status: u.status, at: u.at ? new Date(Number(u.at)) : null, receiptNo: u.receiptNo || null } : null);

/**
 * Allowed status changes, keyed by TARGET → statuses it may come from. Anything not listed
 * is refused. HANDED_OFF is final: the driver may be paying the govt on the bank page.
 */
const FROM = Object.freeze({
  [S.FILLING]: [S.QUEUED, S.AWAITING_CAPTCHA],
  [S.AWAITING_CAPTCHA]: [S.FILLING],
  [S.HANDED_OFF]: [S.FILLING],
  [S.AWAITING_PAYMENT]: [S.FILLING],
  [S.PAID]: [S.AWAITING_PAYMENT, S.EXPIRED], // EXPIRED: cancelled at the QR with the payment already on its way
  [S.FAILED]: RUNNING,
  [S.EXPIRED]: RUNNING,
  [S.CANCELLED]: IN_FLIGHT,
});

/**
 * Border-tax business rules (CLAUDE.md §4): free with access, else the ₹15 fee (credit), one live filing
 * per vehicle, create rate limit, the status machine, bank hand-off, crash recovery.
 * `fees` (borderTaxFee.service) defaults to members-only: no access = no credit.
 * @param {{ repo: ReturnType<typeof import('./borderTax.repository').createBorderTaxRepository>, logger: import('pino').Logger, r2?: { presignGet: Function }, fees?: { takeCredit: Function, useCredit: Function } }} deps
 */
function createBorderTaxService({ repo, logger, r2 = null, fees = null }) {
  const feeGate = fees || {
    takeCredit: async (userId) => (hasAppAccess(await repo.findSubscriptionByUserId(userId)) ? {} : null),
    useCredit: async () => true,
  };
  /**
   * Compare-and-set status change along FROM.
   * @returns {Promise<boolean>} false if the row was no longer in an allowed source status
   */
  async function move(id, to, fields = {}) {
    if (!FROM[to]) throw new Error(`border tax: no transition into ${to}`);
    const moved = await repo.transition(id, FROM[to], to, fields);
    if (!moved) logger.info({ id, to }, 'border tax transition skipped (status changed)');
    return moved;
  }

  /**
   * Seconds until a new filing could start right away; 0 = now. All lanes busy → BUSY_RETRY_SEC (a lane frees
   * at an unknown time); else the lookup slot's wait, plus a full gap per filing already queued for it.
   */
  async function busyFor() {
    if ((await repo.countByStatus([...RUNNING])) >= BORDER_TAX.WORKER_CONCURRENCY) return BORDER_TAX.BUSY_RETRY_SEC;
    const queued = await repo.countByStatus([S.QUEUED]);
    const slotMs = await repo.lookupSlotMs();
    return slotMs || queued ? Math.ceil(slotMs / 1000) + queued * BORDER_TAX.LOOKUP_GAP_SEC : 0;
  }

  /** Live states, switched-off ones included: the picker keeps them and shows them as down (2026-12-02). */
  async function liveStates() {
    return BORDER_TAX_LIVE_STATES;
  }

  /**
   * Sites the watcher reads as down (state codes and/or BORDER_TAX.PORTAL_KEY = every state) plus states the admin
   * switched off: Pay on one is refused (503 portalDown) and the driver is pushed when it's back on (worker).
   */
  async function downSites() {
    const down = Object.entries(await repo.siteState()).filter(([, v]) => v === '0').map(([k]) => k);
    return [...new Set([...down, ...(await repo.pausedStates())])];
  }

  /**
   * Our own unpaid attempt still holds this vehicle's portal lock and its clear is booked → when it frees (+1 min).
   * A retry before then only hits "pending" again — PB HR 2026-11-22 tried 7x in 2h from 2 accounts.
   * @returns {Promise<?Date>} null = no lock of ours known
   */
  async function lockedUntil(vehicleNo, stateCd) {
    const since = new Date(Date.now() - BORDER_TAX.LOCK_LOOKBACK_SEC * 1000); // was 62 min: missed a clear still retrying (e83880f6)
    for (const id of await repo.recentForVehicle(vehicleNo, stateCd, since)) {
      const u = await repo.getUnlock(id);
      if ([U.WAITING, U.QUEUED].includes(u.status)) return new Date(Math.max(Number(u.at), Date.now()) + 60_000);
    }
    return null;
  }

  /** Seconds left of this vehicle's hold after an insurance refusal, from any account (0 = none). */
  async function insuranceHold(vehicleNo, stateCd) {
    const holdMs = BORDER_TAX.INSURANCE_HOLD_SEC * 1000;
    const at = await repo.insuranceRefusedAt(vehicleNo, stateCd, new Date(Date.now() - holdMs));
    return at ? Math.max(Math.ceil((at.getTime() + holdMs - Date.now()) / 1000), 0) : 0;
  }

  return {
    move,
    busyFor,
    liveStates,
    downSites,

    /**
     * New filing from a validated borderTaxCreateSchema body; queued for the worker.
     * Free with access (membership / day pass); everyone else needs a paid ₹15 fee credit — refused
     * with 402 meta.feeRequired only once nothing else blocks the filing, so nobody pays and is then told to wait
     * (b5e3ae, 2026-12-23). The app calls this first and opens the fee checkout on the 402.
     * Govt portal busy (lanes full / lookup gap) → 429 with meta.retryAfter (sec): nothing is queued, so the
     * driver's timer never runs while the bot is not filing.
     * @throws {AppError} 402 (meta.feeRequired), 422 state not live yet, 503 site down (meta.portalDown), RATE_LIMITED (busy or insurance hold: meta.retryAfter, meta.insuranceHold), or 409 when the vehicle already has a live filing (meta.lockedUntil: our unpaid attempt's lock)
     */
    async create(userId, input) {
      if (!(await liveStates()).includes(input.stateCd)) throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'This state is not available yet', 422);
      const down = (await downSites()).find((k) => k === input.stateCd || k === BORDER_TAX.PORTAL_KEY);
      if (down) await repo.waitForUp(down, userId); // refused up front (would fail ~20s in), state left on; pushed when back (2026-11-21)
      if (down) throw Object.assign(new AppError(ERROR_CODES.VALIDATION_ERROR, 'The govt site is down right now', 503), { meta: { portalDown: down } });
      if (await repo.findActiveForVehicle(input.vehicleNo)) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'A filing for this vehicle is already in progress', 409);
      }
      const locked = await lockedUntil(input.vehicleNo, input.stateCd); // refused before the portal; the driver is pushed when free
      if (locked) throw Object.assign(new AppError(ERROR_CODES.VALIDATION_ERROR, 'This vehicle is locked on the govt site for now', 409), { meta: { lockedUntil: locked } });
      const hold = await insuranceHold(input.vehicleNo, input.stateCd); // a quick retry gets the same answer and uses up Vahan lookups
      if (hold) throw Object.assign(new AppError(ERROR_CODES.RATE_LIMITED, 'The govt portal could not confirm the insurance, try again shortly', 429), { meta: { retryAfter: hold, insuranceHold: true } });
      const wait = await busyFor(); // before the create counter: a busy retry must not use up the driver's attempts
      if (wait) throw Object.assign(new AppError(ERROR_CODES.RATE_LIMITED, 'The govt portal is busy, try again shortly', 429), { meta: { retryAfter: wait } });
      const credit = await feeGate.takeCredit(userId);
      if (!credit) throw Object.assign(new AppError(ERROR_CODES.VALIDATION_ERROR, 'Pay the service fee to file', 402), { meta: { feeRequired: BORDER_TAX.FEE_PAISE } });
      const { MAX_PER_WINDOW, WINDOW_SEC } = BORDER_TAX.CREATE_RATE_LIMIT;
      if ((await repo.incrCreateAttempts(userId, WINDOW_SEC)) > MAX_PER_WINDOW) throw AppError.fromCode(ERROR_CODES.RATE_LIMITED);
      // non-DAYS periods end where the portal says (calendar month/quarter…) — upto is set from the quote
      const days = input.taxMode === TAX_MODE.DAYS;
      const { from, upto } = days ? borderTaxWindow(input.startAt, input.days) : { from: input.startAt, upto: input.startAt };
      const row = await repo.create({
        userId, vehicleNo: input.vehicleNo, stateCd: input.stateCd, checkpost: input.checkpost ?? null,
        seats: input.seats, permitType: BORDER_TAX_STATES[input.stateCd].permitType, taxMode: input.taxMode,
        taxFrom: from, taxUpto: upto, distanceKm: input.distanceKm ?? null, status: S.QUEUED,
      });
      // the credit moves onto this filing before the worker sees it; lost to a parallel filing → never runs
      if (!(await feeGate.useCredit(credit, row.id))) {
        await move(row.id, S.CANCELLED);
        throw Object.assign(new AppError(ERROR_CODES.VALIDATION_ERROR, 'Pay the service fee to file', 402), { meta: { feeRequired: BORDER_TAX.FEE_PAISE } });
      }
      await repo.enqueue(row.id);
      return row;
    },

    /**
     * Driver's filings, newest first. Cursor reuses the feed codec ((createdAt, id) as its key).
     * @returns {Promise<{ filings: object[], nextCursor: ?string }>}
     */
    async list(userId, { limit, cursor }) {
      const key = cursor && decodeCursor(cursor);
      const { items, hasMore } = await repo.listForUser({ userId, limit, cursor: key && { createdAt: key.receivedAt, id: key.id } });
      const last = items[items.length - 1];
      return { filings: items, nextCursor: hasMore ? encodeCursor({ receivedAt: last.createdAt, id: last.id }) : null };
    },

    /**
     * One filing + its live step. `captcha` (PNG data URL) is set only while the worker waits
     * for the driver's answer; `handoff` (bank form the app auto-submits) only for
     * HANDOFF_TTL_SEC after HANDED_OFF — the app polls this.
     * @throws {AppError} NOT_FOUND unless it is the caller's
     */
    async get(userId, id) {
      const filing = await repo.findForUser(id, userId);
      if (!filing) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      // the app is on this filing right now: the worker pushes only a driver who isn't (runner nudge)
      if (RUNNING.includes(filing.status)) await repo.setJob(id, { seen: String(Date.now()) });
      const { step = null, captcha = '', refresh = '', deadline = '', started = '', qr = '', upi = '', progress = '', fare = '' } = await repo.getJob(id);
      const handoff = filing.status === S.HANDED_OFF ? await repo.getHandoff(id) : null;
      const paying = filing.status === S.AWAITING_PAYMENT;
      // queued behind the lookup gap: when the bot starts (null = any moment / waiting for a lane)
      const slotMs = filing.status === S.QUEUED ? await repo.lookupSlotMs() : 0;
      const unlock = toUnlock(await repo.getUnlock(id));
      return { ...filing, unlock, live: { step, startsAt: slotMs ? new Date(Date.now() + slotMs) : null, captcha: captcha || null, canRefresh: Boolean(captcha && refresh), deadline: deadline ? new Date(Number(deadline)) : null, started: started ? new Date(Number(started)) : null, progress: Number(progress) || 0, handoff, qr: (paying && qr) || null, upi: (paying && upi) || null, fare: (step === 'fare' && fare && JSON.parse(fare)) || null } };
    },

    /**
     * Hands the driver's captcha reading to the waiting worker.
     * @throws {AppError} NOT_FOUND; 409 when no captcha is waiting
     */
    async answerCaptcha(userId, id, answer) {
      if (!(await repo.findForUser(id, userId))) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      if (!(await repo.getJob(id)).captcha) throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'No captcha is waiting', 409);
      await repo.pushAnswer(id, answer);
    },

    /** Driver OKs (or cancels) the real amount the worker is holding on the portal's tax page. @throws {AppError} NOT_FOUND; 409 when none waits */
    async answerFare(userId, id, confirm) {
      if (!(await repo.findForUser(id, userId))) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      if ((await repo.getJob(id)).step !== 'fare') throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'No amount is waiting', 409);
      await repo.pushAnswer(id, confirm ? 'yes' : 'no');
    },

    /** App-side QR-screen step (BORDER_TAX_PAY_EVENTS), first time only — the worker logs them with the outcome. */
    async payEvent(userId, id, type) {
      if (!(await repo.findForUser(id, userId))) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      await repo.markEvent(id, type);
    },

    /** Driver asks for a new captcha image (the worker refreshes it on the portal if refreshes are left). */
    async refreshCaptcha(userId, id) {
      return this.answerCaptcha(userId, id, BORDER_TAX.CAPTCHA_REFRESH_TOKEN);
    },

    /**
     * Driver cancels. While filling → CANCELLED. At the QR → EXPIRED like a QR nobody paid: the ₹15 comes back as a
     * credit now (59deec 2026-12-21 left a wrong vehicle's QR and was charged a second ₹15), the vehicle's govt lock
     * clear is booked now, and the worker listens on, so a payment already under way still ends PAID.
     * ponytail: its lane stays busy till the QR ends, and a saved QR can still be paid on a reused ₹15
     * ponytail: a worker blocked on a captcha notices at its next status move (≤ CAPTCHA_TIMEOUT_SEC)
     * @throws {AppError} NOT_FOUND; 409 once handed off / finished / the bank said paid
     */
    async cancel(userId, id) {
      if (!(await repo.findForUser(id, userId))) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      if (await move(id, S.CANCELLED)) return void (await repo.pushAnswer(id, 'no')); // wakes a worker waiting on the fare/captcha now, not after its timeout
      const atQr = (await repo.getJob(id)).step === 'pay'; // 'verifying' = the bank said paid / the receipt is being looked up
      if (!atQr || !(await repo.transition(id, [S.AWAITING_PAYMENT], S.EXPIRED, { failureCode: F.PAYMENT_TIMEOUT }))) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'This filing can no longer be cancelled', 409);
      }
      logger.info({ id }, 'border tax cancelled by the driver at the QR');
      await repo.setJob(id, { step: 'ended', qr: '', upi: '', deadline: '' }); // stops the QR reminder push
      await this.scheduleUnlock(id);
    },

    /**
     * Worker captured the bank page: store it for the app (short TTL), then quote (+ shifted
     * window) and HANDED_OFF. Stored first so the app never sees HANDED_OFF without it.
     * @returns {Promise<boolean>} false if the filing was cancelled meanwhile (form dropped)
     */
    async handOff(id, { taxPaise, from, upto, handoff }) {
      await repo.setHandoff(id, handoff);
      const moved = await move(id, S.HANDED_OFF, { taxPaise, taxFrom: from, taxUpto: upto });
      if (!moved) await repo.clearHandoff(id);
      return moved;
    },

    /**
     * Worker is on PayU's UPI QR (HR): store it for the app, then quote + AWAITING_PAYMENT.
     * @returns {Promise<boolean>} false if the filing was cancelled meanwhile
     */
    async awaitPayment(id, { taxPaise, from, upto, qr, upi, deadline }) {
      await repo.setJob(id, { step: 'pay', qr, upi: upi || '', deadline });
      return move(id, S.AWAITING_PAYMENT, { taxPaise, taxFrom: from, taxUpto: upto });
    },

    /**
     * PayU said success. receiptNo/receiptKey null = no receipt yet: `fetching` → step 'receipt' while the
     * worker looks it up (attachReceipt); otherwise the app shows support.
     */
    async paid(id, { receiptNo, receiptKey, paidAt, fetching = false }) {
      await repo.setJob(id, { step: fetching ? 'receipt' : 'paid', qr: '', upi: '', deadline: '' });
      if ((await repo.getUnlock(id)).status) await repo.setUnlock(id, { status: '' }); // cancelled at the QR, then paid: no lock left
      return move(id, S.PAID, { receiptNo, receiptKey, paidAt, failureCode: null });
    },

    /** Late receipt lookup finished (found or not): store what came back, end the 'receipt' step. */
    async attachReceipt(id, { receiptNo, receiptKey }) {
      await repo.setJob(id, { step: 'paid' });
      const fields = Object.fromEntries(Object.entries({ receiptNo, receiptKey }).filter(([, v]) => v));
      return Object.keys(fields).length ? repo.transition(id, [S.PAID], S.PAID, fields) : false;
    },

    /**
     * Short-lived download link to the receipt PDF (private bucket, presigned GET — §3.12).
     * The link forces a download (saved as border-tax-<receipt no>.pdf), not an in-browser viewer.
     * @throws {AppError} NOT_FOUND unless the caller's filing has a stored receipt
     */
    async receipt(userId, id) {
      const row = await repo.findReceipt(id, userId);
      if (!row?.receiptKey || !r2) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      const name = `border-tax-${(row.receiptNo || id).replace(/[^A-Za-z0-9-]/g, '')}.pdf`;
      return { url: await r2.presignGet({ key: row.receiptKey, download: name }) };
    },

    /**
     * Driver's "Clear lock" on a vehicle_pending failure: the worker clears the vehicle's pending
     * attempts in that state (once the portal allows — 30 min after each attempt). Idempotent while one runs.
     * Open to the filing's owner whatever their plan: a fee payer's own attempt holds the lock too.
     * @throws {AppError} NOT_FOUND, 409 unless the filing failed vehicle_pending
     */
    async requestUnlock(userId, id) {
      const filing = await repo.findForUser(id, userId);
      if (!filing) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      if (filing.failureCode !== F.VEHICLE_PENDING) throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Nothing to clear for this filing', 409);
      const cur = await repo.getUnlock(id);
      if ([U.QUEUED, U.WAITING].includes(cur.status)) return toUnlock(cur);
      await this.scheduleUnlock(id, Date.now());
      return toUnlock(await repo.getUnlock(id));
    },

    /** Queue a pending-lock clear for this filing's vehicle+state at `atMs` (default: when the portal frees our own attempt). */
    async scheduleUnlock(id, atMs = Date.now() + BORDER_TAX.UNLOCK_AFTER_SEC * 1000, tries = 0) {
      await repo.setUnlock(id, { status: atMs > Date.now() ? U.WAITING : U.QUEUED, at: String(atMs), tries: String(tries), receiptNo: '' });
      await repo.scheduleUnlock(id, atMs);
    },

    /** Worker finished a clear: unexpected answer → FAILED; a too-young attempt → again at retryAt; else cleared (or paid, with its receipt). */
    async unlockDone(id, { retryAt = null, receiptNo = null, failed = false }) {
      if (failed) return repo.setUnlock(id, { status: U.FAILED, at: String(Date.now()) });
      if (retryAt) return this.scheduleUnlock(id, retryAt.getTime());
      return repo.setUnlock(id, { status: receiptNo ? U.PAID : U.CLEARED, at: String(Date.now()), receiptNo: receiptNo || '' });
    },

    /** Clear run errored (or the bank still says PENDING). @returns {Promise<boolean>} false = gave up after UNLOCK_TRIES (FAILED) */
    async unlockFailed(id, retrySec = BORDER_TAX.UNLOCK_RETRY_SEC) {
      const tries = Number((await repo.getUnlock(id)).tries || 0) + 1;
      if (tries >= BORDER_TAX.UNLOCK_TRIES) {
        await repo.setUnlock(id, { status: U.FAILED, tries: String(tries) });
        return false;
      }
      await this.scheduleUnlock(id, Date.now() + retrySec * 1000, tries);
      return true;
    },

    /** This filing's own unpaid-looking attempt was paid after all (found by the unlock): PAID with its receipt. */
    async latePaid(id, { receiptNo, receiptKey }) {
      return repo.transition(id, LATE_PAID_FROM, S.PAID, { receiptNo, receiptKey, paidAt: new Date(), failureCode: null });
    },

    /** Ends an in-flight row with a failure code (FAILED, or EXPIRED for a driver timeout). */
    async fail(id, failureCode) {
      return move(id, TIMEOUTS.includes(failureCode) ? S.EXPIRED : S.FAILED, { failureCode });
    },

    /**
     * Worker boot: browser sessions died with the old process. In-flight rows fail as worker_restart
     * (the driver retries — never re-run a filing behind their back), QUEUED rows are re-queued —
     * the QUEUED→FILLING compare-and-set makes a duplicate entry harmless.
     */
    async recoverAfterRestart() {
      const rows = await repo.listByStatus([...RUNNING]);
      for (const { id, status } of rows) {
        if (status === S.QUEUED) await repo.enqueue(id);
        // the PayU session died with the browser: the driver may or may not have paid → support checks
        else if (status === S.AWAITING_PAYMENT) {
          await move(id, S.FAILED, { failureCode: F.PAYMENT_UNKNOWN });
          await this.scheduleUnlock(id); // frees the vehicle — or, if the driver did pay, finds the receipt
        }
        else await move(id, S.FAILED, { failureCode: F.WORKER_RESTART });
      }
      return rows.length;
    },
  };
}

module.exports = { createBorderTaxService, BORDER_TAX_FROM: FROM };
