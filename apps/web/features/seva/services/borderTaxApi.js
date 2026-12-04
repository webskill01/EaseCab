import { apiFetch } from '@/lib/api/client'

/** Border Tax API (docs/API.md "Border Tax"). Open to all; non-members pay the ₹25 fee first (402 meta.feeRequired otherwise). */

const json = (body) => ({ method: 'POST', body: JSON.stringify(body ?? {}) })

/** Starts a filing. @returns {Promise<object>} filing (status queued) */
export async function createFiling(body) {
  const { data } = await apiFetch('/border-tax', json(body))
  return data.filing
}

/** One page of the caller's filings, newest first. @returns {Promise<{filings, nextCursor}>} */
export async function listFilings({ pageParam } = {}) {
  const cursor = pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''
  const { data, meta } = await apiFetch(`/border-tax?limit=20${cursor}`)
  return { filings: data.filings, nextCursor: meta?.nextCursor ?? null }
}

/** One filing + `live` { step, captcha, deadline, handoff }. */
export async function getFiling(id) {
  const { data } = await apiFetch(`/border-tax/${id}`)
  return data.filing
}

/** States open for new filings (BT_LIVE_STATES minus any the admin paused) + govt sites read as down (state codes / BT_PORTAL_KEY). */
export async function listLiveStates() {
  const { data } = await apiFetch('/border-tax/states')
  return { live: data.live, down: data.down ?? [] }
}

/** Short-lived link to the receipt PDF (in-app QR filings). 404 when none was captured. */
export async function getReceiptUrl(id) {
  const { data } = await apiFetch(`/border-tax/${id}/receipt`)
  return data.url
}

/** Upfront tax guess from our past quotes. @returns {Promise<{taxPaise: ?number}>} */
export const getEstimate = async ({ stateCd, seats, taxMode, days }) =>
  (await apiFetch(`/border-tax/estimate?${new URLSearchParams({ stateCd, seats, taxMode: taxMode || '1', days: String(days || 1) })}`)).data
/** ₹25 fee: what this driver pays to file. @returns {Promise<{feePaise: number, credit: boolean}>} */
export const getFee = async () => (await apiFetch('/border-tax/fee')).data
/** @returns {Promise<{orderId, paymentSessionId, amount, mode} | {alreadyPaid: true}>} */
export const createFeeOrder = async () => (await apiFetch('/border-tax/fee', json())).data
/** @returns {Promise<{paid: boolean, reason: ?string}>} */
export const verifyFee = async (orderId) => (await apiFetch('/border-tax/fee/verify', json({ orderId }))).data
export const sendCaptcha = (id, answer) => apiFetch(`/border-tax/${id}/captcha`, json({ answer }))
export const refreshCaptcha = (id) => apiFetch(`/border-tax/${id}/captcha/refresh`, json())
export const cancelFiling = (id) => apiFetch(`/border-tax/${id}/cancel`, json())
export const unlockFiling = (id) => apiFetch(`/border-tax/${id}/unlock`, json())
export const confirmFare = (id, confirm) => apiFetch(`/border-tax/${id}/fare`, json({ confirm }))

/** QR-screen step for the worker's log (who tapped Pay vs left); fire-and-forget, survives leaving the app. */
export function sendPayEvent(id, type) {
  apiFetch(`/border-tax/${id}/event`, { ...json({ type }), keepalive: true }).catch(() => {}) // ponytail: analytics only, a lost event is fine
}
