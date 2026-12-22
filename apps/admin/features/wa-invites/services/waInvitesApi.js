import { apiFetch } from '@/lib/api/client'

/** GET /admin/wa-invites?page=&status=&q= → { links, counts, meta }. */
export async function fetchWaInvites({ page = 1, status = 'new', q = '' } = {}) {
  const params = new URLSearchParams({ page: String(page), status })
  if (q) params.set('q', q)
  const { data, meta } = await apiFetch(`/admin/wa-invites?${params.toString()}`)
  return { links: data.links, counts: data.counts, meta }
}

/** GET /admin/wa-invites/auto-join → { dailyMax, maxGroups, coverage: { total, safe, waiting, noLink } | null, sessions: [{ slot, name, on, groups, today, pausedUntil, restUntil }] }. */
export async function fetchAutoJoin() {
  const { data } = await apiFetch('/admin/wa-invites/auto-join')
  return data
}

/** PATCH /admin/wa-invites/auto-join — switch one session's auto-join on or off. */
export async function setAutoJoin({ slot, on }) {
  const { data } = await apiFetch('/admin/wa-invites/auto-join', { method: 'PATCH', body: JSON.stringify({ slot, on }) })
  return data
}

/** PATCH /admin/wa-invites/:id — 'avoided' hides a link for good, 'new' restores it. */
export async function setWaInviteStatus(id, status) {
  const { data } = await apiFetch(`/admin/wa-invites/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
  return data.link
}
