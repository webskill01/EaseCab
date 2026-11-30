import { apiFetch } from '@/lib/api/client'

/** GET /admin/vehicles?page=&q= → { vehicles, summary, meta }. */
export async function fetchVehicles({ page = 1, q = '' } = {}) {
  const params = new URLSearchParams({ page: String(page) })
  if (q) params.set('q', q)
  const { data, meta } = await apiFetch(`/admin/vehicles?${params.toString()}`)
  return { ...data, meta }
}
