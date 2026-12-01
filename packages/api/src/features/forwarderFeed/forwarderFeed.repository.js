'use strict';

const { Prisma } = require('@prisma/client');

// The forwarder item, straight from SQL. receivedAt is emitted as µs ISO text (db-review
// H1): received_at is microsecond timestamptz and a JS Date would truncate it, making
// same-millisecond rides repeat or vanish at a cursor boundary.
const SELECT_ITEM = Prisma.sql`
  SELECT r.id, r.raw_text AS "rawText",
         pc.canonical_name AS "pickupCity", dc.canonical_name AS "dropCity",
         r.pickup_raw AS "pickupRaw", r.drop_raw AS "dropRaw", r.vehicle_type AS "vehicleType",
         r.source_group_id AS "sourceGroupId", r.source_group_name AS "sourceGroupName",
         to_char(r.received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "receivedAt"
  FROM rides r
  LEFT JOIN cities pc ON pc.id = r.pickup_city_id
  LEFT JOIN cities dc ON dc.id = r.drop_city_id`;

/**
 * Forwarder data access (CLAUDE.md §4 — DB only). Bot rides only (`rides`), never
 * posted_rides. Raw SQL so the row-value `(received_at, id) > (…)` range-scans
 * rides_received_at_id_idx (db-review H2). Every value is a bound parameter.
 *
 * @param {object} deps
 * @param {import('@prisma/client').PrismaClient} deps.prisma
 */
function createForwarderFeedRepository({ prisma }) {
  return {
    /**
     * Rides with received_at >= from, strictly after the (ts, id) keyset, oldest first.
     * @param {{ from: Date, after?: { ts: string, id: string }, limit: number }} args
     * @returns {Promise<Array<object>>}
     */
    async listRides({ from, after, limit }) {
      const afterSql = after
        ? Prisma.sql`AND (r.received_at, r.id) > (${after.ts}::timestamptz, ${after.id}::uuid)`
        : Prisma.empty;
      return prisma.$queryRaw`${SELECT_ITEM}
        WHERE r.received_at >= ${from}::timestamptz ${afterSql}
        ORDER BY r.received_at ASC, r.id ASC
        LIMIT ${limit}`;
    },

    /**
     * One bot ride by id, or null (deleted / not a bot ride).
     * @param {string} id
     * @returns {Promise<object|null>}
     */
    async findRideById(id) {
      const rows = await prisma.$queryRaw`${SELECT_ITEM} WHERE r.id = ${id}::uuid`;
      return rows[0] || null;
    },
  };
}

module.exports = { createForwarderFeedRepository };
