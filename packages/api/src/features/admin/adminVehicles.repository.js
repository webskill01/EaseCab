'use strict';

const { normaliseRegnNo, ADMIN_STATISTICS, CHALLAN_CHECK } = require('@easecab/shared');

const SELECT = Object.freeze({
  id: true, createdAt: true, chassisVerifiedAt: true, alerts: true, papersOn: true, challanOn: true,
  user: { select: { id: true, name: true, phone: true, profilePicUrl: true, baseCity: true, subscription: { select: { status: true, expiresAt: true } } } },
  vehicle: { select: { id: true, regnNo: true, regnDate: true, category: true, lookupStatus: true, lastLookupAt: true, challanStatus: true, challanCheckedAt: true, challans: { select: { status: true, amount: true } }, documents: { select: { type: true, validUpto: true, fetchedAt: true } } } },
});

/** q hits the regn no (normalised) or the driver's name / phone. */
const buildWhere = (q) => (q ? { OR: [
  { vehicle: { regnNo: { contains: normaliseRegnNo(q) } } },
  { user: { phone: { contains: q } } },
  { user: { name: { contains: q, mode: 'insensitive' } } },
] } : {});

const REAL = Object.freeze({ NOT: { user: { phone: { in: [...ADMIN_STATISTICS.EXCLUDED_PHONES] } } } }); // test accounts out of usage counts
const drivers = (prisma, where) => prisma.userVehicle.groupBy({ by: ['userId'], where: { ...REAL, ...where }, orderBy: { userId: 'asc' } });

/**
 * Admin vehicles data access (Phase 32): every saved vehicle linked to its account.
 * @param {{ prisma: import('@prisma/client').PrismaClient }} deps
 */
function createAdminVehiclesRepository({ prisma }) {
  return {
    /** Page of user↔vehicle links (newest first) + match count. Test accounts stay listed. */
    async list({ page, limit, q }) {
      const where = buildWhere(q);
      const [rows, matched] = await prisma.$transaction([
        prisma.userVehicle.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit, select: SELECT }),
        prisma.userVehicle.count({ where }),
      ]);
      return { rows, matched };
    },

    /**
     * Usage totals across RC Details + Challan, real accounts only. soonIso = last "due" day; weekAgo = start of "new this week".
     * ponytail: groupBy pulls one row per driver and challans are summed in JS; fine to ~50k rows, move to SQL past that.
     */
    async summary({ soonIso, weekAgo }) {
      const owned = { owners: { some: REAL } };
      const [any, rc, challan, fresh, vehicles, due, failing, challans] = await prisma.$transaction([
        drivers(prisma, {}),
        drivers(prisma, { papersOn: true }),
        drivers(prisma, { challanOn: true, vehicle: { challanStatus: { not: CHALLAN_CHECK.NEVER } } }), // Challan on by default for older vehicles: count only checked ones
        drivers(prisma, { createdAt: { gte: weekAgo } }),
        prisma.vehicle.count({ where: owned }),
        prisma.vehicle.count({ where: { owners: { some: { ...REAL, papersOn: true } }, documents: { some: { validUpto: { lte: new Date(`${soonIso}T00:00:00Z`) } } } } }),
        prisma.vehicle.count({ where: { owners: { some: { ...REAL, challanOn: true } }, challanStatus: CHALLAN_CHECK.FAILED } }),
        prisma.challan.findMany({ where: { vehicle: { owners: { some: { ...REAL, challanOn: true } } } }, select: { vehicleId: true, status: true, amount: true } }),
      ]);
      return { any: any.length, rc: rc.length, challan: challan.length, fresh: fresh.length, vehicles, due, failing, challans };
    },
  };
}

module.exports = { createAdminVehiclesRepository };
