'use client'

import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { fetchRenewals } from '../services/renewalsApi'
import { useSessionState } from '@/features/shell/hooks/useSessionState'

const NO_FILTERS = { q: '', nth: 'all', sort: 'newest' }

/** Renewals list, paged + searchable/filterable on the server; refreshed every minute like Statistics. */
export function useRenewals() {
  const [page, setPage] = useSessionState('renewals:page', 1)
  const [filters, setFilters] = useSessionState('renewals:filters', NO_FILTERS)
  /** set('nth') → handler that changes one filter and goes back to page 1. */
  const set = (key) => (value) => { setFilters({ ...filters, [key]: value }); setPage(1) }
  const query = useQuery({
    queryKey: ['renewals', page, filters],
    queryFn: () => fetchRenewals({ page, ...filters }),
    placeholderData: keepPreviousData,
    refetchInterval: 60000,
  })
  return {
    page, setPage, filters, set,
    items: query.data?.renewals ?? [],
    total: query.data?.meta?.total ?? 0,
    limit: query.data?.meta?.limit ?? 30,
    isLoading: query.isLoading,
    isError: query.isError,
  }
}
