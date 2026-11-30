'use client'

import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { fetchVehicles } from '../services/vehiclesApi'
import { useSessionState } from '@/features/shell/hooks/useSessionState'

/** Saved vehicles (Phase 32 Papers) with their accounts, searchable by regn no / name / phone. */
export function useVehicles() {
  const [page, setPage] = useSessionState('vehicles:page', 1)
  const [q, setQRaw] = useSessionState('vehicles:q', '')
  const query = useQuery({ queryKey: ['vehicles', q, page], queryFn: () => fetchVehicles({ page, q }), placeholderData: keepPreviousData })
  return {
    page, setPage, q,
    setQ: (v) => { setQRaw(v); setPage(1) },
    items: query.data?.vehicles ?? [],
    summary: query.data?.summary ?? null,
    total: query.data?.meta?.total ?? 0,
    limit: query.data?.meta?.limit ?? 25,
    isLoading: query.isLoading,
    isError: query.isError,
  }
}
