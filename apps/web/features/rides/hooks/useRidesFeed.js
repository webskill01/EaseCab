import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { listRides, listVerifiedRides, RIDES_STREAM_URL } from '../services/ridesApi'
import { toBotVM, toVerifiedVM, matchesCity } from '../lib/normalize'
import { isTourOn, TOUR_END_EVENT } from '@/features/helper/lib/tours'
import { useRideStream, STREAM_STATUS } from './useRideStream'

/** Feed sub-tabs. Live SSE backs the bot feed only; verified is query-driven. */
export const FEED_SUB = Object.freeze({ RIDES: 'rides', VERIFIED: 'verified' })

const LIVE_CAP = 14 // max live-prepended rides held at the top
const PENDING_CAP = 20 // max queued rides while the user is scrolled down
const AGE_TICK_MS = 1000 // 1s: drives the live m:ss countdown on fresh cards (and the fresh→booked flip)
const AT_TOP_PX = 24
const LOAD_MORE_PX = 600 // start fetching the next page this far above the bottom

/**
 * Merge live + base rides, de-duplicated by id (live wins), sorted newest-first by
 * receivedAt. Sorting matters: a refetch (app refocus / SSE reconnect) brings newer
 * rides into `base` while older live-prepended rides still sit in `extra` — without it
 * a 10-min-old ride stayed pinned above the fresh ones. Stable sort keeps ties in order.
 * @param {object[]} extra - live-prepended ride VMs
 * @param {object[]} base - query ride VMs
 * @returns {object[]}
 */
export function mergeNewestFirst(extra, base) {
  const seen = new Set()
  const out = []
  for (const r of [...extra, ...base]) {
    if (seen.has(r.id)) continue
    seen.add(r.id)
    out.push(r)
  }
  if (!extra.length) return out // server order already newest-first; verified tab never has extra
  const at = (r) => new Date(r.receivedAt).getTime() || 0
  return out.sort((a, b) => at(b) - at(a))
}

/**
 * The rides feed state machine: an initial TanStack page + a live SSE merge with the
 * "new rides" queue, the live city-filter lock, and a 20s age tick. Bot rides stream
 * live; the verified tab is query-only. Returns everything the FeedScreen needs.
 *
 * @param {object} args
 * @param {string} args.sub - FEED_SUB value
 * @param {string[]} args.cityIds - locked City ids ([] = All)
 */
export function useRidesFeed({ sub, cityIds, headerRef }) {
  const isVerified = sub === FEED_SUB.VERIFIED

  // Stable key + array identity from the (possibly new-each-render) cityIds prop, so
  // the query, the reset effect, and the live filter don't churn on every render.
  const cityKey = (cityIds || []).join(',')
  const ids = useMemo(() => (cityKey ? cityKey.split(',') : []), [cityKey])

  // Cursor pages: the first page is the newest 20; scrolling near the bottom pulls older
  // pages until the server runs out (the full 24h feed), instead of stopping at 20.
  const query = useInfiniteQuery({
    queryKey: ['feed', sub, cityKey || 'all'],
    queryFn: ({ pageParam }) => {
      const params = { cityIds: ids, cursor: pageParam || undefined }
      return isVerified ? listVerifiedRides(params) : listRides(params)
    },
    initialPageParam: null,
    getNextPageParam: (last) => last.nextCursor || undefined,
    staleTime: 0, // SSE-driven (§15)
  })

  const base = useMemo(() => {
    const pages = query.data?.pages
    if (!pages) return []
    return isVerified ? pages.flatMap((p) => p.posts.map(toVerifiedVM)) : pages.flatMap((p) => p.rides.map(toBotVM))
  }, [query.data, isVerified])

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query
  const loadMoreRef = useRef(() => {})
  loadMoreRef.current = () => { if (hasNextPage && !isFetchingNextPage) fetchNextPage() }

  const [extra, setExtra] = useState([]) // auto-prepended (user at top)
  const [pending, setPending] = useState([]) // queued (user scrolled down)
  const [atTop, setAtTop] = useState(true)
  const [now, setNow] = useState(() => Date.now())
  const atTopRef = useRef(true)
  const scrollRef = useRef(null)

  // City lock change: drop the live overlays (the query refetches for the new cities).
  useEffect(() => {
    setExtra([])
    setPending([])
  }, [cityKey])

  // Tab switch keeps the live rides: wiping them made Live Rides come back showing the
  // stale cached list, then "new" rides popped in on the refetch as if just posted.
  useEffect(() => {
    setAtTop(true)
    atTopRef.current = true
  }, [sub])

  // Age tick — cards recompute fresh/booked from receivedAt vs `now`.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), AGE_TICK_MS)
    return () => clearInterval(id)
  }, [])

  // A live bot ride: drop it if it doesn't touch the locked city; otherwise prepend
  // (at top) or queue (scrolled down) so the user's scroll position is never yanked.
  const isVerifiedRef = useRef(isVerified)
  isVerifiedRef.current = isVerified
  const handleLiveRide = useCallback((raw) => {
    const vm = toBotVM(raw)
    if (!matchesCity(vm, ids)) return
    setNow(Date.now())
    if ((atTopRef.current && !isTourOn()) || isVerifiedRef.current) setExtra((e) => [vm, ...e].slice(0, LIVE_CAP))
    else setPending((p) => [vm, ...p].slice(0, PENDING_CAP))
  }, [ids])

  const streamStatus = useRideStream({
    url: RIDES_STREAM_URL,
    enabled: true, // bot feed only, but kept open on Driver Duties so Live Rides stays current
    onRide: handleLiveRide,
  })

  /** Puts the queued rides into the list. */
  const letIn = useCallback(() => setPending((p) => {
    if (p.length) setExtra((ex) => [...p, ...ex].slice(0, LIVE_CAP))
    return p.length ? [] : p
  }), [])

  const onScroll = useCallback((e) => {
    const el = e?.target
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < LOAD_MORE_PX) loadMoreRef.current()
    // headerRef: a header inside the scroller (feed full-screen mode) — the list's top is below it
    const top = (el?.scrollTop ?? 0) < (headerRef?.current?.offsetHeight ?? 0) + AT_TOP_PX
    atTopRef.current = top
    setAtTop(top)
    if (top && !isTourOn()) letIn() // returning to the top resumes the live merge
  }, [headerRef, letIn])

  useEffect(() => {
    const ended = () => { if (atTopRef.current) letIn() }
    window.addEventListener(TOUR_END_EVENT, ended)
    return () => window.removeEventListener(TOUR_END_EVENT, ended)
  }, [letIn])

  const flushPending = useCallback(() => {
    if (scrollRef.current) scrollRef.current.scrollTo({ top: headerRef?.current?.offsetHeight ?? 0, behavior: 'smooth' })
    atTopRef.current = true
    setAtTop(true)
    letIn()
  }, [headerRef, letIn])

  const rides = useMemo(() => (isVerified ? base : mergeNewestFirst(extra, base)), [isVerified, extra, base])

  return {
    rides,
    now,
    isLoading: query.isLoading,
    isError: query.isError,
    isEmpty: !query.isLoading && !query.isError && rides.length === 0,
    streamStatus,
    isReconnecting: streamStatus === STREAM_STATUS.RECONNECTING,
    pendingCount: pending.length,
    atTop,
    scrollRef,
    onScroll,
    flushPending,
    refetch: query.refetch,
    isFetchingMore: isFetchingNextPage,
    hasMore: Boolean(hasNextPage),
  }
}
