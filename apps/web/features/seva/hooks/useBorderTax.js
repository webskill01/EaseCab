import { useMemo, useSyncExternalStore } from 'react'
import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { openCheckout } from '@/features/subscription/services/cashfreeClient'
import { getEstimate, getFee, createFeeOrder, verifyFee, createFiling, listFilings, listLiveStates, getFiling, getReceiptUrl, sendCaptcha, refreshCaptcha, confirmFare, cancelFiling, unlockFiling } from '../services/borderTaxApi'
import { isFinal, gettingReceipt, unlocking, BT_POLL_MS } from '../lib/borderTax'
import { BT_LIVE_STATES } from '../lib/states'
import { ANALYTICS_EVENT, ANALYTICS_PAYMENT_KIND } from '@easecab/shared'
import { track } from '@/features/analytics/lib/analytics'

const LIST_KEY = ['bordertax']

/** The caller's filing history, 20 per page; `data` = all loaded pages flattened. */
export function useFilings() {
  const q = useInfiniteQuery({
    queryKey: [...LIST_KEY, 'list'],
    queryFn: listFilings,
    initialPageParam: null,
    getNextPageParam: (last) => last.nextCursor || undefined,
    staleTime: 30000,
    // a filing still running → keep the list fresh so a backed-out filing reopens when its QR / code is up
    refetchInterval: (q) => (q.state.data?.pages[0]?.filings[0] && !isFinal(q.state.data.pages[0].filings[0].status) ? BT_POLL_MS : false),
  })
  const data = useMemo(() => q.data?.pages.flatMap((p) => p.filings), [q.data])
  return { ...q, data }
}

/** States the picker offers; the built-in list until the API answers (the API still refuses a paused one). */
const useStates = () => useQuery({ queryKey: [...LIST_KEY, 'states'], queryFn: listLiveStates, staleTime: 60000 })
export function useLiveStates() {
  return useStates().data?.live ?? BT_LIVE_STATES
}

/** Govt sites the watcher reads as down — the form warns before Pay (the API refuses with portalDown). */
export function useDownSites() {
  return useStates().data?.down ?? []
}

/** One filing, polled every 2s until it reaches a final status (and any lock clear has finished). */
export function useFiling(id) {
  return useQuery({
    queryKey: [...LIST_KEY, id],
    queryFn: () => getFiling(id),
    enabled: Boolean(id),
    staleTime: 0,
    refetchInterval: (q) => (q.state.data && isFinal(q.state.data.status) && !gettingReceipt(q.state.data) && !unlocking(q.state.data) ? false : BT_POLL_MS),
  })
}

/** Presigned receipt PDF link for a paid filing (expires — refetched when stale). */
export function useReceiptUrl(id, enabled) {
  return useQuery({ queryKey: [...LIST_KEY, id, 'receipt'], queryFn: () => getReceiptUrl(id), enabled: Boolean(id && enabled), staleTime: 120000, retry: false })
}

/** Usual govt tax for this form's state/seats/mode/days (null = no reliable data). */
export function useEstimate({ stateCd, seats, taxMode, days }) {
  const q = { stateCd, seats, taxMode: taxMode || '1', days: days || 1 }
  return useQuery({ queryKey: [...LIST_KEY, 'estimate', q], queryFn: () => getEstimate(q), enabled: Boolean(stateCd && seats), staleTime: 3_600_000 })
}

/** ₹15 fee quote ({ feePaise, credit }); under LIST_KEY so a new filing refreshes it. */
export function useFee() {
  return useQuery({ queryKey: [...LIST_KEY, 'fee'], queryFn: getFee, staleTime: 30000 })
}

/**
 * Pays the ₹15 fee: order → Cashfree modal → the API asks Cashfree. Never trusts the modal.
 * @returns {Promise<'paid'|'pending'|'closed'>} closed = modal shut unpaid; throws on anything else
 */
export async function payFee() {
  track(ANALYTICS_EVENT.CHECKOUT_STARTED, { plan: ANALYTICS_PAYMENT_KIND.BT_FEE })
  const order = await createFeeOrder()
  if (order.alreadyPaid) return 'paid'
  await openCheckout({ order })
  const res = await verifyFee(order.orderId)
  if (res.paid) return 'paid'
  if (res.reason === 'pending') return 'pending'
  if (res.reason === 'not_paid') return 'closed'
  throw new Error('FEE_NOT_PAID')
}

/**
 * Starts a filing, taking the ₹15 only when the API says it is all that's missing (402): a busy site,
 * locked vehicle or down portal is refused before any money moves.
 * @param {() => Promise<object>} create
 * @param {number} feePaise - fee the driver agreed to on the confirm sheet; 0 = never open a checkout
 * @returns {Promise<?object>} the filing; null = driver closed the checkout. Fee errors carry `fee`: 'pending'|'failed'
 */
export async function fileWithFee(create, feePaise) {
  try {
    return await create()
  } catch (e) {
    if (!feePaise || e.status !== 402) throw e
  }
  const paid = await payFee().catch(() => 'failed')
  if (paid === 'closed') return null
  if (paid !== 'paid') throw Object.assign(new Error('FEE_NOT_PAID'), { fee: paid })
  return create()
}

/** create / captcha / fare / cancel / unlock — each refreshes the history + the open filing. */
export function useBorderTaxActions() {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: LIST_KEY })
  return {
    create: useMutation({ mutationFn: createFiling, onSuccess: (_, body) => { track(ANALYTICS_EVENT.BT_STARTED, { state: body?.stateCd }); return refresh() } }),
    captcha: useMutation({ mutationFn: ({ id, answer }) => sendCaptcha(id, answer), onSuccess: refresh }),
    refresh: useMutation({ mutationFn: (id) => refreshCaptcha(id), onSuccess: refresh }),
    fare: useMutation({ mutationFn: ({ id, confirm }) => confirmFare(id, confirm), onSuccess: (_, { confirm }) => { track(ANALYTICS_EVENT.BT_FARE_ANSWERED, { confirm }); return refresh() } }),
    cancel: useMutation({ mutationFn: (id) => cancelFiling(id), onSuccess: refresh }),
    unlock: useMutation({ mutationFn: (id) => unlockFiling(id), onSuccess: refresh }),
  }
}

/** Seconds until `deadline` (ISO / Date), ticking each second; null without a deadline. */
// on each wall-clock second (+30ms): a free-running 1s interval drifted across the boundary → a second skipped or shown twice
const tickEverySecond = (cb) => {
  let t
  const next = () => { t = setTimeout(() => { cb(); next() }, 1030 - (Date.now() % 1000)) }
  next()
  return () => clearTimeout(t)
}
const nowSec = () => Math.floor(Date.now() / 1000)

export function useSecondsLeft(deadline) {
  // a live 1s clock: a "now" held in state from mount made the first frame show a stale, too-long time
  const now = useSyncExternalStore(tickEverySecond, nowSec, nowSec)
  return deadline ? Math.max(0, Math.ceil(new Date(deadline).getTime() / 1000) - now) : null
}
