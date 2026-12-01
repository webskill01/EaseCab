'use strict';

const { VEHICLE_LOOKUP, LOOKUP_RESULT, CHALLAN, istToday } = require('@easecab/shared');

class NodeDownError extends Error {}

/** Stub dates relative to today so the UI shows all three tones in dev. */
function stubDates() {
  const plus = (d) => istToday(new Date(Date.now() + d * 86400000));
  return { ins: plus(12), fit: plus(200), puc: plus(-3), tax: plus(40), pmt: plus(900) };
}

const STUB_CHALLANS = Object.freeze([
  { challanNo: 'PB0000000000000000001', issuedOn: '2026-11-20', state: 'Punjab', amount: 1500, status: 'Pending', offence: 'Over speeding', section: '183 MVA', location: 'NH-7 Rajpura', photos: [] },
  { challanNo: 'PB0000000000000000002', issuedOn: '2026-08-02', state: 'Punjab', amount: 500, status: 'Disposed', offence: 'No seat belt', section: '194B MVA', location: 'Patiala', photos: [] },
]);

/**
 * Root → lookup node client.
 * @param {{ nodes?: string[], secret?: string, stub?: boolean, fetch?: typeof fetch }} cfg
 */
function createLookupClient({ nodes = [], secret, stub = false, fetch = globalThis.fetch }) {
  async function call(nodeIdx, path, body, timeoutMs = VEHICLE_LOOKUP.NODE_TIMEOUT_MS) {
    const base = nodes[nodeIdx % nodes.length];
    let r;
    try {
      r = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-lookup-secret': secret },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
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
    async checkpost(regnNo, nodeIdx = 0, chassis5 = null) {
      if (stub) return { status: LOOKUP_RESULT.OK, dates: stubDates(), regnDate: '2022-05-31', category: 'LPV' };
      return call(nodeIdx, '/checkpost', chassis5 ? { regnNo, chassis5 } : { regnNo });
    },
    /** @returns {Promise<{ match: boolean } | { status: 'blocked' }>} */
    async chassis(regnNo, chassis5) {
      if (stub) return { match: true };
      return call(0, '/chassis', { regnNo, chassis5 });
    },
    /** eChallan check on the node (~11 s + details/photos). @returns {Promise<{ status: string, challans?: object[] }>} */
    async challan(regnNo, regnDate, skipPhotos = []) {
      if (stub) return { status: LOOKUP_RESULT.OK, challans: STUB_CHALLANS.map((c) => ({ ...c })) };
      return call(0, '/challan', { regnNo, regnDate, skipPhotos }, CHALLAN.NODE_TIMEOUT_MS);
    },
  };
}

module.exports = { createLookupClient, NodeDownError };
