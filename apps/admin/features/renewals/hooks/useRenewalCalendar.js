'use client'

import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { fetchRenewalCalendar, fetchRenewalDay } from '../services/renewalsApi'

/** Plans due and renewed for every day of a month ('YYYY-MM'); refreshed every minute like the rest of the tab. */
export function useRenewalCalendar(month) {
  return useQuery({
    queryKey: ['renewal-calendar', month], queryFn: () => fetchRenewalCalendar(month),
    placeholderData: keepPreviousData, refetchInterval: 60000,
  })
}

/** Drivers whose plan runs out on one day ('YYYY-MM-DD'). */
export function useRenewalDay(date) {
  return useQuery({
    queryKey: ['renewal-day', date], queryFn: () => fetchRenewalDay(date), enabled: Boolean(date), refetchInterval: 60000,
  })
}
