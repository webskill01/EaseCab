'use client'

import { useQuery } from '@tanstack/react-query'
import { fetchRenewalSummary } from '../services/renewalsApi'

/** Renewals-tab summary, refreshed every minute like the list below it. */
export function useRenewalSummary() {
  return useQuery({ queryKey: ['renewal-summary'], queryFn: fetchRenewalSummary, refetchInterval: 60000 })
}
