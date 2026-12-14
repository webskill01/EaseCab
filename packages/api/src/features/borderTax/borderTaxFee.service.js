'use strict';

const crypto = require('node:crypto');
const { AppError, ERROR_CODES, BORDER_TAX, hasAppAccess, ANALYTICS_EVENT, ANALYTICS_PAYMENT_KIND } = require('@easecab/shared');

/**
 * ₹15 border-tax service fee (Phase 35.7, paid upfront). Members and day-pass holders file free.
 * Everyone else pays before the filing is created; a filing that ends failed/expired/cancelled
 * hands the fee back as a credit (borderTaxFee.repository findCredit). Same money rule as
 * memberships: only Cashfree's own answer settles a fee, never the browser or the webhook body.
 * ponytail: no reconcile sweep — verify, the webhook and the next order's self-heal cover a lost confirm.
 * @param {object} deps
 * @param {ReturnType<import('./borderTaxFee.repository').createBorderTaxFeeRepository>} deps.repo
 * @param {{ createOrder: Function, getActiveSession: Function, getPaymentState: Function }} deps.cashfree
 * @param {{ cashfree: { env: string } }} deps.config
 * @param {(userId: string) => Promise<?object>} deps.findSub - subscription snapshot (status, expiresAt, dayPassUntil)
 * @param {(userId: string) => Promise<{ phone: string, name: ?string }>} deps.findPayer
 * @param {{ capture: Function }} [deps.analytics] - PostHog server capture; one payment_completed per fresh fee
 */
function createBorderTaxFeeService({ repo, cashfree, config, findSub, findPayer, analytics = { capture: () => {} } }) {
  const { env } = config.cashfree;

  async function limit(userId) {
    const { MAX_PER_WINDOW, WINDOW_SEC } = BORDER_TAX.FEE_RATE_LIMIT;
    if ((await repo.incrAttempts(userId, WINDOW_SEC)) > MAX_PER_WINDOW) throw AppError.fromCode(ERROR_CODES.RATE_LIMITED);
  }

  /** Ask Cashfree whether the fee order is paid (amount checked) and record it once. */
  async function settle(orderId, fee) {
    const row = fee || (await repo.findByOrderId(orderId));
    if (!row) return { paid: false, reason: 'unknown_order' };
    if (row.paidAt) return { paid: true, reason: 'duplicate' };
    const state = await cashfree.getPaymentState(orderId);
    if (state.state === 'pending') return { paid: false, reason: 'pending' };
    if (state.state !== 'paid') return { paid: false, reason: 'not_paid' };
    if (Math.round(state.amountRupees * 100) !== row.amount) {
      throw new AppError(ERROR_CODES.INTERNAL_ERROR, `fee amount mismatch on ${orderId}`, 500);
    }
    const fresh = await repo.markPaid(orderId, { paymentId: state.paymentId, paidAt: new Date() });
    if (fresh) analytics.capture(row.userId, ANALYTICS_EVENT.PAYMENT_COMPLETED, { kind: ANALYTICS_PAYMENT_KIND.BT_FEE, amount_inr: row.amount / 100 });
    return { paid: true, reason: fresh ? null : 'duplicate' };
  }

  return {
    settle,

    /**
     * What this user pays to file: 0 (access, or an unused credit) or BORDER_TAX.FEE_PAISE.
     * @returns {Promise<{ feePaise: number, credit: boolean }>}
     */
    async quote(userId) {
      if (hasAppAccess(await findSub(userId))) return { feePaise: 0, credit: false };
      return (await repo.findCredit(userId)) ? { feePaise: 0, credit: true } : { feePaise: BORDER_TAX.FEE_PAISE, credit: false };
    },

    /**
     * Cashfree order for the ₹15 fee. Reuses a still-payable order; an earlier order that turns
     * out paid (or a credit already there) answers { alreadyPaid } and nothing new is charged.
     * @throws {AppError} 409 when the user files free anyway (membership / day pass); RATE_LIMITED
     */
    async createOrder(userId) {
      await limit(userId);
      if (hasAppAccess(await findSub(userId))) throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Border tax filing is free for you', 409);
      if (await repo.findCredit(userId)) return { alreadyPaid: true };
      const amount = BORDER_TAX.FEE_PAISE;
      const open = await repo.findOpenOrder(userId);
      if (open) {
        // an order from before a fee change (₹25 → ₹20 → ₹15, 2026-12-13/14) is never reopened: it would charge the old amount
        const session = open.amount === amount && (await cashfree.getActiveSession(open.orderId));
        if (session) return { orderId: open.orderId, paymentSessionId: session, amount, mode: env };
        if ((await settle(open.orderId, open)).paid) return { alreadyPaid: true };
      }
      const payer = await findPayer(userId);
      const order = await cashfree.createOrder({
        orderId: `${BORDER_TAX.FEE_ORDER_PREFIX}${crypto.randomUUID().replace(/-/g, '')}`,
        amountRupees: amount / 100,
        customerId: userId,
        customerPhone: payer.phone.slice(-10),
        customerName: payer.name,
      });
      await repo.createOrder({ userId, orderId: order.id, amount });
      return { orderId: order.id, paymentSessionId: order.paymentSessionId, amount, mode: env };
    },

    /** Post-modal check, owner only. @throws {AppError} NOT_FOUND, RATE_LIMITED */
    async verify(userId, orderId) {
      await limit(userId);
      const fee = await repo.findByOrderId(orderId);
      if (!fee || fee.userId !== userId) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      return settle(orderId, fee);
    },

    /**
     * Filing create: free with access; else spend a credit (null = none, caller refuses with 402).
     * @returns {Promise<?{ feeId: string, from: ?string }>} {} = free
     */
    async takeCredit(userId) {
      if (hasAppAccess(await findSub(userId))) return {};
      const credit = await repo.findCredit(userId);
      return credit ? { feeId: credit.id, from: credit.requestId } : null;
    },

    /** Points the credit at the new filing. @returns {Promise<boolean>} false = spent by a parallel filing */
    async useCredit({ feeId, from }, requestId) {
      return feeId ? repo.useCredit(feeId, from, requestId) : true;
    },
  };
}

module.exports = { createBorderTaxFeeService };
