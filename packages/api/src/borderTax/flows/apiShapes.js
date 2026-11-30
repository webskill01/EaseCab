'use strict';

/**
 * Logs the shape of every checkpostv4 API call a filing makes: path + decrypted request/response with every
 * value masked (digits → 9, letters → a; short codes and small numbers kept). It maps the payloads an HTTP
 * filing would have to send (step 1 of "HTTP up to eTransPgi", 30 Nov). Never values: bodies carry the
 * vehicle no., owner, mobile, chassis.
 * ponytail: remove once the HTTP filing lands; merge the ciphers with lookup/checkpostCipher.js then.
 */
const crypto = require('node:crypto');

const API_RE = /^https:\/\/services\.parivahan\.gov\.in\/(checkpost\w+\/\w+Api)\/(.+)$/;
// Keys ship in checkpostv4's main.js (vahanCons) — public, not secrets. Base → [request key, response key, scheme].
const CIPHERS = Object.freeze({
  'checkpostReport/reportServiceApi': ['ewosdlksdiwoerksdjdh', 'ofpsdlkjwieoweildlos', 'pass'],
  'checkpostTaxCalculation/TaxCalcServiceApi': ['tax-calculation-checkpost-req', 'tax-calculation-checkpost-res', 'pass'],
  'checkpostVahanWS/checkPostVahanWsApi': ['vahan-checkpost-req', 'vahan-checkpost-res', 'pass'],
  'checkpostPayment/paymentApi': ['payment-checkpost-req', 'payment-checkpost-res', 'sha'],
  'checkpostAdministration/adminServiceApi': ['admin-checkpost-req', 'admin-checkpost-res', 'sha'],
});
const MAX_LOG = 4000; // submitTaxPaymentDetails1 has ~70 fields: 1500 cut its answer off (30 Nov)
const LONG = 200; // captcha images, encrypted blobs: length only

const aes = (key, iv, data) => {
  const d = crypto.createDecipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
};

/** CryptoJS AES with a passphrase: "Salted__" + salt(8) + ciphertext, key/iv = EVP_BytesToKey(MD5). */
function passDecrypt(buf, pass) {
  let d = Buffer.alloc(0);
  let prev = Buffer.alloc(0);
  while (d.length < 48) {
    prev = crypto.createHash('md5').update(Buffer.concat([prev, Buffer.from(pass), buf.subarray(8, 16)])).digest();
    d = Buffer.concat([d, prev]);
  }
  return aes(d.subarray(0, 32), d.subarray(32, 48), buf.subarray(16));
}

/** paymentEncrypt: iv(16) + ciphertext, key SHA256(pass). paymentDecrypt: salt(16) + iv(16) + ciphertext, key PBKDF2. */
function shaDecrypt(buf, pass, isResponse) {
  if (!isResponse) return aes(crypto.createHash('sha256').update(pass).digest(), buf.subarray(0, 16), buf.subarray(16));
  const key = crypto.pbkdf2Sync(pass, buf.subarray(0, 16), 65536, 32, 'sha256');
  return aes(key, buf.subarray(16, 32), buf.subarray(32));
}

/** Encrypted body → parsed JSON, or null (plain / unknown / undecodable). */
function decryptBody(base, text, isResponse) {
  const c = CIPHERS[base];
  if (!c || !text) return null;
  try {
    const buf = Buffer.from(String(text).trim(), 'base64');
    const pass = isResponse ? c[1] : c[0];
    const s = c[2] === 'pass' ? passDecrypt(buf, pass) : shaDecrypt(buf, pass, isResponse);
    return s ? JSON.parse(s) : null;
  } catch {
    try { return JSON.parse(text); } catch { return null; } // some answers are plain JSON
  }
}

/** Value → its shape. Strings > LONG → <str N>; > 4 chars masked; numbers ≥ 100000 → digit count; arrays → [count, first item]. */
function shape(v, depth = 0) {
  if (Array.isArray(v)) return v.length ? [`${v.length}x`, shape(v[0], depth + 1)] : [];
  if (v && typeof v === 'object') {
    if (depth > 4) return '{..}';
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x, depth + 1)]));
  }
  if (typeof v === 'string' && v.length > LONG) return `<str ${v.length}>`;
  if (typeof v === 'string') return v.length <= 4 ? v : v.replace(/[A-Za-z]/g, 'a').replace(/\d/g, '9');
  if (typeof v === 'number') return Math.abs(v) < 100000 ? v : `N${String(Math.trunc(Math.abs(v))).length}`;
  return v;
}

/** Logs `api <base>/<path> <status> req=<shape>` then `… res=<shape>` (own lines: each gets MAX_LOG) per checkpost API call. */
function watchApi(page, io) {
  page.on('requestfinished', async (req) => {
    try {
      const m = req.url().split('?')[0].match(API_RE);
      if (!m) return;
      const res = await req.response();
      const reqBody = decryptBody(m[1], req.postData(), false);
      const resBody = res ? decryptBody(m[1], await res.text().catch(() => ''), true) : null;
      const at = `api ${m[1]}/${m[2]} ${res?.status()}`;
      io.log(`${at} req=${JSON.stringify(shape(reqBody))}`.slice(0, MAX_LOG));
      io.log(`${at} res=${JSON.stringify(shape(resBody))}`.slice(0, MAX_LOG));
    } catch (e) {
      io.log(`api shape failed: ${e.message.slice(0, 80)}`); // diagnostics only — never stops a filing
    }
  });
}

module.exports = { watchApi, decryptBody, shape };
