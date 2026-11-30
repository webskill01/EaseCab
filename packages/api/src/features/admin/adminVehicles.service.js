'use strict';

const { SUBSCRIPTION_STATUS, VEHICLE_DOC_SOON_DAYS, DAY_MS, istToday, isPendingChallan } = require('@easecab/shared');
const { present } = require('../vehicles/vehicles.service');
const { createPresign } = require('./presign');

const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const WEEK_DAYS = 7;

/** Pending challans → { count, amount }. */
const pendingOf = (challans) => challans.filter((c) => isPendingChallan(c.status))
  .reduce((t, c) => ({ count: t.count + 1, amount: t.amount + (c.amount || 0) }), { count: 0, amount: 0 });

/** Repo totals → the summary tiles: drivers per tool, vehicles, papers due, pending challans. */
function toSummary({ any, rc, challan, fresh, vehicles, due, failing, challans }) {
  const pending = challans.filter((c) => isPendingChallan(c.status));
  return {
    drivers: any, rcDrivers: rc, challanDrivers: challan, newDrivers: fresh, vehicles, due, challanFailing: failing,
    challanVehicles: new Set(pending.map((c) => c.vehicleId)).size, pendingAmount: pendingOf(challans).amount,
  };
}

/**
 * Admin vehicles view (Phase 32/33): saved vehicles with RC paper dates, challan result, the owning account, and usage totals for both tools.
 * @param {{ repo: ReturnType<import('./adminVehicles.repository').createAdminVehiclesRepository>, r2?: object }} deps
 */
function createAdminVehiclesService({ repo, r2 }) {
  const presign = createPresign(r2);

  return {
    async list({ page, limit, q }, now = new Date()) {
      const soonIso = new Date(Date.parse(istToday(now)) + VEHICLE_DOC_SOON_DAYS * DAY_MS).toISOString().slice(0, 10);
      const weekAgo = new Date(now.getTime() - WEEK_DAYS * DAY_MS);
      const [{ rows, matched }, totals] = await Promise.all([repo.list({ page, limit, q }), repo.summary({ soonIso, weekAgo })]);
      const items = await Promise.all(rows.map(async (r) => {
        const sub = r.user.subscription;
        const { challans, challanStatus, challanCheckedAt, ...vehicle } = r.vehicle;
        const v = present({ ...vehicle, alerts: r.alerts, documents: r.vehicle.documents.map((d) => ({ ...d, validUpto: iso(d.validUpto) })) }, now);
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
          tools: { rc: r.papersOn, challan: r.challanOn },
          challan: { status: challanStatus, checkedAt: challanCheckedAt, pending: pendingOf(challans) },
          vehicle: { ...v, regnDate: iso(r.vehicle.regnDate), category: r.vehicle.category ?? null },
        };
      }));
      return { items, page, limit, total: matched, summary: toSummary(totals) };
    },
  };
}

module.exports = { createAdminVehiclesService };
