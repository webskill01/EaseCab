'use client'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { isChecking } from '../lib/challanView'
import * as api from '../services/challansApi'

const KEY = ['challans']
const POLL_MS = 5000
const poll = (q) => (isChecking(q.state.data) || q.state.data?.some?.(isChecking) ? POLL_MS : false)

export const useChallanVehicles = () => useQuery({ queryKey: KEY, queryFn: api.listChallans, refetchInterval: poll })
export const useChallanVehicle = (id) => useQuery({ queryKey: [...KEY, id], queryFn: () => api.getChallans(id), enabled: Boolean(id), refetchInterval: poll })
export function useCheckAgain() {
  const qc = useQueryClient()
  return useMutation({ mutationFn: api.checkAgain, onSuccess: () => qc.invalidateQueries({ queryKey: KEY }) })
}
