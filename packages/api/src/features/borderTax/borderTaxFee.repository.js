'use strict';

const { redisKey, BORDER_TAX_STATUS: S } = require('@easecab/shared');
const { fixedWindowIncr } = require('../../lib/rateLimit');

/** Filing outcomes that hand the ₹25 back as a credit (the driver got nothing from us). */
const CREDIT_BACK = Object.freeze([S.FAILED, S.EXPIRED, S.CANCELLED]);

/**
 * ₹25 border-tax fee rows (border_tax_fees) — DB + rate-limit counters only.
 * @param {{ prisma: import('@prisma/client').PrismaClient, redis: import('ioredis').Redis }} deps
 */
function createBorderTaxFeeRepository({ prisma, redis }) {
  return {
    /** @returns {Promise<object>} the new unpaid fee row */
    async createOrder({ userId, orderId, amount }) {
      return prisma.borderTaxFee.create({ data: { userId, orderId, amount } });
    },

    /** @returns {Promise<?object>} */
    async findByOrderId(orderId) {
      return prisma.borderTaxFee.findUnique({ where: { orderId } });
    },

    /** The user's newest fee order still unpaid (reused / self-healed before a new order). */
    async findOpenOrder(userId) {
      return prisma.borderTaxFee.findFirst({ where: { userId, paidAt: null }, orderBy: { createdAt: 'desc' } });
    },

    /**
     * Marks a fee paid. Conditional on paidAt null, so a verify + webhook race settles once.
     * @returns {Promise<boolean>} false = already settled
     */
    async markPaid(orderId, { paymentId, paidAt }) {
      const { count } = await prisma.borderTaxFee.updateMany({ where: { orderId, paidAt: null }, data: { paymentId, paidAt } });
      return count === 1;
    },

    /**
     * A paid fee the user can spend now: never used, or its filing ended failed/expired/cancelled.
     * ponytail: two queries, fine at a handful of fees per user
     * @returns {Promise<?{ id: string, requestId: ?string }>}
     */
    async findCredit(userId) {
      const fees = await prisma.borderTaxFee.findMany({
        where: { userId, paidAt: { not: null } }, select: { id: true, requestId: true }, orderBy: { paidAt: 'asc' },
      });
      const free = fees.find((f) => !f.requestId);
      if (free) return free;
      const used = fees.map((f) => f.requestId);
      if (!used.length) return null;
      const ended = await prisma.borderTaxRequest.findMany({ where: { id: { in: used }, status: { in: CREDIT_BACK } }, select: { id: true } });
      const endedIds = new Set(ended.map((r) => r.id));
      return fees.find((f) => endedIds.has(f.requestId)) || null;
    },

    /**
     * Moves a credit onto a new filing — compare-and-set on the filing it pointed at, so one
     * credit can't pay for two filings started at once.
     * @returns {Promise<boolean>}
     */
    async useCredit(feeId, fromRequestId, toRequestId) {
      const { count } = await prisma.borderTaxFee.updateMany({ where: { id: feeId, requestId: fromRequestId }, data: { requestId: toRequestId } });
      return count === 1;
    },

    /** Order + verify calls per user per window. */
    async incrAttempts(userId, windowSec) {
      return fixedWindowIncr(redis, redisKey('bordertax', 'fee', userId), windowSec);
    },
  };
}

module.exports = { createBorderTaxFeeRepository, CREDIT_BACK };
