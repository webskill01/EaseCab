'use strict';

const { SUBSCRIPTION_STATUS, VEHICLE_DOC_SOON_DAYS, DAY_MS, istToday } = require('@easecab/shared');
const { present } = require('../vehicles/vehicles.service');
const { createPresign } = require('./presign');

const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * Admin vehicles view (Phase 32): saved vehicles with specs, paper dates and the owning account.
 * @param {{ repo: ReturnType<import('./adminVehicles.repository').createAdminVehiclesRepository>, r2?: object }} deps
 */
function createAdminVehiclesService({ repo, r2 }) {
  const presign = createPresign(r2);

  return {
    async list({ page, limit, q }, now = new Date()) {
      const soonIso = new Date(Date.parse(istToday(now)) + VEHICLE_DOC_SOON_DAYS * DAY_MS).toISOString().slice(0, 10);
      const { rows, matched, links, vehicles, drivers, due } = await repo.list({ page, limit, q, soonIso });
      const items = await Promise.all(rows.map(async (r) => {
        const sub = r.user.subscription;
        const v = present({ ...r.vehicle, alerts: r.alerts, documents: r.vehicle.documents.map((d) => ({ ...d, validUpto: iso(d.validUpto) })) }, now);
        return {
          id: r.id,
          addedAt: r.createdAt,
          chassisVerifiedAt: r.chassisVerifiedAt,
          alertsOn: v.documents.filter((d) => r.alerts?.[d.type]?.on !== false).length, // no saved pref = on (reminder default)
          user: {
            id: r.user.id, name: r.user.name ?? null, phone: r.user.phone ?? null, baseCity: r.user.baseCity ?? null,
            avatarUrl: await presign(r.user.profilePicUrl),
            member: Boolean(sub && sub.status === SUBSCRIPTION_STATUS.ACTIVE && sub.expiresAt > now),
          },
          vehicle: { ...v, regnDate: iso(r.vehicle.regnDate), category: r.vehicle.category ?? null },
        };
      }));
      return { items, page, limit, total: matched, summary: { links, vehicles, drivers, due } };
    },
  };
}

module.exports = { createAdminVehiclesService };
