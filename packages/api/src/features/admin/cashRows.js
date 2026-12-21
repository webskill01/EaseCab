'use strict';

const { Prisma } = require('@prisma/client');
const { ADMIN_STATISTICS, PAYMENT_STATUS, DAY_PASS } = require('@easecab/shared');

/**
 * Every rupee collected (plans + day passes + border-tax fees), `at` in IST. Same rules as
 * growthDaily, so Track Record revenue matches the Statistics tab: free members' real payments count.
 * @param {string[]} phones - excluded accounts
 */
const cashRows = (phones) => Prisma.sql`
  SELECT pm.updated_at AT TIME ZONE ${ADMIN_STATISTICS.TIMEZONE} AS at, pm.amount,
         CASE WHEN pm.amount = ${DAY_PASS.PRICE_PAISE} THEN 'pass' ELSE 'plan' END AS kind
  FROM payments pm JOIN users cu ON cu.id = COALESCE(pm.on_behalf_of_user_id, pm.user_id)
  WHERE pm.status::text = ${PAYMENT_STATUS.CAPTURED} AND cu.phone <> ALL(${phones})
  UNION ALL
  SELECT f.paid_at AT TIME ZONE ${ADMIN_STATISTICS.TIMEZONE}, f.amount, 'fee'
  FROM border_tax_fees f JOIN users cu ON cu.id = f.user_id
  WHERE f.paid_at IS NOT NULL AND cu.phone <> ALL(${phones})`;

module.exports = { cashRows };
