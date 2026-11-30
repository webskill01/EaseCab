'use strict';

const { normaliseRegnNo } = require('@easecab/shared');

const SELECT = Object.freeze({
  id: true, createdAt: true, chassisVerifiedAt: true, alerts: true,
  user: { select: { id: true, name: true, phone: true, profilePicUrl: true, baseCity: true, subscription: { select: { status: true, expiresAt: true } } } },
  vehicle: { select: { id: true, regnNo: true, regnDate: true, category: true, lookupStatus: true, lastLookupAt: true, documents: { select: { type: true, validUpto: true, fetchedAt: true } } } },
});

/** q hits the regn no (normalised) or the driver's name / phone. */
const buildWhere = (q) => (q ? { OR: [
  { vehicle: { regnNo: { contains: normaliseRegnNo(q) } } },
  { user: { phone: { contains: q } } },
  { user: { name: { contains: q, mode: 'insensitive' } } },
] } : {});

/**
 * Admin vehicles data access (Phase 32): every saved vehicle linked to its account.
 * @param {{ prisma: import('@prisma/client').PrismaClient }} deps
 */
function createAdminVehiclesRepository({ prisma }) {
  return {
    /** Page of user↔vehicle links (newest first) + totals. soonIso = last day that counts as "due". */
    async list({ page, limit, q, soonIso }) {
      const where = buildWhere(q);
      const [rows, matched, links, vehicles, drivers, due] = await prisma.$transaction([
        prisma.userVehicle.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit, select: SELECT }),
        prisma.userVehicle.count({ where }),
        prisma.userVehicle.count(),
        prisma.vehicle.count({ where: { owners: { some: {} } } }),
        prisma.userVehicle.groupBy({ by: ['userId'], orderBy: { userId: 'asc' } }),
        prisma.vehicle.count({ where: { owners: { some: {} }, documents: { some: { validUpto: { lte: new Date(`${soonIso}T00:00:00Z`) } } } } }),
      ]);
      return { rows, matched, links, vehicles, drivers: drivers.length, due };
    },
  };
}

module.exports = { createAdminVehiclesRepository };
