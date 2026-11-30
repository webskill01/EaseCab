'use strict';

/**
 * Pure readers for the NextGen eChallan result table and VIEW DETAILS dialog (cells as innerText).
 * Columns and labels are matched by text so a re-ordered table still reads; an unknown layout throws.
 */
const COLS = Object.freeze({ challanNo: /challan\s*(no|num)/i, issuedOn: /date/i, state: /^state/i, amount: /amount|fine/i, status: /status/i });
const NONE = /no\s+(pending\s+)?(challan|record|data)|not\s+found/i;

/** '28-11-2026 10:15', '28/11/2026' or '2026-11-28' → '2026-11-28'; else null. */
function toIso(s) {
  const t = String(s || '').trim();
  let m = t.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** 'Rs. 1,500' → 1500; '' → null. */
function toRupees(s) {
  const m = String(s || '').match(/\d[\d,]*(\.\d+)?/); // first number: the dot in "Rs." is not a decimal point
  return m ? Math.round(Number(m[0].replace(/,/g, ''))) : null;
}

/** @param {{ headers: string[], rows: string[][] }} table */
function parseList({ headers, rows }) {
  const at = Object.fromEntries(Object.entries(COLS).map(([k, re]) => [k, headers.findIndex((h) => re.test(h))]));
  if (at.challanNo < 0 || at.status < 0) throw new Error('echallan table layout changed');
  const cell = (r, k) => (at[k] < 0 ? null : (r[at[k]] || '').trim() || null);
  return rows.map((r) => ({ challanNo: cell(r, 'challanNo'), issuedOn: toIso(cell(r, 'issuedOn')), state: cell(r, 'state'), amount: toRupees(cell(r, 'amount')), status: cell(r, 'status') }))
    .filter((c) => c.challanNo);
}

const squeeze = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const joined = (list, sep) => list.map(squeeze).filter(Boolean).join(sep).slice(0, 300) || null;

/** @param {{ location?: string, offences?: { section?: string, text?: string }[] }|null} raw read in-page from the details popup */
function parseDetails(raw) {
  const offences = raw?.offences ?? [];
  return { offence: joined(offences.map((o) => o.text), '; '), section: joined(offences.map((o) => o.section), ', '), location: squeeze(raw?.location).slice(0, 300) || null };
}

const isNoChallan = (popupText) => NONE.test(String(popupText || ''));

module.exports = { parseList, parseDetails, isNoChallan, toIso, toRupees };
