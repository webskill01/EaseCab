'use strict';

const { CHECKPOST_DOC_FIELD, VEHICLE_LOOKUP, LOOKUP_RESULT, epochToIsoDate } = require('@easecab/shared');
const crypto = require('node:crypto');
const { encrypt, decrypt, REQ_KEY, RES_KEY } = require('./checkpostCipher');
const { proxyFetchFor } = require('../borderTax/proxy');

const BASE = 'https://services.parivahan.gov.in/checkpostReport/reportServiceApi/';
const HEADERS = Object.freeze({
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'content-type': 'application/json',
  accept: 'application/json, text/plain, */*',
  origin: 'https://services.parivahan.gov.in',
  referer: 'https://services.parivahan.gov.in/checkpostv4/',
});

const CATEGORY_RE = /^[A-Z0-9]{1,10}$/;

/** Checkpost refuses a stateCd equal to the vehicle's own state. */
const stateFor = (regnNo) => (regnNo.startsWith(VEHICLE_LOOKUP.CHECKPOST_STATE) ? VEHICLE_LOOKUP.CHECKPOST_STATE_ALT : VEHICLE_LOOKUP.CHECKPOST_STATE);

/** VahanDtls record → { dates, regnDate, category }. Only dates + vehicle category leave this function (no owner/mobile/chassis). */
function toDates(rec) {
  const dates = {};
  for (const [doc, field] of Object.entries(CHECKPOST_DOC_FIELD)) dates[doc] = epochToIsoDate(rec[field]);
  const category = CATEGORY_RE.test(rec.vchCatg) ? rec.vchCatg : null;
  return { dates, regnDate: epochToIsoDate(rec.regnDt), category };
}

/**
 * Checkpost "Get Details from Vahan" over HTTP + project OCR.
 * @param {{ fetch?: typeof fetch, readCaptcha: (dataUrl: string, len: number) => Promise<string> }} deps
 */
function createCheckpost({ fetch = globalThis.fetch, readCaptcha }) {
  async function post(path, body) {
    const r = await fetch(BASE + path, { method: 'POST', headers: HEADERS, body: encrypt(body, REQ_KEY), signal: AbortSignal.timeout(20000) });
    try { return decrypt(await r.text(), RES_KEY); } catch { return null; }
  }

  /** @returns {Promise<{ status: string, dates?: object, regnDate?: string|null }>} */
  async function lookup(regnNo) {
    for (let tryNo = 1; tryNo <= VEHICLE_LOOKUP.CAPTCHA_TRIES; tryNo += 1) {
      const g = await post('report/gencode', { regnNo });
      if (!g?.imageData) return { status: LOOKUP_RESULT.BLOCKED };
      const img = g.imageData.startsWith('data:') ? g.imageData : `data:image/png;base64,${g.imageData}`;
      const code = await readCaptcha(img, VEHICLE_LOOKUP.CAPTCHA_LEN);
      if (code.length !== VEHICLE_LOOKUP.CAPTCHA_LEN) continue; // short read → fresh captcha, no submit
      const v = await post('rpt/VahanDtls', { regnNo, stateCd: stateFor(regnNo), urlInsurance: '', token: code });
      if (v?.status === 'Success') return { status: LOOKUP_RESULT.OK, ...toDates(v) };
      if (/not\s*found|no\s*record/i.test(v?.aitpStatusDesc || v?.message || '')) return { status: LOOKUP_RESULT.NOT_FOUND };
      // ponytail: 'Failed' = portal can't fetch this regn (every CH plate, 2026-12-01); new captchas won't help, root's retry ladder will
      if (v?.status === 'Failed') return { status: LOOKUP_RESULT.BLOCKED };
    }
    return { status: LOOKUP_RESULT.CAPTCHA_FAILED };
  }

  return { lookup };
}

/**
 * Each lookup on its own proxy IP (fresh sticky sid, kept for its gencode + VahanDtls), so Vahan's per-IP
 * limit (~7 lookups / sliding 10 min) never applies. No proxyUrl → plain fetch from the server IP.
 * @param {{ proxyUrl?: string, readCaptcha: Function, fetchFor?: typeof proxyFetchFor }} deps
 */
function createProxiedCheckpost({ proxyUrl, readCaptcha, fetchFor = proxyFetchFor }) {
  async function lookup(regnNo) {
    for (let tryNo = 1; ; tryNo += 1) {
      try {
        return await createCheckpost({ readCaptcha, fetch: fetchFor(proxyUrl, { sid: crypto.randomUUID() }) }).lookup(regnNo);
      } catch (err) {
        // 'fetch failed' = proxy tunnel refused (dead exit IP), fails fast; timeouts are not retried (root's node timeout)
        if (err.message !== 'fetch failed' || tryNo >= VEHICLE_LOOKUP.PROXY_TRIES) throw err;
      }
    }
  }
  return { lookup };
}

module.exports = { createCheckpost, createProxiedCheckpost, toDates };
