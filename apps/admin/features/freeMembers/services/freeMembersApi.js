import { apiFetch } from '@/lib/api/client'

/** GET /admin/complimentary → members[]. */
export async function fetchFreeMembers() {
  const { data } = await apiFetch('/admin/complimentary')
  return data.members
}

/** POST /admin/complimentary → { userId, name, phone, validUntil }. */
export async function addFreeMember({ phone, months, label, note, startDate }) {
  const { data } = await apiFetch('/admin/complimentary', {
    method: 'POST',
    body: JSON.stringify({ phone, months, ...(label ? { label } : {}), ...(note ? { note } : {}), ...(startDate ? { startDate } : {}) }),
  })
  return data
}

/** DELETE /admin/complimentary/:userId. */
export async function removeFreeMember(userId) {
  await apiFetch(`/admin/complimentary/${userId}`, { method: 'DELETE' })
}
