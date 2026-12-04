'use strict';

const { redisKey, CASHFREE } = require('@easecab/shared');

const key = (userId) => redisKey('sub', userId);

/**
 * Columns every cache writer must select: all repos share one key, so a writer that
 * dropped dayPassUntil would lock a day-pass holder out until the TTL ran out.
 */
const SUB_SNAPSHOT_SELECT = Object.freeze({ status: true, expiresAt: true, dayPassUntil: true });

/** Revive the timestamptz fields from a JSON string back to Date (or null). */
function revive(snap) {
  return {
    status: snap.status,
    expiresAt: snap.expiresAt ? new Date(snap.expiresAt) : null,
    dayPassUntil: snap.dayPassUntil ? new Date(snap.dayPassUntil) : null,
  };
}

/**
 * @param {import('ioredis').Redis} redis
 * @param {string} userId
 * @returns {Promise<{status:string,expiresAt:?Date}|null>} null on miss
 */
async function getCachedSub(redis, userId) {
  const raw = await redis.get(key(userId));
  if (!raw) return null;
  try {
    return revive(JSON.parse(raw));
  } catch {
    return null; // poisoned entry — treat as a miss
  }
}

/** Cache a subscription snapshot with the §15 TTL. No-op if `snap` is falsy. */
async function setCachedSub(redis, userId, snap) {
  if (!snap) return;
  await redis.set(key(userId), JSON.stringify(snap), 'EX', CASHFREE.SUB_CACHE_TTL_SEC);
}

/** Invalidate on write (every credit). */
async function delCachedSub(redis, userId) {
  await redis.del(key(userId));
}

module.exports = { getCachedSub, setCachedSub, delCachedSub, SUB_SNAPSHOT_SELECT };
