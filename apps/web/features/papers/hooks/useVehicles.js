'use client'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { dueTotals } from '../lib/papersView'
import * as api from '../services/vehiclesApi'

const KEY = ['vehicles']
const POLL_MS = 4000
const STALE_MS = 5 * 60 * 1000

export const useVehicles = () => useQuery({ queryKey: KEY, queryFn: api.listVehicles, staleTime: STALE_MS })

/** One vehicle; polls every 4 s while its first lookup is pending (drives the add sheet's live steps). */
export function useVehicle(id) {
  return useQuery({
    queryKey: [...KEY, id],
    queryFn: () => api.getVehicle(id),
    enabled: Boolean(id),
    staleTime: STALE_MS,
    refetchInterval: (q) => (q.state.data?.lookupStatus === 'pending' ? POLL_MS : false),
  })
}

/** Papers needing action across all vehicles (Seva tile badge). */
export const useDueCount = () => dueTotals(useVehicles().data?.filter((v) => v.papersOn)).due

function useInvalidating(fn) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: KEY }) })
}
export const useAddVehicle = () => useInvalidating(api.addVehicle)
/** Optimistic: drop it from the list now, roll back on error. Only the list refetches (the detail would 404). */
export function useRemoveVehicle() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: api.removeVehicle,
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: KEY, exact: true })
      const prev = qc.getQueryData(KEY)
      qc.setQueryData(KEY, (list) => list?.filter((v) => v.id !== id))
      return { prev }
    },
    onError: (_e, _id, ctx) => qc.setQueryData(KEY, ctx?.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: KEY, exact: true }),
  })
}
export const useRefreshVehicle = () => useInvalidating(api.refreshVehicle)
export const useSetAlerts = () => useInvalidating(({ id, ...body }) => api.setAlerts(id, body))

/** Switch RC Details / Challan for a saved vehicle; both off drops it from the list. */
export function useSetTools() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }) => api.setTools(id, body),
    onMutate: async ({ id, papers, challan }) => {
      await qc.cancelQueries({ queryKey: KEY, exact: true })
      const prev = qc.getQueryData(KEY)
      qc.setQueryData(KEY, (list) => list?.map((v) => (v.id === id ? { ...v, papersOn: papers ?? v.papersOn, challanOn: challan ?? v.challanOn } : v)).filter((v) => v.papersOn || v.challanOn))
      return { prev }
    },
    onError: (_e, _b, ctx) => qc.setQueryData(KEY, ctx?.prev),
    onSettled: () => { qc.invalidateQueries({ queryKey: KEY, exact: true }); qc.invalidateQueries({ queryKey: ['challans'] }) },
  })
}
