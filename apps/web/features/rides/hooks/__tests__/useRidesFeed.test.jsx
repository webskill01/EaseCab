import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('../../services/ridesApi', () => ({
  listRides: vi.fn(),
  listVerifiedRides: vi.fn(),
  RIDES_STREAM_URL: 'http://x/stream',
}))
// Capture the onRide callback so the test can drive live events without EventSource.
let captured = { onRide: null, enabled: null }
vi.mock('../useRideStream', () => ({
  STREAM_STATUS: { IDLE: 'idle', CONNECTING: 'connecting', LIVE: 'live', RECONNECTING: 'reconnecting' },
  useRideStream: (args) => { captured = args; return 'live' },
}))

import { listRides, listVerifiedRides } from '../../services/ridesApi'
import { setTourOn } from '@/features/helper/lib/tours'
import { useRidesFeed, FEED_SUB, mergeNewestFirst } from '../useRidesFeed'

const botRow = (id, over = {}) => ({
  id, displayText: `msg ${id}`, status: 'fresh', pickupCityId: 'c1', dropCityId: 'c2',
  pickupCityName: 'Amritsar', dropCityName: 'Delhi', pickupRaw: 'a', dropRaw: 'b',
  vehicleType: 'Sedan', receivedAt: new Date().toISOString(), ...over,
})

function wrapper({ children }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>
}

beforeEach(() => { vi.clearAllMocks(); captured = { onRide: null, enabled: null } })

describe('useRidesFeed', () => {
  it('loads + normalizes the initial bot page', async () => {
    listRides.mockResolvedValue({ rides: [botRow('r1'), botRow('r2')], nextCursor: null })
    const { result } = renderHook(() => useRidesFeed({ sub: FEED_SUB.RIDES, cityIds: [] }), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.rides.map((r) => r.id)).toEqual(['r1', 'r2'])
    expect(result.current.rides[0]).toMatchObject({ kind: 'bot', from: 'Amritsar', to: 'Delhi' })
    expect(captured.enabled).toBe(true) // SSE on for the bot tab
  })

  it('prepends a matching live ride at top, drops a non-matching one under a city lock', async () => {
    listRides.mockResolvedValue({ rides: [botRow('r1')], nextCursor: null })
    const { result } = renderHook(() => useRidesFeed({ sub: FEED_SUB.RIDES, cityIds: ['c1'] }), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    // touches c1 → kept
    act(() => captured.onRide(botRow('live1', { pickupCityId: 'c1', dropCityId: 'c9' })))
    // touches neither c1 → dropped
    act(() => captured.onRide(botRow('live2', { pickupCityId: 'c7', dropCityId: 'c9' })))
    expect(result.current.rides.map((r) => r.id)).toEqual(['live1', 'r1'])
  })

  it('scrolling near the bottom loads the next (older) page via the cursor', async () => {
    listRides
      .mockResolvedValueOnce({ rides: [botRow('r1'), botRow('r2')], nextCursor: 'cur1' })
      .mockResolvedValueOnce({ rides: [botRow('r3')], nextCursor: null })
    const { result } = renderHook(() => useRidesFeed({ sub: FEED_SUB.RIDES, cityIds: [] }), { wrapper })
    await waitFor(() => expect(result.current.hasMore).toBe(true))
    act(() => result.current.onScroll({ target: { scrollTop: 1000, scrollHeight: 1500, clientHeight: 400 } }))
    await waitFor(() => expect(result.current.rides.map((r) => r.id)).toEqual(['r1', 'r2', 'r3']))
    expect(listRides).toHaveBeenLastCalledWith({ cityIds: [], cursor: 'cur1' })
    expect(result.current.hasMore).toBe(false)
  })

  it('holds new rides back while Disha explains, then lets them in', async () => {
    listRides.mockResolvedValue({ rides: [botRow('r1')], nextCursor: null })
    const { result } = renderHook(() => useRidesFeed({ sub: FEED_SUB.RIDES, cityIds: [] }), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    setTourOn(true)
    act(() => captured.onRide(botRow('live1')))
    expect(result.current.rides.map((r) => r.id)).toEqual(['r1'])
    act(() => setTourOn(false))
    expect(result.current.rides.map((r) => r.id)).toContain('live1')
  })

  it('queues live rides (not prepended) once scrolled down, surfacing a pending count', async () => {
    listRides.mockResolvedValue({ rides: [botRow('r1')], nextCursor: null })
    const { result } = renderHook(() => useRidesFeed({ sub: FEED_SUB.RIDES, cityIds: [] }), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    act(() => result.current.onScroll({ target: { scrollTop: 500 } })) // scroll away from top
    act(() => captured.onRide(botRow('live1')))
    expect(result.current.pendingCount).toBe(1)
    expect(result.current.rides.map((r) => r.id)).toEqual(['r1']) // not yet shown
    act(() => result.current.flushPending())
    expect(result.current.pendingCount).toBe(0)
    expect(result.current.rides.map((r) => r.id)).toEqual(['live1', 'r1'])
  })

  it('verified tab shows only posts; live bot rides never mix in', async () => {
    listVerifiedRides.mockResolvedValue({ posts: [{ id: 'p1', fromCityName: 'Patiala', toCityName: 'Delhi', fromCityId: 'c1', toCityId: 'c2', vehicleType: 'Innova', notes: 'x', createdAt: new Date().toISOString(), status: 'active' }], nextCursor: null })
    const { result } = renderHook(() => useRidesFeed({ sub: FEED_SUB.VERIFIED, cityIds: [] }), { wrapper })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    act(() => captured.onRide(botRow('live1')))
    expect(result.current.rides.map((r) => r.id)).toEqual(['p1'])
    expect(result.current.rides[0]).toMatchObject({ kind: 'verified', id: 'p1', from: 'Patiala' })
  })

  it('live rides that arrive on Driver Duties are already there when switching back', async () => {
    listRides.mockResolvedValue({ rides: [botRow('r1')], nextCursor: null })
    listVerifiedRides.mockResolvedValue({ posts: [], nextCursor: null })
    const { result, rerender } = renderHook(({ sub }) => useRidesFeed({ sub, cityIds: [] }), { wrapper, initialProps: { sub: FEED_SUB.RIDES } })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    rerender({ sub: FEED_SUB.VERIFIED })
    act(() => captured.onRide(botRow('live1')))
    rerender({ sub: FEED_SUB.RIDES })
    expect(result.current.rides.map((r) => r.id)).toEqual(['live1', 'r1']) // first frame, no pop-in
  })
})

describe('mergeNewestFirst', () => {
  const r = (id, min) => ({ id, receivedAt: new Date(Date.UTC(2026, 9, 5, 10, min)).toISOString() })
  it('an old live ride never stays above newer refetched rides', () => {
    const extra = [r('old', 0)] // pinned live 10 min ago
    const base = [r('new2', 10), r('new1', 9), r('old', 0)] // refetch after refocus
    expect(mergeNewestFirst(extra, base).map((x) => x.id)).toEqual(['new2', 'new1', 'old'])
  })
  it('keeps server order untouched when nothing is live', () => {
    const base = [r('a', 1), r('b', 5)]
    expect(mergeNewestFirst([], base).map((x) => x.id)).toEqual(['a', 'b'])
  })
})
