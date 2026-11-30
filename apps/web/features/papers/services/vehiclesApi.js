import { apiFetch } from '@/lib/api/client'

/** Vehicle papers API (docs/API.md "Vehicles"). apiFetch sets the JSON header and throws ApiError. */
const json = (method, body) => ({ method, body: JSON.stringify(body) })

/** @returns {Promise<object[]>} my saved vehicles with their paper dates */
export async function listVehicles() { return (await apiFetch('/vehicles')).data.vehicles }
export async function getVehicle(id) { return (await apiFetch(`/vehicles/${id}`)).data.vehicle }
/** Chassis check can take ~2 minutes on the govt portal; apiFetch has no client timeout. */
export async function addVehicle(body) { return (await apiFetch('/vehicles', json('POST', body))).data.vehicle }
export async function removeVehicle(id) { await apiFetch(`/vehicles/${id}`, { method: 'DELETE' }) }
export async function refreshVehicle(id) { await apiFetch(`/vehicles/${id}/refresh`, { method: 'POST' }) }
export async function setAlerts(id, body) { return (await apiFetch(`/vehicles/${id}/alerts`, json('PATCH', body))).data }
/** RC Details / Challan switches for one saved vehicle; both off removes it. */
export async function setTools(id, body) { return (await apiFetch(`/vehicles/${id}/tools`, json('PATCH', body))).data }
