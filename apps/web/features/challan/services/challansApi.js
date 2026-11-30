import { apiFetch } from '@/lib/api/client'

/** Challan check API (docs/API.md "Challans"). */
export async function listChallans() { return (await apiFetch('/challans')).data.vehicles }
export async function getChallans(id) { return (await apiFetch(`/challans/${id}`)).data.vehicle }
export async function checkAgain(id) { await apiFetch(`/challans/${id}/check`, { method: 'POST' }) }
