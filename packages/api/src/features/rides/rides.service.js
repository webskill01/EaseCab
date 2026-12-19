'use strict';

const { AppError, ERROR_CODES, CONTACT_RATE_LIMIT, isSubscriptionActive, hasAppAccess, CONTACT_SOURCE, isRideModerator } = require('@easecab/shared');
const { encodeCursor, decodeCursor } = require('../../lib/cursor');

// A group subject can carry an admin's phone number ("Taxi Duty 98xxxxxxxx") —
// mask it so the card label never leaks a contact past the paywall (§3.10).
const GROUP_NAME_DIGITS = /\d[\d\s-]{5,}\d/g;
const GROUP_NAME_MASK = '••••';

/** @param {?string} name @returns {?string} */
function maskGroupName(name) {
  return name ? name.replace(GROUP_NAME_DIGITS, GROUP_NAME_MASK) : null;
}

/**
 * Reduce a ride to the client-safe shape. Defence-in-depth: the repository select
 * already excludes phoneNumber/rawText, but this whitelist guarantees the masked
 * shape even if a caller passes a fuller row (e.g. the SSE re-fetch). §3.10.
 * @param {object} r - a ride row
 * @returns {object}
 */
function toPublicRide(r) {
  return {
    id: r.id,
    displayText: r.displayText,
    pickupCityId: r.pickupCityId ?? null,
    dropCityId: r.dropCityId ?? null,
    pickupRaw: r.pickupRaw ?? null,
    dropRaw: r.dropRaw ?? null,
    // Clean resolved name (joined relation); null when the fragment never resolved.
    pickupCityName: r.pickupCity?.canonicalName ?? null,
    dropCityName: r.dropCity?.canonicalName ?? null,
    // Localized names for the feed (#10); null → client falls back to canonical.
    pickupCityNamePa: r.pickupCity?.namePa ?? null,
    pickupCityNameHi: r.pickupCity?.nameHi ?? null,
    dropCityNamePa: r.dropCity?.namePa ?? null,
    dropCityNameHi: r.dropCity?.nameHi ?? null,
    vehicleType: r.vehicleType ?? null,
    sourceGroupName: maskGroupName(r.sourceGroupName),
    status: r.status,
    receivedAt: r.receivedAt,
    expiresAt: r.expiresAt,
  };
}

/**
 * Rides business logic (CLAUDE.md §4 service layer).
 * @param {object} deps
 * @param {ReturnType<import('./rides.repository').createRidesRepository>} deps.repo
 * @param {{ verifyUpload: Function }} [deps.uploads] - R2 verify gate (report screenshots)
 */
function createRidesService({ repo, uploads }) {
  /**
   * Gate + throttle for both contact calls. The throttle stops a subscribed account
   * from enumerating every ride's phone (security-review H1); gated calls don't burn it.
   * @param {string} userId
   */
  async function assertCanContact(userId) {
    const sub = await repo.findSubscriptionByUserId(userId);
    if (!hasAppAccess(sub)) {
      throw AppError.fromCode(ERROR_CODES.SUBSCRIPTION_EXPIRED);
    }
    const count = await repo.incrementContactCount(userId, CONTACT_RATE_LIMIT.WINDOW_SEC);
    if (count > CONTACT_RATE_LIMIT.MAX_PER_WINDOW) {
      throw AppError.fromCode(ERROR_CODES.RATE_LIMITED);
    }
  }

  return {
    /**
     * One page of the live feed, newest first. Decodes the opaque cursor (a bad one
     * throws VALIDATION_ERROR), fetches limit+1 to learn whether more remain, and
     * emits the next cursor only when there is a further page.
     *
     * @param {{ limit: number, cursor?: string, cityIds?: string[] }} query
     * @returns {Promise<{ rides: object[], nextCursor: ?string }>}
     */
    async listFeed({ limit, cursor, cityIds }) {
      const key = cursor ? decodeCursor(cursor) : {};
      const rows = await repo.listVisibleRides({ ...key, cityIds, limit });
      const hasMore = rows.length > limit;
      const page = hasMore ? rows.slice(0, limit) : rows;
      const last = page[page.length - 1];
      const nextCursor = hasMore ? encodeCursor({ receivedAt: last.receivedAt, id: last.id }) : null;
      return { rides: page.map(toPublicRide), nextCursor };
    },

    /**
     * Reveal a ride's phone at the contact action point, behind the soft gate.
     * Order matters: 404 if the ride is gone (before consulting the subscription),
     * then the gate, then the reveal. The reveal does NOT write history — opening
     * the sheet just to peek at the number must not pollute the Contacted tab; the
     * row is written only when the user actually taps Call/WhatsApp (logContactRide).
     *
     * @param {{ userId: string, rideId: string }} args
     * @returns {Promise<{ phoneNumber: string }>}
     */
    async contactRide({ userId, rideId }) {
      const ride = await repo.findRideContactTarget(rideId);
      if (!ride) {
        throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      }
      await assertCanContact(userId);
      return { phoneNumber: ride.phoneNumber };
    },

    /**
     * Record an actual contact (user tapped Call/WhatsApp) into the Contacted tab.
     * Same gate + throttle as the reveal: the saved row carries the phone and
     * GET /me/contacted returns it, so an ungated log is a free reveal. Re-fetches the ride to snapshot server-authoritative fields
     * (never trust the client) and 404s if it was hard-deleted between peek and tap.
     * Idempotent via the repo upsert, so Call-then-WhatsApp keeps the first timestamp.
     *
     * @param {{ userId: string, rideId: string }} args
     * @returns {Promise<{ contactedAt: Date }>}
     */
    async logContactRide({ userId, rideId }) {
      const ride = await repo.findRideContactTarget(rideId);
      if (!ride) {
        throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      }
      await assertCanContact(userId);
      const snapshot = {
        source: CONTACT_SOURCE.BOT,
        fromCityName: ride.pickupCity?.canonicalName ?? ride.pickupRaw ?? null,
        toCityName: ride.dropCity?.canonicalName ?? ride.dropRaw ?? null,
        vehicleType: ride.vehicleType ?? null,
        revealedPhone: ride.phoneNumber,
      };
      return repo.recordContact(userId, rideId, snapshot);
    },

    /**
     * File a user report against a bot ride. 404 if the ride is gone (before the
     * write); otherwise persists the report for the admin moderation queue (24c).
     *
     * @param {{ userId: string, rideId: string, reason: string, remarks?: string, screenshotKey?: string }} args
     * @returns {Promise<{ id: string, createdAt: Date }>}
     */
    async reportRide({ userId, rideId, reason, remarks, screenshotKey }) {
      const ride = await repo.findRideExists(rideId);
      if (!ride) {
        throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      }
      const storedKey = screenshotKey
        ? (await uploads.verifyUpload({ userId, purpose: 'report_screenshot', key: screenshotKey })).key
        : null;
      return repo.createRideReport({ reporterId: userId, rideId, reason, remarks, screenshotKey: storedKey });
    },

    /**
     * Moderator removes a bot ride from the feed. NOT_FOUND for non-moderators (the
     * endpoint stays invisible) and for rides already gone.
     * @param {{ userId: string, rideId: string }} args
     * @returns {Promise<{ id: string }>}
     */
    async removeRide({ userId, rideId }) {
      if (!isRideModerator(await repo.findUserPhone(userId))) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      if ((await repo.hideRide(rideId)) === 0) throw AppError.fromCode(ERROR_CODES.NOT_FOUND);
      return { id: rideId };
    },
  };
}

module.exports = { createRidesService, toPublicRide, isSubscriptionActive };
