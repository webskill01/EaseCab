'use strict';

const { redisKey, CASHFREE, PAYMENT_STATUS, SUBSCRIPTION_STATUS } = require('@easecab/shared');

/** Columns that render a payment-history row (never the order/internal ids beyond payment id). */
const PAYMENT_HISTORY_SELECT = Object.freeze({
  id: true, amount: true, status: true, razorpayPaymentId: true, updatedAt: true,
});
const { getCachedSub, setCachedSub, delCachedSub, SUB_SNAPSHOT_SELECT } = require('../../lib/subscriptionCache');
const { fixedWindowIncr } = require('../../lib/rateLimit');

/**
 * Subscription/payment data access (CLAUDE.md §4 — DB + cache only, no business
 * decisions). The stacking math + signature checks live in the service.
 *
 * @param {object} deps
 * @param {import('@prisma/client').PrismaClient} deps.prisma
 * @param {import('ioredis').Redis} deps.redis
 */
function createSubscriptionRepository({ prisma, redis }) {
  const lockKey = (paymentId) => redisKey('pay', paymentId);

  return {
    /**
     * Best-effort per-payment dedupe lock (fast path). SET NX with a TTL that
     * outlives Cashfree's webhook retry window. Returns true if WE acquired it (caller may
     * proceed), false if it already existed (treat as a duplicate). The DB UNIQUE on
     * razorpay_payment_id is the hard guarantee behind this.
     * @returns {Promise<boolean>}
     */
    async acquirePaymentLock(paymentId) {
      const res = await redis.set(lockKey(paymentId), '1', 'EX', CASHFREE.PAYMENT_LOCK_TTL_SEC, 'NX');
      return res === 'OK';
    },

    /** Atomic fixed-window /checkout counter for a user; returns the new count (H2). */
    async incrCheckoutAttempts(userId, windowSec) {
      return fixedWindowIncr(redis, redisKey('checkout', userId), windowSec);
    },

    /** Atomic fixed-window /verify counter for a user (each call hits Cashfree). */
    async incrVerifyAttempts(userId, windowSec) {
      return fixedWindowIncr(redis, redisKey('verify', userId), windowSec);
    },

    /** Atomic fixed-window webhook counter per source IP (M1). */
    async incrWebhookAttempts(ip, windowSec) {
      return fixedWindowIncr(redis, redisKey('webhook', ip), windowSec);
    },

    /** Still-`created` orders since `since`, oldest first — the reconcile sweep's input. */
    async listRecentOpenOrders(since, limit) {
      return prisma.payment.findMany({
        where: { status: PAYMENT_STATUS.CREATED, createdAt: { gte: since } },
        orderBy: { createdAt: 'asc' },
        take: limit,
        select: { userId: true, razorpayOrderId: true, amount: true },
      });
    },

    /** Newest unpaid (`created`) order for a user, or null — the reusable open order. */
    async findOpenOrder(userId) {
      return prisma.payment.findFirst({
        where: { userId, status: PAYMENT_STATUS.CREATED },
        orderBy: { createdAt: 'desc' },
        select: { id: true, razorpayOrderId: true, amount: true },
      });
    },

    /** Persist a freshly-created Cashfree order as a `created` payment row. */
    async createOrderRecord({ userId, razorpayOrderId, amount }) {
      return prisma.payment.create({
        data: { userId, razorpayOrderId, amount, status: PAYMENT_STATUS.CREATED },
        select: { id: true, razorpayOrderId: true, amount: true },
      });
    },

    /** The order's owner + amount (resolves userId for the webhook path). null if unknown. */
    async findOrderRecord(razorpayOrderId) {
      return prisma.payment.findUnique({
        where: { razorpayOrderId },
        select: { userId: true, amount: true },
      });
    },

    /** Payer phone (required) + profile name for Cashfree customer_details (never logged — §10). */
    async findPayer(userId) {
      return prisma.user.findUnique({ where: { id: userId }, select: { phone: true, name: true } });
    },

    /** Uncached subscription read for the credit path (needs paidStartedAt; must be fresh). */
    async findSubscriptionForCredit(userId) {
      return prisma.subscription.findUnique({
        where: { userId },
        select: { status: true, expiresAt: true, paidStartedAt: true, dayPassUntil: true },
      });
    },

    /**
     * Atomically: flip the `created` order row → `captured` (or create a captured row
     * if the webhook beat /checkout), and extend the subscription. The UNIQUE on
     * razorpay_payment_id makes a duplicate credit throw P2002 inside the tx → the
     * whole tx (incl. the subscription extension) rolls back → {duplicate:true}.
     * A day pass passes `dayPassUntil` only and leaves membership columns untouched.
     * @returns {Promise<{ duplicate: boolean }>}
     */
    async recordCaptureAndExtend({ userId, razorpayOrderId, razorpayPaymentId, amount, newExpiresAt, paidStartedAt, dayPassUntil }) {
      const subData = dayPassUntil
        ? { dayPassUntil }
        : { status: SUBSCRIPTION_STATUS.ACTIVE, expiresAt: newExpiresAt, paidStartedAt };
      try {
        await prisma.$transaction(async (tx) => {
          const updated = await tx.payment.updateMany({
            where: { razorpayOrderId, status: PAYMENT_STATUS.CREATED },
            data: { razorpayPaymentId, status: PAYMENT_STATUS.CAPTURED },
          });
          if (updated.count === 0) {
            // No open order row (webhook-first, or a duplicate where the row is already
            // captured). Create a captured row; a duplicate paymentId trips the UNIQUE.
            await tx.payment.create({
              data: { userId, razorpayOrderId, razorpayPaymentId, amount, status: PAYMENT_STATUS.CAPTURED },
            });
          }
          await tx.subscription.update({
            where: { userId },
            data: subData,
          });
        });
        return { duplicate: false };
      } catch (err) {
        if (err && err.code === 'P2002') return { duplicate: true };
        throw err;
      }
    },

    /** Cache-first subscription snapshot for GET /me (§15). */
    async getSubscriptionCached(userId) {
      const cached = await getCachedSub(redis, userId);
      if (cached) return cached;
      const sub = await prisma.subscription.findUnique({
        where: { userId },
        select: SUB_SNAPSHOT_SELECT,
      });
      await setCachedSub(redis, userId, sub);
      return sub;
    },

    /** Invalidate the cached snapshot (called after every credit). */
    async invalidateSubCache(userId) {
      await delCachedSub(redis, userId);
    },

    /**
     * One keyset page of the user's CAPTURED payments, newest-first. Covered by
     * @@index([userId, status]); `updatedAt` is the capture time (Step 21d).
     */
    async listCapturedPayments({ userId, updatedAt, id, limit }) {
      const where = { userId, status: PAYMENT_STATUS.CAPTURED };
      if (updatedAt && id) {
        where.OR = [{ updatedAt: { lt: updatedAt } }, { updatedAt, id: { lt: id } }];
      }
      return prisma.payment.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        select: PAYMENT_HISTORY_SELECT,
      });
    },
  };
}

module.exports = { createSubscriptionRepository };
