'use strict';

/**
 * Read-only bot-ride feed for the external WhatsApp group forwarder (multibot repo).
 * EaseCab only exposes bot rides; the forwarder owns groups and forwarding logic.
 * Failed-token limit matches the fleet / member-sync gates (20 per IP per hour, via
 * the shared createSyncTokenGate).
 */
const FORWARDER = Object.freeze({
  DEFAULT_LIMIT: 100,
  MAX_LIMIT: 200,
  CATCH_UP_WINDOW_SEC: 10 * 60, // catch-up only covers a stream reconnect gap
  HEARTBEAT_MS: 25 * 1000,
  TOKEN_HEADER: 'x-forwarder-token',
});

module.exports = { FORWARDER };
