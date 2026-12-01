'use strict';

const { VEHICLE_LOOKUP } = require('@easecab/shared');

const BASE = 'https://puc.parivahan.gov.in';
const PAGE = '/puc/views/PucCertificate.xhtml';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36';
const FORM = 'formPucCertificateExt';

const hidden = (h, name) => (h.match(new RegExp(`name="${name}"[^>]*value="([^"]*)"`)) || h.match(new RegExp(`value="([^"]*)"[^>]*name="${name}"`)) || [])[1] || '';
const text = (h) => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/** Print page text → 'YYYY-MM-DD' from "Validity upto : 31/01/2027", or null. */
function parseValidity(html) {
  const m = text(html).match(/Validity\s*upto\s*:?\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/**
 * PUC portal over HTTP: page → captcha.jpg → OCR → POST → Print page carries the validity.
 * @param {{ fetch?: typeof fetch, readCaptcha: (dataUrl: string) => Promise<string> }} deps
 */
function createPuc({ fetch = globalThis.fetch, readCaptcha }) {
  /** @returns {Promise<string|null>} PUC valid-upto date, null when the portal shows none. Throws on network fault. */
  async function validity(regnNo, chassis5) {
    const jar = {};
    const req = async (path, opt = {}) => {
      const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
      const r = await fetch(BASE + path, { ...opt, redirect: 'manual', signal: AbortSignal.timeout(20000), headers: { 'user-agent': UA, cookie, referer: BASE + PAGE, ...opt.headers } });
      for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
      return r;
    };
    const post = (body) => req(PAGE, { method: 'POST', body: new URLSearchParams(body), headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE } });

    let h = await (await req(PAGE)).text();
    for (let tryNo = 1; tryNo <= VEHICLE_LOOKUP.CAPTCHA_TRIES; tryNo += 1) {
      const img = Buffer.from(await (await req(`/puc/captcha.jpg?pfdrid_c=true&t=${Date.now()}`)).arrayBuffer());
      const code = await readCaptcha(`data:image/jpeg;base64,${img.toString('base64')}`);
      if (!code) continue;
      h = await (await post({ [FORM]: FORM, pass: hidden(h, 'pass'), txtNumber: hidden(h, 'txtNumber'), regnNumber: regnNo, chessiNo: chassis5, txtCaptchaId: code, showDetails: '', 'javax.faces.ViewState': hidden(h, 'javax.faces.ViewState') })).text();
      if (!/Pollution under control/i.test(text(h))) continue; // wrong captcha (or no PUC): the form comes back
      // result page has test values only; the Print submit redirects to the certificate with the validity
      const printId = (h.match(/<button id="([^"]+)"[^>]*><span[^>]*>Print</) || [])[1];
      let r = await post({ [FORM]: FORM, [printId]: printId, 'javax.faces.ViewState': hidden(h, 'javax.faces.ViewState') });
      for (let hop = 0; hop < 5 && r.status >= 300 && r.status < 400; hop += 1) {
        const u = new URL(r.headers.get('location'), BASE + PAGE);
        r = await req(u.pathname + u.search);
      }
      return parseValidity(await r.text());
    }
    return null;
  }
  return { validity };
}

module.exports = { createPuc, parseValidity };
