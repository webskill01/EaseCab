'use strict';

const { CHALLAN_CHECK } = require('@easecab/shared');

const CHALLAN_SELECT = { id: true, challanNo: true, issuedOn: true, state: true, amount: true, status: true, offence: true, section: true, location: true, photoKeys: true };
const VEHICLE_SELECT = { id: true, regnNo: true, regnDate: true, challanStatus: true, challanCheckedAt: true, challans: { select: CHALLAN_SELECT, orderBy: { issuedOn: 'desc' } } };
const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const toDate = (s) => (s ? new Date(`${s}T00:00:00Z`) : null);
const mapVehicle = (v) => ({ ...v, regnDate: iso(v.regnDate), challans: v.challans.map((c) => ({ ...c, issuedOn: iso(c.issuedOn) })) });

/** @param {import('@prisma/client').PrismaClient} prisma */
function createChallansRepository(prisma) {
  return {
    /** User's vehicles with Challan on, newest first. */
    async listForUser(userId) {
      const rows = await prisma.userVehicle.findMany({ where: { userId, challanOn: true }, orderBy: { createdAt: 'desc' }, select: { vehicle: { select: VEHICLE_SELECT } } });
      return rows.map((r) => mapVehicle(r.vehicle));
    },
    async findForUser(userId, vehicleId) {
      const r = await prisma.userVehicle.findFirst({ where: { userId, vehicleId, challanOn: true }, select: { vehicle: { select: VEHICLE_SELECT } } });
      return r ? mapVehicle(r.vehicle) : null;
    },
    async listByVehicle(vehicleId) { return prisma.challan.findMany({ where: { vehicleId }, select: CHALLAN_SELECT }); },
    /** Upsert by challan no. Photos are written separately. */
    async saveChallans(vehicleId, list, now) {
      return prisma.$transaction(list.map(({ challanNo, issuedOn, ...rest }) => {
        const data = { ...rest, issuedOn: toDate(issuedOn), fetchedAt: now };
        return prisma.challan.upsert({ where: { challanNo }, create: { vehicleId, challanNo, ...data }, update: data, select: { id: true, challanNo: true } });
      }));
    },
    async setPhotos(id, photoKeys) { await prisma.challan.update({ where: { id }, data: { photoKeys } }); },
    async deleteChallans(ids) { if (ids.length) await prisma.challan.deleteMany({ where: { id: { in: ids } } }); },
    async setCheck(vehicleId, data) { await prisma.vehicle.update({ where: { id: vehicleId }, data }); },
    async queue(vehicleId, at) { await prisma.vehicle.update({ where: { id: vehicleId }, data: { challanStatus: CHALLAN_CHECK.QUEUED, challanNextAt: at } }); },
    async watchers(vehicleId) { return prisma.userVehicle.count({ where: { vehicleId, challanOn: true } }); },
    // EXPLAIN ANALYZE: run on the test DB before merge (index vehicles.challan_next_at).
    /** Oldest due vehicle someone watches; needs the regn date for the portal form. */
    async findDue(now) {
      return prisma.vehicle.findFirst({
        where: { challanNextAt: { lte: now }, regnDate: { not: null }, owners: { some: { challanOn: true } } },
        orderBy: { challanNextAt: 'asc' },
        select: { id: true, regnNo: true, regnDate: true },
      }).then((v) => (v ? { ...v, regnDate: iso(v.regnDate) } : null));
    },
  };
}

module.exports = { createChallansRepository };
