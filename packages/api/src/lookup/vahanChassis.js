'use strict';

const { VEHICLE_LOOKUP } = require('@easecab/shared');

const BASE = 'https://vahan.parivahan.gov.in';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36';
const MONTHS = Object.freeze({ JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06', JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12' });

const unescape = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const vsOf = (t) => (t.match(/<update id="[^"]*ViewState[^"]*"><!\[CDATA\[([^\]]+)\]\]>/) || t.match(/javax\.faces\.ViewState[^>]*?value="([^"]+)"/) || [])[1];
/** '28-Dec-2026' → '2026-12-28'. */
const dmy = (s) => { const m = s && s.match(/(\d{2})-([A-Za-z]{3})-(\d{4})/); return m ? `${m[3]}-${MONTHS[m[2].toUpperCase()]}-${m[1]}` : null; };
const valOf = (h, id) => (h.match(new RegExp(`id="${id.replace(/:/g, '\\:')}"[^>]*value="([^"]*)"`)) || h.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`)) || [])[1];

/** Final Pay Your Tax reply → { match, taxUpto, fitUpto, regnDate }. A chassis mismatch shows no vehicle data. */
function parseTaxResult(xml) {
  const regnDate = dmy(valOf(xml, 'taxFrom:reg_dt'));
  return {
    match: Boolean(regnDate),
    regnDate,
    taxUpto: dmy((xml.match(/Tax Upto[\s\S]{0,200}?(\d{2}-[A-Za-z]{3}-\d{4})/) || [])[1]),
    fitUpto: dmy(valOf(xml, 'taxFrom:fit_upto')),
  };
}

/** Browser-like form fields of one form (checkboxes off, ViewState excluded). */
function fieldsOf(html, form) {
  const i = html.indexOf(`id="${form}"`);
  if (i < 0) return {};
  const f = html.slice(i, html.indexOf('</form>', i));
  const out = {};
  for (const [t] of f.matchAll(/<input\b[^>]*>/g)) {
    const n = (t.match(/name="([^"]+)"/) || [])[1];
    const ty = (t.match(/type="([^"]+)"/) || [])[1] || 'text';
    if (!n || /ViewState/.test(n) || /disabled=/.test(t) || /checkbox|radio|submit|button|image/.test(ty)) continue;
    out[n] = unescape((t.match(/value="([^"]*)"/) || [])[1] || '');
  }
  for (const m of f.matchAll(/<select\b[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    const sel = m[2].match(/<option[^>]*value="([^"]*)"[^>]*selected/);
    out[m[1]] = sel ? sel[1] : ((m[2].match(/<option[^>]*value="([^"]*)"/) || [])[1] || '');
  }
  return out;
}

/** One PrimeFaces-over-HTTP session (path-aware cookie jar: VAHAN path-less deletes would kill a name-only jar). */
function session(fetch) {
  const S = { jar: {}, vs: null, url: null };
  const ck = (p) => Object.entries(S.jar).filter(([k]) => p.startsWith(k.split('|')[1])).map(([k, v]) => `${k.split('|')[0]}=${v}`).join('; ');
  const eat = (r, p) => {
    for (const c of r.headers.getSetCookie()) {
      const [kv, ...at] = c.split(';');
      const i = kv.indexOf('=');
      const P = (at.find((a) => /^\s*path=/i.test(a)) || '').split('=')[1]?.trim() || p.split('?')[0].replace(/\/[^/]*$/, '') || '/';
      const key = `${kv.slice(0, i).trim()}|${P}`;
      if (/max-age=0/i.test(c)) delete S.jar[key]; else S.jar[key] = kv.slice(i + 1);
    }
  };
  const hdr = (p, extra) => ({ 'user-agent': UA, cookie: ck(p), referer: BASE + (S.url || '/'), ...extra });
  async function follow(r, p) {
    if (r.status >= 300 && r.status < 400) { const u = new URL(r.headers.get('location'), BASE + p); return get(u.pathname + u.search); }
    const t = await r.text(); S.url = p; S.vs = vsOf(t) || S.vs; return t;
  }
  async function get(p) {
    const r = await fetch(BASE + p, { headers: hdr(p, { accept: 'text/html,application/xhtml+xml' }), redirect: 'manual', signal: AbortSignal.timeout(20000) });
    eat(r, p); return follow(r, p);
  }
  async function post(p, body) {
    const r = await fetch(BASE + p, { method: 'POST', redirect: 'manual', headers: hdr(p, { 'content-type': 'application/x-www-form-urlencoded' }), body: new URLSearchParams(body), signal: AbortSignal.timeout(20000) });
    eat(r, p); return follow(r, p);
  }
  async function ajax(form, src, { exec = src, render = '@none', event, fields = {}, timeoutMs = 20000 } = {}) {
    const b = new URLSearchParams({ 'javax.faces.partial.ajax': 'true', 'javax.faces.source': src, 'javax.faces.partial.execute': exec, 'javax.faces.partial.render': render, [form]: form, ...fields, 'javax.faces.ViewState': S.vs });
    if (event) { b.set('javax.faces.behavior.event', event); b.set('javax.faces.partial.event', event); } else b.set(src, src);
    const r = await fetch(BASE + S.url, { method: 'POST', body: b, signal: AbortSignal.timeout(timeoutMs), headers: hdr(S.url, { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', 'faces-request': 'partial/ajax', 'x-requested-with': 'XMLHttpRequest', origin: BASE, accept: 'application/xml, text/xml, */*; q=0.01' }) });
    eat(r, S.url); const t = await r.text(); S.vs = vsOf(t) || S.vs; return t;
  }
  return { S, get, post, ajax };
}

/**
 * Open the home page. The first connection after ~25+ quiet minutes often drops at once ("fetch failed", 2026-12-28..30),
 * so open it once more. Only this page is repeated: no vehicle has been sent yet, so it adds no lookup.
 */
async function openHome(s, { logger, retryMs }) {
  const home = '/vahanservice/vahan/ui/statevalidation/homepage.xhtml';
  try {
    return await s.get(home);
  } catch (err) {
    if (err.message !== 'fetch failed') throw err; // timeouts are not repeated
    logger.warn({ cause: err.cause?.code || err.cause?.message }, 'vahan home dropped, opening once more');
    await new Promise((r) => { setTimeout(r, retryMs); });
    return s.get(home);
  }
}

/** Home page, terms box, info dialog, then the services page HTML. Ids are read off each page (j_idtNNN differ per node). */
async function openServices(s, regnNo, opts) {
  let h = await openHome(s, opts);
  const cb = (h.match(/id="(j_idt\d+)_input" name="\1_input" type="checkbox"/) || [])[1];
  if (!cb) throw new Error('vahan: no terms box');
  const base = () => ({ ...fieldsOf(h, 'homepageformid'), regnid: regnNo, [`${cb}_input`]: 'on', pmtchk_input: '-1', nocregnno: '' });
  await s.ajax('homepageformid', cb, { event: 'change', render: 'proccedHomeButtonId', fields: base() });
  let r = await s.ajax('homepageformid', 'proccedHomeButtonId', { exec: '@all', render: 'regnid facelesslist portaldownMsgPnl mainhomepagepnl leftmenupnlid leftmenupnlidservdown', fields: base() });
  const pid = (r.match(/class="am-footer"><button id="([^"]+)"/) || [])[1];
  if (!pid) throw new Error('vahan: no info-dialog proceed');
  const f = base(); delete f.abc;
  r = await s.ajax('homepageformid', pid, { exec: '@all', fields: f });
  const red = r.match(/<redirect url="([^"]+)"/);
  if (!red) throw new Error('vahan: no redirect');
  const u = new URL(unescape(red[1]), BASE);
  h = await s.get(u.pathname + u.search);
  return h;
}

/**
 * Chassis last-5 check via VAHAN Pay Your Tax (no captcha).
 * @param {{ fetch?: typeof fetch, logger?: object, retryMs?: number }} deps
 */
function createVahanChassis({ fetch = globalThis.fetch, logger = console, retryMs = 1000 } = {}) {
  /** @returns {Promise<{ match: boolean, taxUpto: string|null, fitUpto: string|null, regnDate: string|null }>} notFound = VAHAN has no such regn. Throws on portal flow break. */
  async function check(regnNo, chassis5) {
    const s = session(fetch);
    let h = await openServices(s, regnNo, { logger, retryMs });
    const act = unescape((h.match(/<form id="loginForm"[^>]*action="([^"]+)"/) || [])[1] || '');
    if (!act) throw new Error('vahan: no services form');
    h = await s.post(act, { ...fieldsOf(h, 'loginForm'), loginForm: 'loginForm', tax: 'tax', pur_cd: '58', 'javax.faces.ViewState': s.S.vs });
    // VAHAN shows no message for an unknown regn: it just bounces to its login page (pinned 2026-11-30, HR26DQ5551)
    if (!h.includes('tf_chasis_no')) return { match: false, notFound: true, regnDate: null, taxUpto: null, fitUpto: null };
    const ef = () => ({ ...fieldsOf(h, 'form_eapp'), 'form_eapp:tf_chasis_no': chassis5 });
    await s.ajax('form_eapp', 'form_eapp:validate_button', { exec: '@all', render: '@all', fields: ef(), timeoutMs: VEHICLE_LOOKUP.CHASSIS_VERIFY_TIMEOUT_MS });
    const r = await s.ajax('form_eapp', 'form_eapp:tf_show_button', { exec: '@all', render: '@all', fields: ef() });
    return parseTaxResult(r);
  }
  return { check };
}

module.exports = { createVahanChassis, parseTaxResult };
