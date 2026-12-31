'use strict';

/**
 * checkpostv4's JSON APIs over plain HTTP: the same encrypted bodies its Angular app sends (main.js
 * apiEncDecSer), so a filing can skip the browser up to the quote (30 Nov).
 * ponytail: lookup/checkpostCipher.js does the report cipher alone; fold it in here when convenient.
 */
const crypto = require('node:crypto');

const HOST = 'https://services.parivahan.gov.in/';
// Keys ship in checkpostv4's main.js (vahanCons) — public, not secrets. Base → [request key, response key, scheme].
const CIPHERS = Object.freeze({
  'checkpostReport/reportServiceApi': ['ewosdlksdiwoerksdjdh', 'ofpsdlkjwieoweildlos', 'pass'],
  'checkpostTaxCalculation/TaxCalcServiceApi': ['tax-calculation-checkpost-req', 'tax-calculation-checkpost-res', 'pass'],
  'checkpostVahanWS/checkPostVahanWsApi': ['vahan-checkpost-req', 'vahan-checkpost-res', 'pass'],
  'checkpostPayment/paymentApi': ['payment-checkpost-req', 'payment-checkpost-res', 'sha'],
  'checkpostAdministration/adminServiceApi': ['admin-checkpost-req', 'admin-checkpost-res', 'sha'],
});
const API = Object.freeze({
  REPORT: 'checkpostReport/reportServiceApi',
  TAX: 'checkpostTaxCalculation/TaxCalcServiceApi',
  PAYMENT: 'checkpostPayment/paymentApi',
  ADMIN: 'checkpostAdministration/adminServiceApi',
});
const HEADERS = Object.freeze({
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'content-type': 'application/json',
  accept: 'application/json, text/plain, */*',
  origin: 'https://services.parivahan.gov.in',
  referer: 'https://services.parivahan.gov.in/checkpostv4/',
});
const CALL_MS = 30_000; // CalculationForPayment on HP can take well over 4s; Pay Online must not be cut short
const QUICK_MS = 12_000; // the rest: one hung 30s on HR b7b1cf84 (2 Dec) while the browser's took ~5s → fall back sooner
const SLOW = Object.freeze(['tax/fee/CalculationForPayment', 'submitTaxPaymentDetails1']);
// a state's whole rate list, uncompressed (HP 774 KB): 23-48s on 31 Dec, and every HP filing failed at the 12s cut
const SLABS = 'taxSlab/getStateWise';
const SLABS_MS = 90_000;
// a quick call that hung is asked once more (read-only, so safe) before the filing falls back to the browser —
// not VahanDtls: each one counts toward Vahan's per-IP lockout and spends its captcha
const NO_RETRY = Object.freeze([...SLOW, SLABS, 'rpt/VahanDtls']);

const cbc = (dir, key, iv, data) => {
  const c = dir === 'enc' ? crypto.createCipheriv('aes-256-cbc', key, iv) : crypto.createDecipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([c.update(data), c.final()]);
};

/** OpenSSL EVP_BytesToKey (MD5) → [key, iv]: CryptoJS.AES with a passphrase. */
function evp(pass, salt) {
  let d = Buffer.alloc(0);
  let prev = Buffer.alloc(0);
  while (d.length < 48) {
    prev = crypto.createHash('md5').update(Buffer.concat([prev, Buffer.from(pass), salt])).digest();
    d = Buffer.concat([d, prev]);
  }
  return [d.subarray(0, 32), d.subarray(32, 48)];
}

/** CryptoJS.AES.encrypt(text, pass).toString(): base64 of "Salted__"+salt+ct. */
function aesPass(text, pass) {
  const salt = crypto.randomBytes(8);
  const [key, iv] = evp(pass, salt);
  return Buffer.concat([Buffer.from('Salted__'), salt, cbc('enc', key, iv, text)]).toString('base64');
}

/** Request body as main.js encrypts it: "Salted__"+salt+ct (pass) or iv+ct with key SHA256(pass) (sha). */
function encryptBody(base, obj) {
  const [pass, , scheme] = CIPHERS[base];
  const json = JSON.stringify(obj);
  if (scheme === 'pass') return aesPass(json, pass);
  const iv = crypto.randomBytes(16);
  return Buffer.concat([iv, cbc('enc', crypto.createHash('sha256').update(pass).digest(), iv, json)]).toString('base64');
}

function decryptRaw(buf, pass, scheme, isResponse) {
  if (scheme === 'pass') return cbc('dec', ...evp(pass, buf.subarray(8, 16)), buf.subarray(16));
  if (!isResponse) return cbc('dec', crypto.createHash('sha256').update(pass).digest(), buf.subarray(0, 16), buf.subarray(16));
  const key = crypto.pbkdf2Sync(pass, buf.subarray(0, 16), 65536, 32, 'sha256');
  return cbc('dec', key, buf.subarray(16, 32), buf.subarray(32));
}

/** Encrypted body → parsed JSON, or null (unknown base / undecodable). Some answers are plain JSON. */
function decryptBody(base, text, isResponse) {
  const c = CIPHERS[base];
  if (!c || !text) return null;
  try {
    const s = decryptRaw(Buffer.from(String(text).trim(), 'base64'), isResponse ? c[1] : c[0], c[2], isResponse).toString('utf8');
    return s ? JSON.parse(s) : null;
  } catch {
    try { return JSON.parse(text); } catch { return null; }
  }
}

const plainBody = (b) => (typeof b === 'string' ? b : JSON.stringify(b));

/**
 * @param {{ fetch?: typeof fetch }} [deps]
 * @returns {{ call: (base: string, path: string, body?: any, opts?: { plain?: boolean }) => Promise<any> }}
 *   body undefined → GET; `plain` sends it unencrypted: getSelectedState a bare "HR", CalculationForPayment JSON.
 */
function createApi({ fetch = globalThis.fetch } = {}) {
  async function call(base, path, body, opts = {}) {
    try {
      return await once(base, path, body, opts);
    } catch (e) {
      if (!e.timedOut || NO_RETRY.includes(path)) throw e;
      return once(base, path, body, opts);
    }
  }
  async function once(base, path, body, { plain = false } = {}) {
    const ms = path === SLABS ? SLABS_MS : SLOW.includes(path) ? CALL_MS : QUICK_MS;
    const init = { headers: HEADERS, signal: AbortSignal.timeout(ms) };
    if (body !== undefined) Object.assign(init, { method: 'POST', body: plain ? plainBody(body) : encryptBody(base, body) });
    let r;
    let text;
    try {
      r = await fetch(`${HOST}${base}/${path}`, init);
      text = await r.text();
    } catch (e) {
      if (e.name === 'TimeoutError') throw Object.assign(new Error(`${path} no answer in ${ms / 1000}s`), { timedOut: true, slabsHung: path === SLABS }); // which call hung
      throw e;
    }
    if (!r.ok) throw Object.assign(new Error(`${path} HTTP ${r.status}`), { status: r.status });
    return decryptBody(base, text, true);
  }
  return { call };
}

module.exports = { API, CIPHERS, encryptBody, decryptBody, createApi, aesPass };
