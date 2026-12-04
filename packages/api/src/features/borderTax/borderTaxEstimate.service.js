'use strict';

const { BORDER_TAX, TAX_MODE } = require('@easecab/shared');

const DAY_MS = 86_400_000;
const daysOf = (q) => Math.round((q.taxUpto - q.taxFrom + 60_000) / DAY_MS);

/**
 * The one amount ≥AGREE of these quotes share, if there are ≥MIN_QUOTES. Else null (no guess).
 * @param {number[]} amounts paise
 * @returns {?number}
 */
function agreedAmount(amounts) {
  const { MIN_QUOTES, AGREE } = BORDER_TAX.ESTIMATE;
  if (amounts.length < MIN_QUOTES) return null;
  const counts = new Map();
  for (const a of amounts) counts.set(a, (counts.get(a) || 0) + 1);
  const [top, n] = [...counts].sort((x, y) => y[1] - x[1])[0];
  return n / amounts.length >= AGREE ? top : null;
}

/**
 * Upfront border-tax estimate from our own past portal quotes (Part C). The real amount is still
 * the portal's, confirmed at the fare step. Cached 1 h per combo, misses included.
 * @param {{ repo: ReturnType<import('./borderTax.repository').createBorderTaxRepository> }} deps
 */
function createBorderTaxEstimateService({ repo }) {
  return {
    /** @returns {Promise<{ taxPaise: ?number }>} */
    async estimate({ stateCd, seats, taxMode, days }) {
      const byDays = taxMode === TAX_MODE.DAYS;
      const combo = `${stateCd}:${seats}:${taxMode}:${byDays ? days : 0}`;
      const cached = await repo.getEstimate(combo);
      if (cached !== undefined) return { taxPaise: cached };
      const { LOOKBACK_DAYS, CACHE_SEC, SAMPLE } = BORDER_TAX.ESTIMATE;
      const rows = await repo.recentQuotes({ stateCd, seats, taxMode, since: new Date(Date.now() - LOOKBACK_DAYS * DAY_MS) });
      // newest first: a rate change takes over once it fills most of the sample
      const taxPaise = agreedAmount((byDays ? rows.filter((q) => daysOf(q) === days) : rows).slice(0, SAMPLE).map((q) => q.taxPaise));
      await repo.setEstimate(combo, taxPaise, CACHE_SEC);
      return { taxPaise };
    },
  };
}

module.exports = { createBorderTaxEstimateService, agreedAmount };
