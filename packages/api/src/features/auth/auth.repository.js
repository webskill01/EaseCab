'use strict';

const { redisKey } = require('@easecab/shared');
const { fixedWindowIncr } = require('../../lib/rateLimit');

/**
 * Auth data access — Prisma (users + nested trial subscription) and Redis (the OTP
 * rate-limit counters). Repository layer per CLAUDE.md §4: DB/cache calls only, no
 * business decisions (the service decides; this just reads/writes).
 *
 * @param {object} deps
 * @param {import('@prisma/client').PrismaClient} deps.prisma
 * @param {import('ioredis').Redis} deps.redis
 */
function createAuthRepository({ prisma, redis }) {
  const cooldownKey = (phone) => redisKey('otp', 'cooldown', phone);
  const countKey = (phone) => redisKey('otp', 'count', phone);
  const sessionKey = (phone) => redisKey('otp', 'session', phone);
  const verifyKey = (phone) => redisKey('otp', 'verify', phone);
  const sidKey = (userId) => redisKey('auth', 'sid', userId);

  return {
    /** @returns {Promise<number>} TTL secs of the resend-cooldown key (-2 if none). */
    async getResendCooldownTtl(phone) {
      return redis.ttl(cooldownKey(phone));
    },

    /**
     * Increment the per-phone OTP counter in an atomic FIXED window
     * (security-review H3, supersedes the earlier re-assert-TTL approach). The
     * shared script sets the expiry only when the key has none, so the hourly cap
     * is a hard "max 3/phone/hour" (CLAUDE.md §6) — not slidable — and the
     * INCR/EXPIRE crash gap is gone.
     */
    async incrementOtpCount(phone, windowSec) {
      return fixedWindowIncr(redis, countKey(phone), windowSec);
    },

    /** Arm the resend cooldown for this phone. */
    async setResendCooldown(phone, cooldownSec) {
      await redis.set(cooldownKey(phone), '1', 'EX', cooldownSec);
    },

    /** Bind a 2Factor session id to the phone it was sent to (Phase 16.5). */
    async saveOtpSession(phone, sessionId, ttlSec) {
      await redis.set(sessionKey(phone), sessionId, 'EX', ttlSec);
    },

    /** @returns {Promise<?string>} the live session id for this phone, or null. */
    async getOtpSession(phone) {
      return redis.get(sessionKey(phone));
    },

    /** Burn the session after a successful verify so the code can't be replayed. */
    async deleteOtpSession(phone) {
      await redis.del(sessionKey(phone));
    },

    /** Fixed-window count of verify attempts for this phone. */
    async incrementVerifyAttempts(phone, windowSec) {
      return fixedWindowIncr(redis, verifyKey(phone), windowSec);
    },

    /** Make `sid` the user's only live session (single-device login). No TTL: one tiny key per user. */
    async setSessionId(userId, sid) {
      await redis.set(sidKey(userId), sid);
    },

    /** Alerts stop on every device of this user; the one signing in registers itself again right after. */
    async dropPushDevices(userId) {
      await prisma.pushSubscription.deleteMany({ where: { userId } });
    },

    /** Record `sid` only if the user has none yet (atomic NX — two racing devices can't both win). */
    async claimSessionId(userId, sid) {
      await redis.set(sidKey(userId), sid, 'NX');
    },

    /** @returns {Promise<?string>} the user's live session id, or null if none recorded. */
    async getSessionId(userId) {
      return redis.get(sidKey(userId));
    },

    /** Look up by phone WITHOUT an isDeleted filter (phone is @unique; a soft-deleted
     *  row must be found so the service can restore it instead of hitting the unique
     *  constraint on create). */
    async findUserByPhone(phone) {
      return prisma.user.findUnique({ where: { phone }, include: { subscription: true } });
    },

    /** Active (non-deleted) user by id — used by refresh. */
    async findActiveUserById(id) {
      return prisma.user.findFirst({ where: { id, isDeleted: false }, include: { subscription: true } });
    },

    /** Create a user with an empty membership row (status defaults to expired — no trial since 2026-10-13). */
    async createUser(phone) {
      return prisma.user.create({
        data: { phone, subscription: { create: {} } },
        include: { subscription: true },
      });
    },

    /** Undo a soft delete on returning sign-in. */
    async restoreUser(id) {
      return prisma.user.update({
        where: { id },
        data: { isDeleted: false, deletedAt: null },
        include: { subscription: true },
      });
    },
  };
}

module.exports = { createAuthRepository };
