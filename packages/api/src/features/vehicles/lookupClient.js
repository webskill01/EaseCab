'use strict';

const { VEHICLE_LOOKUP, LOOKUP_RESULT, istToday } = require('@easecab/shared');

class NodeDownError extends Error {}

/** Stub dates relative to today so the UI shows all three tones in dev. */
function stubDates() {
  const plus = (d) => istToday(new Date(Date.now() + d * 86400000));
  return { ins: plus(12), fit: plus(200), puc: plus(-3), tax: plus(40), pmt: plus(900) };
}

/**
 * Root → lookup node client.
 * @param {{ nodes?: string[], secret?: string, stub?: boolean, fetch?: typeof fetch }} cfg
 */
function createLookupClient({ nodes = [], secret, stub = false, fetch = globalThis.fetch }) {
  async function call(nodeIdx, path, body) {
    const base = nodes[nodeIdx % nodes.length];
    let r;
    try {
      r = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-lookup-secret': secret },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(VEHICLE_LOOKUP.NODE_TIMEOUT_MS),
      });
    } catch (err) {
      throw new NodeDownError(err.message);
    }
    if (r.status === 502) return { status: LOOKUP_RESULT.BLOCKED };
    if (!r.ok) throw new NodeDownError(`node ${r.status}`);
    return r.json();
  }

  return {
    nodeCount: stub ? 1 : nodes.length,
    /** @returns {Promise<{ status: string, dates?: object, regnDate?: string|null }>} */
    async checkpost(regnNo, nodeIdx = 0) {
      if (stub) return { status: LOOKUP_RESULT.OK, dates: stubDates(), regnDate: '2022-05-31', category: 'LPV' };
      return call(nodeIdx, '/checkpost', { regnNo });
    },
    /** @returns {Promise<{ match: boolean } | { status: 'blocked' }>} */
    async chassis(regnNo, chassis5) {
      if (stub) return { match: true };
      return call(0, '/chassis', { regnNo, chassis5 });
    },
  };
}

module.exports = { createLookupClient, NodeDownError };
