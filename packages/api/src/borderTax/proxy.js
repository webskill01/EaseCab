'use strict';

const { BORDER_TAX } = require('@easecab/shared');

/** Proxy URL + filing sid → server/username/password for one sticky session (one IP per filing). */
function sticky(url, sidRaw) {
  const u = new URL(url);
  const sid = sidRaw.replace(/[^a-z0-9]/gi, '').slice(0, 12);
  const name = decodeURIComponent(u.username);
  return {
    server: `${u.protocol}//${u.host}`,
    username: name.includes('{sid}') ? name.replace('{sid}', sid) : `${name}-sid-${sid}`,
    password: decodeURIComponent(u.password),
  };
}

/**
 * Playwright proxy for a filing in a PROXY_STATES state, or undefined (direct). One sticky session per
 * filing, so eGRAS → PayU keeps one IP: a "{sid}" in the username is replaced (RedScrape
 * "-session-{sid}-lifetime-30"), else "-sid-<sid>" is appended (ProxyEmpire).
 * @param {?string} url - BORDER_TAX_PROXY_URL
 * @param {{ stateCd?: string, sid?: string }} [job]
 */
function proxyFor(url, job) {
  if (!url || !job?.sid || !BORDER_TAX.PROXY_STATES.includes(job.stateCd)) return undefined;
  return { ...sticky(url, job.sid), bypass: bothForms(BORDER_TAX.PROXY_BYPASS) };
}

/**
 * "*x" (Chromium: x + subdomains) plus "x": route.fetch() (staticCache.js) sends from Node with Playwright's own
 * matcher, which reads "*x" as ".*x" and never matches — PayU/cloudfront/gstatic files went via the proxy
 * (RedScrape dashboard, 2 Dec). Its matcher takes "x" as x + subdomains; Chromium takes it as x only.
 */
const bothForms = (list) => list.split(',').map((s) => s.trim()).flatMap((s) => (s.startsWith('*') ? [s, s.slice(1)] : [s])).join(', ');

/**
 * FALLBACK fetch for the HTTP filing's checkpostv4 calls: through the proxy on the filing's own sticky IP, any state.
 * The normal path is the plain server fetch (user, 2026-11-30); use this only when Vahan (rpt/VahanDtls) refuses
 * the server IP (~7 lookups / sliding 10 min) or the server fetch fails.
 * No proxy URL or no sid → plain fetch (server IP).
 * @param {?string} url - BORDER_TAX_PROXY_URL
 * @param {{ sid?: string }} [job]
 * @returns {typeof fetch}
 */
function proxyFetchFor(url, job, undici = require('undici')) {
  if (!url || !job?.sid) return globalThis.fetch;
  const p = sticky(url, job.sid);
  const token = `Basic ${Buffer.from(`${p.username}:${p.password}`).toString('base64')}`;
  const dispatcher = new undici.ProxyAgent({ uri: p.server, token });
  return (input, init = {}) => undici.fetch(input, { ...init, dispatcher }); // undici's own fetch: the dispatcher must match its version
}

module.exports = { proxyFor, proxyFetchFor };
