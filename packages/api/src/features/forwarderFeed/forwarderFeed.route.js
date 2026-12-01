'use strict';

const express = require('express');
const { FORWARDER, forwarderRidesQuerySchema } = require('@easecab/shared');
const { validate } = require('../../middleware/validate');
const { sendSuccess } = require('../../http/respond');
const { createSyncTokenGate } = require('../memberSync/memberSync.route');

/**
 * Internal read-only bot-ride feed for the WhatsApp group forwarder (separate repo),
 * mounted at /api/v1/internal/forwarder when FORWARDER_TOKEN is set. Auth:
 * x-forwarder-token, constant-time, failed-token 429 like the other sync APIs.
 * rawText carries the poster's phone: it is sent, never logged.
 *
 * @param {object} deps
 * @param {ReturnType<import('./forwarderFeed.service').createForwarderFeedService>} deps.service
 * @param {string} deps.token
 * @param {import('ioredis').Redis} deps.redis
 * @param {{ warn: Function }} deps.logger
 * @returns {import('express').Router}
 */
function createForwarderFeedRouter({ service, token, redis, logger }) {
  const router = express.Router();
  router.use(createSyncTokenGate({ name: 'forwarder', token, header: FORWARDER.TOKEN_HEADER, redis, logger }));

  // SSE: one `ride` event per bot ride saved. Not async — it must hold the connection.
  router.get('/rides/stream', (req, res) => {
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no', // Nginx must not buffer (also pinned in deploy/nginx)
    });
    res.flushHeaders();
    res.write(': connected\n\n');
    res.on('error', () => {}); // client drop mid-write; 'close' below cleans up
    const heartbeat = setInterval(() => res.write(': ping\n\n'), FORWARDER.HEARTBEAT_MS);
    const off = service.onRide((ride) => res.write(`event: ride\ndata: ${JSON.stringify(ride)}\n\n`));
    req.on('close', () => {
      clearInterval(heartbeat);
      off();
    });
  });

  // Catch-up after a stream reconnect: last 10 minutes, keyset-paged, oldest first.
  router.get('/rides', validate(forwarderRidesQuerySchema, 'query'), async (req, res) => {
    sendSuccess(res, { data: await service.listRides(req.valid.query) });
  });

  return router;
}

module.exports = { createForwarderFeedRouter };
