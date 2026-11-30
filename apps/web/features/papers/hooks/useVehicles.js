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
export const useDueCount = () => dueTotals(useVehicles().data).due

function useInvalidating(fn) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: KEY }) })
}
export const useAddVehicle = () => useInvalidating(api.addVehicle)
export const useRemoveVehicle = () => useInvalidating(api.removeVehicle)
export const useRefreshVehicle = () => useInvalidating(api.refreshVehicle)
export const useSetAlerts = () => useInvalidating(({ id, ...body }) => api.setAlerts(id, body))
