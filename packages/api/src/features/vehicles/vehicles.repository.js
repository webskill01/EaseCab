'use strict';

const { BORDER_TAX_FINAL_STATUSES, CHALLAN_CHECK } = require('@easecab/shared');

const DOC_SELECT = { type: true, validUpto: true, fetchedAt: true };
const VEHICLE_SELECT = { id: true, regnNo: true, regnDate: true, lookupStatus: true, lastLookupAt: true, nextLookupAt: true, documents: { select: DOC_SELECT } };

const OWN_SELECT = { id: true, alerts: true, papersOn: true, challanOn: true, vehicle: { select: VEHICLE_SELECT } };

/** Prisma Date column → 'YYYY-MM-DD' (they're stored as UTC midnight). */
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const toDate = (s) => (s ? new Date(`${s}T00:00:00Z`) : null);

/** @param {import('@prisma/client').PrismaClient} prisma */
function createVehiclesRepository(prisma) {
  const mapVehicle = (v) => ({ ...v, regnDate: iso(v.regnDate), documents: v.documents.map((d) => ({ ...d, validUpto: iso(d.validUpto) })) });
  const mapOwn = (r) => ({ userVehicleId: r.id, alerts: r.alerts, papersOn: r.papersOn, challanOn: r.challanOn, ...mapVehicle(r.vehicle) });

  return {
    /** User's saved vehicles with docs, newest first. */
    async listForUser(userId) {
      const rows = await prisma.userVehicle.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, select: OWN_SELECT });
      return rows.map(mapOwn);
    },
    /** One saved vehicle (by vehicle id) for this user, or null. */
    async findForUser(userId, vehicleId) {
      const r = await prisma.userVehicle.findUnique({ where: { userId_vehicleId: { userId, vehicleId } }, select: OWN_SELECT });
      return r ? mapOwn(r) : null;
    },
    async countForUser(userId) { return prisma.userVehicle.count({ where: { userId } }); },
    async hasForUser(userId, regnNo) { return (await prisma.userVehicle.count({ where: { userId, vehicle: { regnNo } } })) > 0; },
    /** Upsert the vehicle and link it; ticked tools switch on (never off). Challan on -> queued for a check. @returns {Promise<{ vehicleId: string, isNew: boolean }>} */
    async saveForUser(userId, regnNo, now, { papers, challan, regnDate, chassis5 }) {
      const challanQueue = challan ? { challanStatus: CHALLAN_CHECK.QUEUED, challanNextAt: now } : {};
      const vehicle = await prisma.vehicle.upsert({
        where: { regnNo },
        create: { regnNo, chassis5, nextLookupAt: now, regnDate: toDate(regnDate), ...challanQueue },
        update: { chassis5, ...(regnDate ? { regnDate: toDate(regnDate) } : {}), ...challanQueue },
        select: { id: true, lastLookupAt: true },
      });
      const on = { ...(papers ? { papersOn: true } : {}), ...(challan ? { challanOn: true } : {}) };
      await prisma.userVehicle.upsert({
        where: { userId_vehicleId: { userId, vehicleId: vehicle.id } },
        create: { userId, vehicleId: vehicle.id, chassisVerifiedAt: now, papersOn: Boolean(papers), challanOn: Boolean(challan) },
        update: { chassisVerifiedAt: now, ...on },
      });
      return { vehicleId: vehicle.id, isNew: !vehicle.lastLookupAt };
    },
    /** Tool switches; a non-null `now` (Challan switched on) queues a check. */
    async setTools(userVehicleId, { papersOn, challanOn }, vehicleId, now) {
      const ops = [prisma.userVehicle.update({ where: { id: userVehicleId }, data: { papersOn, challanOn } })];
      if (challanOn && now) ops.push(prisma.vehicle.update({ where: { id: vehicleId }, data: { challanStatus: CHALLAN_CHECK.QUEUED, challanNextAt: now } }));
      await prisma.$transaction(ops);
    },
    async removeForUser(userId, vehicleId) { await prisma.userVehicle.deleteMany({ where: { userId, vehicleId } }); },
    async setAlerts(userVehicleId, alerts) { await prisma.userVehicle.update({ where: { id: userVehicleId }, data: { alerts } }); },
    async queueLookup(vehicleId, at) { await prisma.vehicle.update({ where: { id: vehicleId }, data: { nextLookupAt: at } }); },
    // EXPLAIN ANALYZE: TODO before merge (Phase 32 Task 10 note), run on the test DB.
    /** Due vehicles, oldest first, skipping any with a border tax filing still running and any no one saves any more. */
    async findDue(now, limit) {
      const due = await prisma.vehicle.findMany({ where: { nextLookupAt: { lte: now }, owners: { some: { papersOn: true } } }, orderBy: { nextLookupAt: 'asc' }, take: limit * 3, select: { id: true, regnNo: true, chassis5: true, lookupStatus: true, lookupFails: true } });
      if (due.length === 0) return [];
      const busy = await prisma.borderTaxRequest.findMany({ where: { vehicleNo: { in: due.map((v) => v.regnNo) }, status: { notIn: [...BORDER_TAX_FINAL_STATUSES] } }, select: { vehicleNo: true } });
      const busySet = new Set(busy.map((b) => b.vehicleNo));
      return due.filter((v) => !busySet.has(v.regnNo)).slice(0, limit);
    },
    /** Write a lookup outcome: upsert each known date, update status + schedule. */
    async saveLookup(vehicleId, { status, fails, nextLookupAt, regnDate, category, dates, source, now }) {
      const ops = Object.entries(dates || {}).map(([type, d]) => prisma.vehicleDocument.upsert({
        where: { vehicleId_type: { vehicleId, type } },
        create: { vehicleId, type, validUpto: toDate(d), source, fetchedAt: now },
        update: { validUpto: toDate(d), source, fetchedAt: now },
      }));
      ops.push(prisma.vehicle.update({ where: { id: vehicleId }, data: { lookupStatus: status, lookupFails: fails, lastLookupAt: now, nextLookupAt, ...(regnDate ? { regnDate: toDate(regnDate) } : {}), ...(category ? { category } : {}) } }));
      await prisma.$transaction(ops);
    },
    /** Owners of a vehicle (for "papers ready" push). */
    async ownerIds(vehicleId) { return (await prisma.userVehicle.findMany({ where: { vehicleId, papersOn: true }, select: { userId: true } })).map((r) => r.userId); },
    // EXPLAIN ANALYZE: TODO before merge (Phase 32 Task 10 note), run on the test DB.
    /** Docs expiring within [fromIso, toIso] with their savers — reminder sweep input. */
    async findExpiring(fromIso, toIso) {
      return prisma.vehicleDocument.findMany({
        where: { validUpto: { gte: toDate(fromIso), lte: toDate(toIso) } },
        select: { type: true, validUpto: true, fetchedAt: true, vehicle: { select: { id: true, regnNo: true, lastLookupAt: true, owners: { where: { papersOn: true }, select: { id: true, userId: true, alerts: true } } } } },
      });
    },
    /** Claim one reminder send; false when already sent (unique constraint). */
    async claimReminder({ userVehicleId, docType, validUpto, day }) {
      try {
        await prisma.vehicleReminderSent.create({ data: { userVehicleId, docType, validUpto: toDate(validUpto), day } });
        return true;
      } catch (err) {
        if (err.code === 'P2002') return false;
        throw err;
      }
    },
  };
}

module.exports = { createVehiclesRepository };
