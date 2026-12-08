'use strict';

const { ANALYTICS } = require('@easecab/shared');

/**
 * Server-side PostHog capture (Phase 40.1) — payments and signups, which only the API
 * sees reliably (ad blockers never touch it). Plain fetch to the capture endpoint;
 * ponytail: no posthog-node, no batching — a few events a minute don't need a queue.
 *
 * Fire-and-forget: never throws, never awaits the network on the caller's path. A
 * missing key gives a no-op client, so dev/tests/cron send nothing.
 *
 * @param {{ key?: string, logger?: { warn: Function } }} opts
 * @returns {{ capture: (distinctId: string, event: string, properties?: object) => void }}
 */
function createAnalytics({ key, logger } = {}) {
  if (!key) return { capture: () => {} };

  return {
    capture(distinctId, event, properties = {}) {
      const body = JSON.stringify({ api_key: key, event, distinct_id: distinctId, properties: { ...properties, source: 'api' } });
      fetch(`${ANALYTICS.HOST}/i/v0/e/`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        signal: AbortSignal.timeout(ANALYTICS.SERVER_TIMEOUT_MS),
      })
        .then((res) => { if (!res.ok) logger?.warn({ event, status: res.status }, 'analytics capture rejected'); })
        .catch((err) => logger?.warn({ event, err: err.message }, 'analytics capture failed'));
    },
  };
}

module.exports = { createAnalytics };
