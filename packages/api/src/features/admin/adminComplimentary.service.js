'use strict';

const {
  AppError, ERROR_CODES, ADMIN_FOUNDER_PAYMENTS, ADMIN_STATISTICS, SUBSCRIPTION_PLAN, isSubscriptionActive,
} = require('@easecab/shared');
const { createPresign } = require('./presign');

const DAY_MS = 86_400_000;

/** New expiry: `months` plan periods stacked on any time still left. */
function extendBy(sub, months, now = new Date()) {
  const base = isSubscriptionActive(sub, now) ? sub.expiresAt.getTime() : now.getTime();
  return new Date(base + months * SUBSCRIPTION_PLAN.PERIOD_DAYS * DAY_MS);
}

/** Expiry for a backdated plan: `months` periods from 00:00 IST on `startDate` (YYYY-MM-DD). */
function fromStart(startDate, months) {
  return new Date(Date.parse(`${startDate}T00:00:00+05:30`) + months * SUBSCRIPTION_PLAN.PERIOD_DAYS * DAY_MS);
}

/**
 * Free members (barter/help): give plan time without a payment and keep these users out
 * of every analytics number.
 *
 * @param {object} deps
 * @param {ReturnType<import('./adminComplimentary.repository').createAdminComplimentaryRepository>} deps.repo
 * @param {{ presignGet(args: { key: string }): Promise<string> }} [deps.r2] - optional R2 client (DP thumbnails)
 */
function createAdminComplimentaryService({ repo, r2 }) {
  const presign = createPresign(r2);
  return {
    /** All free members with plan status. */
    async list() {
      const rows = await repo.list();
      return Promise.all(rows.map(async (r) => ({
        userId: r.userId,
        label: r.label,
        name: r.user.name,
        phone: r.user.phone ?? null,
        avatarUrl: await presign(r.user.profilePicUrl),
        note: r.note,
        monthsGranted: r.monthsGranted,
        startsOn: r.startsOn,
        addedAt: r.createdAt,
        validUntil: isSubscriptionActive(r.user.subscription) ? r.user.subscription.expiresAt : null,
      })));
    },

    /**
     * Mark the user with `phone` as free and add `months` of plan time (0 = only mark).
     * With `startDate` the plan is SET to run `months` from that day (replaces, not stacks),
     * e.g. a direct payer added days late. 404 unknown user, 422 founder or reviewer account.
     */
    async add({ phone, months, label, note, startDate }, adminId) {
      const internal = [...ADMIN_FOUNDER_PAYMENTS.COLLECTION_PHONES, ...ADMIN_STATISTICS.EXCLUDED_PHONES];
      if (internal.includes(phone)) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'This is an internal account, it is already left out of stats', 422);
      }
      const user = await repo.findUserByPhone(phone);
      if (!user) throw AppError.fromCode(ERROR_CODES.NOT_FOUND, 'No user with this number — they must sign in to the app once');

      let expiresAt = null;
      if (months > 0) expiresAt = startDate ? fromStart(startDate, months) : extendBy(user.subscription, months);
      await repo.grant({
        userId: user.id, months, label: label || undefined, note: note || undefined, adminId, expiresAt,
        startsOn: startDate && months > 0 ? new Date(`${startDate}T00:00:00Z`) : undefined,
      });
      if (expiresAt) await repo.invalidateSubCache(user.id);
      return {
        userId: user.id, name: user.name, phone,
        validUntil: expiresAt ?? (isSubscriptionActive(user.subscription) ? user.subscription.expiresAt : null),
      };
    },

    /** Take a user off the free list; they count in analytics again. 404 if not listed. */
    async remove(userId) {
      if (!(await repo.remove(userId))) throw AppError.fromCode(ERROR_CODES.NOT_FOUND, 'Not on the free list');
    },
  };
}

module.exports = { createAdminComplimentaryService, extendBy, fromStart };
