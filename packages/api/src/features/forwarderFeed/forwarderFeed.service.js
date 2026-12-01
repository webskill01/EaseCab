'use strict';

const { EventEmitter } = require('node:events');
const { z } = require('zod');
const { AppError, ERROR_CODES, FORWARDER, RIDES_NEW_CHANNEL } = require('@easecab/shared');
const { encodeCursor, decodeCursor } = require('../../lib/cursor');

const MS_PER_SEC = 1000;
const uuid = z.string().uuid();

/**
 * Read-only bot-ride feed for the external group forwarder. Knows nothing about groups
 * or forwarding. Live: one dedicated Redis subscriber on RIDES_NEW_CHANNEL (posted
 * rides publish elsewhere, so only bot rides arrive) → one DB load per ride → fanned
 * out to every open stream. Catch-up: keyset pages over the last 10 minutes.
 *
 * @param {object} deps
 * @param {ReturnType<import('./forwarderFeed.repository').createForwarderFeedRepository>} deps.repo
 * @param {import('ioredis').Redis} [deps.subscriber] - dedicated subscriber connection
 * @param {{ warn: Function }} deps.logger
 * @param {() => number} [deps.now]
 */
function createForwarderFeedService({ repo, subscriber, logger, now = Date.now }) {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(0); // one forwarder; token-gated, so no per-client cap

  async function onMessage(channel, raw) {
    if (channel !== RIDES_NEW_CHANNEL) return;
    let id;
    try {
      ({ id } = JSON.parse(raw));
    } catch {
      return; // malformed publish — never throw on the redis callback
    }
    if (!uuid.safeParse(id).success) return;
    try {
      const ride = await repo.findRideById(id);
      if (ride) emitter.emit('ride', ride);
    } catch (err) {
      logger.warn({ err: err.message, rideId: id }, 'forwarder feed: ride load failed');
    }
  }

  return {
    /** Subscribe once at startup. */
    async start() {
      subscriber.on('message', onMessage);
      await subscriber.subscribe(RIDES_NEW_CHANNEL);
    },

    /** Detach + unsubscribe on shutdown. */
    async close() {
      emitter.removeAllListeners();
      subscriber.removeListener('message', onMessage);
      await subscriber.unsubscribe(RIDES_NEW_CHANNEL).catch(() => {}); // may already be down
    },

    /**
     * @param {(ride: object) => void} listener
     * @returns {() => void} unsubscribe, call on disconnect
     */
    onRide(listener) {
      emitter.on('ride', listener);
      return () => emitter.off('ride', listener);
    },

    /**
     * Catch-up page: rides from the last CATCH_UP_WINDOW_SEC after the cursor, oldest
     * first. nextCursor = last row's key, or the incoming `after` on an empty page.
     * @param {{ after?: string, limit: number }} q
     * @returns {Promise<{ items: object[], nextCursor: string|null }>}
     */
    async listRides({ after, limit }) {
      let key;
      if (after) {
        const { raw, id } = decodeCursor(after);
        if (!uuid.safeParse(id).success) throw AppError.fromCode(ERROR_CODES.VALIDATION_ERROR);
        key = { ts: raw, id };
      }
      const from = new Date(now() - FORWARDER.CATCH_UP_WINDOW_SEC * MS_PER_SEC);
      const items = await repo.listRides({ from, after: key, limit });
      const last = items[items.length - 1];
      return { items, nextCursor: last ? encodeCursor({ receivedAt: last.receivedAt, id: last.id }) : after || null };
    },
  };
}

module.exports = { createForwarderFeedService };
