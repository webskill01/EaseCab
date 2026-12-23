'use strict';

/* global document, location -- page.evaluate callbacks run in the browser */
const tls = require('node:tls');
const { readCaptcha, keepMiss } = require('../ocr');
const { BORDER_TAX_FAILURE } = require('@easecab/shared');
const { captchaImage, portalError } = require('./portal');

/**
 * State treasury challan pages between Vahan and the bank. HP himkosh asks again for payment type,
 * bank, a captcha and a declaration before PayU — drivers found that confusing (user, 2026-11-07), so
 * the worker fills it and hands over PayU. If anything here fails, the caller hands over the
 * treasury page itself (the pre-2026-11-07 behaviour), so a changed page costs a step, never a filing.
 *
 * Controls are found by meaning (label / option / button text), not ids: ids are what changed on
 * eGRAS (2026-11-06). Each control is tagged with data-ec so Playwright can address it.
 */
// HR eGRAS: one Continue (+ JS confirm, accepted by the caller's dialog handler). HP himkosh: payment
// type, bank, captcha, declaration. UP goes Vahan → SBIePay with no treasury page (sbiQr.js).
const TREASURY = Object.freeze({
  // qr: bank host the worker stays on (in-app UPI QR); back: host PayU posts its result to (status field).
  // ping: host TCP-checked before filing + watched for down/up alerts. HR has none: eGRAS refuses TCP from the VPS.
  // probe: GET through the filing's proxy just before eTransPgi Submit (no lock yet) — a bad IP is swapped, not locked
  HR: Object.freeze({ host: 'egrashry.nic.in', probe: 'https://egrashry.nic.in/', qr: /(^|\.)payu\.in$/, back: /egrashry\.nic\.in/i }),
  HP: Object.freeze({ host: 'himkosh.hp.nic.in', ping: 'himkosh.hp.nic.in', mode: /e-?\s?banking/i, bank: /payu/i, qr: /(^|\.)payu\.in$/, back: /securepayments\.payu\.in\/himkosh\/response/i }), // status rides PayU's own post; himkosh only gets encdata (2026-11-20 log)
  // UP: Vahan → SBIePay Lite directly; sbi = its own QR + result flow (sbiQr.js, 2026-11-12)
  UP: Object.freeze({ qr: /(^|\.)sbi\.bank\.in$/, sbi: true, ping: 'merchant.sbi.bank.in' }),
  // PB: Vahan → IFMS ProcessChallan (bank pick + Continue, no captcha) → SBIePay Lite on onlinesbi.sbi (live 2026-11-15)
  PB: Object.freeze({ host: 'ifms.punjab.gov.in', ping: 'ifms.punjab.gov.in', bank: /^\s*SBI BANK/i, qr: /(^|\.)onlinesbi\.sbi$/, sbi: true }),
});
const TRIES = 3; // fill + submit rounds (a wrong code brings a new captcha); then the filing fails no_qr
const VERDICT_MS = 20_000; // treasury submit → bank page (GRN_MS once a GRN is given)
// HR eGRAS never loaded within 30s on 2 live filings (2026-11-12): the bot's tab stayed on Vahan.
// 90s: an in-flight post is waited out, not re-posted — 238a9491's 1st post hung 52s, the 2nd bounced back to Vahan (2026-11-23)
const FIND_MS = 90_000;
// eGRAS alert after Go: the challan exists, PayU comes next. 42 chars sit between GRN and the number, so bank.js's
// {0,40} never matches it (ref.grn stays null; receipts are found by Tax From + fee, which works).
const GRN = /GRN\D{0,80}\d{6,}/i;
// GRN given → PayU: ~7s, slowest 39s of 298 (Nov–Dec). 2 filings gave up at 50–56s still on the GRN page (7e466c36,
// 12701a5d 18 Dec). No 2nd Go meanwhile: it would ask for a 2nd challan.
const GRN_MS = 90_000;
const UP_MS = 10_000; // treasury TLS check before filing
// ~3-5% of proxy sessions can't reach eGRAS; the same session fails again, a new one works (VPS test 2026-11-23, both providers).
// ProxyEmpire mobile (2 Dec): ~half its sessions time Chromium out at ~8s while Node's request on the same IP works,
// so the probe is a real page load; a good session can take ~12s
const PROBE_MS = 15_000;
const PROBE_TRIES = 8; // own session + 7 fresh: only ~3 in 10 ProxyEmpire mobile sessions passed (2 Dec) → ~6% all-bad
const LOAD_MS = 90_000; // committed eGRAS tab → domcontentloaded, same reasoning
const VEHICLE = /\b[A-Z]{2}\s?\d{1,2}\s?[A-Z]{0,3}\s?\d{3,4}\b/g; // masked out of logged page text
const GO_CLICK_MS = 8000; // then a DOM click (clickGo)
// himkosh answers a wrong code with this alert on a fresh page (new captcha): retry at once, not after VERDICT_MS (~23s each, 4/16 HP filings 3-5 Dec)
const WRONG_CODE = /wrong verification code|invalid (captcha|verification|security) code/i;
const RELOAD_MS = 10_000;
// eGRAS dropping the challan after Go: its home / error page instead of PayU (867fb762 7 Dec → /default after a 62s
// load; f7a8f1ec 26 Nov → /CustomErrPage). Their side; the challan is dead, so treasury_down at once, not 20s + a retry.
const BOUNCED = /^\/(default|customerrpage)(\.aspx)?$/i;

/** Tags the controls this page needs; returns which were found (names only — never values: PII). */
async function tagControls(page, { mode, bank }) {
  return page.evaluate(([modeSrc, bankSrc]) => {
    const vis = (e) => e.offsetParent !== null;
    const text = (e) => `${e.labels?.[0]?.innerText || ''} ${e.nextSibling?.textContent || ''} ${e.parentElement?.innerText || ''}`;
    const tag = (e, name) => { if (e) e.setAttribute('data-ec', name); return Boolean(e); };
    const inputs = [...document.querySelectorAll('input')].filter(vis);
    const radio = modeSrc && inputs.find((e) => e.type === 'radio' && new RegExp(modeSrc, 'i').test(text(e)));
    const select = bankSrc && [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => new RegExp(bankSrc, 'i').test(o.text)));
    const cap = inputs.find((e) => e.type === 'text' && /code|captcha/i.test(`${e.placeholder} ${e.name} ${e.id}`));
    const boxes = inputs.filter((e) => e.type === 'checkbox');
    boxes.forEach((e, i) => e.setAttribute('data-ec', `box${i}`));
    const go = [...document.querySelectorAll('button, input[type=submit], input[type=button]')].filter(vis)
      .find((e) => /proceed|pay|submit|continue|confirm/i.test(e.value || e.innerText) && !/cancel|reset/i.test(e.value || e.innerText));
    return { radio: tag(radio, 'mode'), bank: tag(select, 'bank'), cap: tag(cap, 'cap'), boxes: boxes.length, go: tag(go, 'go') };
  }, [mode?.source ?? null, bank?.source ?? null]);
}

/** Where + form shape for the log when the pass-through fails: path, title, headings, control types/ids — no values. */
async function describe(page) {
  await page.waitForLoadState('domcontentloaded', { timeout: 10_000 }).catch(() => {});
  // bounced back to Vahan (238a9491): its message says why — page chrome, vehicle no. masked
  const said = /vahan/i.test(page.url()) ? ` said "${(await page.innerText('body').catch(() => '')).replace(VEHICLE, 'V').replace(/\s+/g, ' ').trim().slice(0, 200)}"` : '';
  const at = await page.evaluate(() => `${location.hostname}${location.pathname} "${document.title.slice(0, 40)}" ${[...document.querySelectorAll('h1,h2,h3,h4,.alert')].filter((e) => e.offsetParent).map((e) => e.innerText.trim().slice(0, 60)).filter(Boolean).slice(0, 5).join(' / ')}`).catch(() => '?');
  return `${at}${said} :: ${await controls(page)}`;
}

async function controls(page) {
  return page.$$eval('input, select, button', (els) => els.filter((e) => e.offsetParent && e.type !== 'hidden')
    .map((e) => `${e.tagName.toLowerCase()}${e.type ? `[${e.type}]` : ''}${e.id ? `#${e.id}` : ''}${e.tagName === 'SELECT' ? `{${[...e.options].map((o) => o.text.trim().slice(0, 15)).join('/')}}` : ''}`)
    .slice(0, 25).join(' ')).catch(() => '');
}

/** OCR of the treasury captcha ('' on a miss — the image is kept for tuning). @returns {{ image: string, read: string }} */
async function answerCaptcha(page, io) {
  const image = await captchaImage(page, '[data-ec=cap]');
  const read = await readCaptcha(image);
  io.log?.(`captcha treasury: OCR ${read ? 'answered' : 'missed'} "${read}"`);
  if (!read) keepMiss(image, read);
  return { image, read };
}

/**
 * Clicks the submit control. eGRAS Go sat 30s "not clickable" on 2 of ~20 HR filings (2026-11-15, no JS
 * confirm ever fired) — something covered it. Then a DOM click, which no overlay blocks; the log keeps
 * Playwright's reason (e.g. "<div …> intercepts pointer events") to map the overlay.
 */
async function clickGo(page, io) {
  // covered (eGRAS <div tabindex> overlay, 10/32 HR filings 3-5 Dec): Playwright would retry for GO_CLICK_MS first
  const cover = await page.$eval('[data-ec=go]', (b) => {
    b.scrollIntoView({ block: 'center' });
    const r = b.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return top && top !== b && !b.contains(top) ? `${top.tagName.toLowerCase()}${top.id ? `#${top.id}` : ''}` : '';
  }).catch(() => '');
  if (cover) {
    io.log?.(`treasury go: covered by <${cover}> — DOM click`);
    return page.$eval('[data-ec=go]', (b) => b.click());
  }
  return page.click('[data-ec=go]', { timeout: GO_CLICK_MS }).catch(async (e) => {
    const why = e.message.split('\n').find((l) => /intercepts|not visible|not enabled|not stable/i.test(l)) || e.message.split('\n')[0];
    // clicked already, timed out after (waiting on its navigation): a 2nd click would post a 2nd challan
    if (/click action done/i.test(e.message)) return io.log?.('treasury go: clicked, slow navigation');
    io.log?.(`treasury go: ${why.trim().slice(0, 160)} — DOM click`);
    return page.$eval('[data-ec=go]', (b) => b.click());
  });
}

/** One fill + submit. @returns {Promise<?object>} the bank hand-off, or null */
async function attempt(page, cfg, captured, io) {
  const found = await tagControls(page, cfg);
  if (!found.go || (cfg.bank && !found.bank)) throw new Error(`controls missing ${JSON.stringify(found)}`);
  if (found.radio) await page.check('[data-ec=mode]');
  if (cfg.bank) {
    const value = await page.$eval('[data-ec=bank]', (s, src) => [...s.options].find((o) => new RegExp(src, 'i').test(o.text)).value, cfg.bank.source);
    await page.selectOption('[data-ec=bank]', value);
    await page.waitForLoadState('domcontentloaded'); // ASP.NET pages may post back on change
    await tagControls(page, cfg); // re-tag after a postback
  }
  // ponytail: ticks every visible checkbox — these pages only have the declaration
  // 2s cap: an untickable box sat out Playwright's 30s default on every HP filing (2026-11-12 timeline)
  for (let i = 0; i < found.boxes; i += 1) await page.check(`[data-ec=box${i}]`, { timeout: 2000 }).catch(() => {});
  let { image, read } = found.cap ? await answerCaptcha(page, io) : { image: '', read: '' };
  const typed = found.cap && !read;
  // OCR miss → the driver types it in the app (as on Vahan). Giving up here used to hand the driver
  // the treasury page to pay outside the app → pending portal attempt / amount mismatch (2026-11-13).
  if (typed) read = await io.captcha({ step: 'treasury', image });
  // himkosh codes are 6 capitals and case-sensitive; OCR gives J/W/S/Z in small letters (0 of 16 such reads accepted Nov–Dec,
  // 122 of 123 all-capital ones were; 0ab93308 23 Dec lost all 3 tries). HP is the only treasury with a captcha.
  if (read) await page.fill('[data-ec=cap]', read.toUpperCase());
  let onDialog;
  let onNav;
  let onFail;
  let issued = false;
  const wrong = new Promise((r) => { onDialog = (d) => { issued ||= GRN.test(d.message()); if (WRONG_CODE.test(d.message())) r('wrong'); }; });
  const lost = new Promise((r) => { onFail = (q) => issued && q.isNavigationRequest() && q.frame() === page.mainFrame() && new URL(q.url()).hostname === cfg.host && !/ERR_ABORTED/.test(q.failure()?.errorText || '') && r('lost'); });
  const bounced = new Promise((r) => { onNav = (f) => f === page.mainFrame() && BOUNCED.test(new URL(f.url()).pathname) && r('bounced'); });
  page.on('dialog', onDialog);
  page.on('framenavigated', onNav);
  page.on('requestfailed', onFail);
  const verdict = (ms) => Promise.race([captured, wrong, bounced, lost, page.waitForTimeout(ms).then(() => null)]);
  try {
    await clickGo(page, io);
    let out = await verdict(VERDICT_MS);
    if (!out && issued) {
      io.log?.('treasury: GRN given, bank page slow — waiting on');
      out = await verdict((cfg.grnMs || GRN_MS) - VERDICT_MS);
      if (!out) throw portalError(BORDER_TAX_FAILURE.TREASURY_DOWN, `${cfg.host} gave a GRN but no bank page in ${(cfg.grnMs || GRN_MS) / 1000}s — ${await describe(page)}`);
    }
    if (out === 'lost') throw portalError(BORDER_TAX_FAILURE.TREASURY_DOWN, `${cfg.host} connection lost after the GRN`);
    if (out === 'bounced') throw portalError(BORDER_TAX_FAILURE.TREASURY_DOWN, `${cfg.host} dropped the challan → ${new URL(page.url()).pathname}`);
    if (out !== 'wrong') {
      if (out && typed) keepMiss(image, `label${read}`); // the portal took the driver's answer: a labelled sample
      return out;
    }
    if (!typed) keepMiss(image, `rejected${read}`);
    io.log?.('treasury: wrong code — new captcha');
    await page.waitForLoadState('load', { timeout: RELOAD_MS }).catch(() => {});
    return null;
  } finally {
    page.off('dialog', onDialog);
    page.off('framenavigated', onNav);
    page.off('requestfailed', onFail);
  }
}

/** The context page that reached the treasury host (same tab or a popup). */
async function treasuryPage(context, host, findMs = FIND_MS, loadMs = LOAD_MS, gone = () => false) {
  // slow = waited out (findMs to commit, loadMs to domcontentloaded); a failed navigation ends the wait at once
  let failed = null;
  const failedP = new Promise((r) => { failed = r; });
  const onFail = (r) => { if (r.isNavigationRequest() && new URL(r.url()).hostname === host) failed(null); };
  context.on('requestfailed', onFail);
  try {
    let dead = false;
    failedP.then(() => { dead = true; });
    for (let waited = 0; waited < findMs && !dead && !gone(); waited += 500) {
      const p = context.pages().find((x) => { try { return new URL(x.url()).hostname === host; } catch { return false; } });
      // hung tab = not loaded → re-post on a fresh IP / treasury_down (clears the lock); a throw here was portal_error, lock left (HR d354b3da 2026-11-21)
      if (p) return Promise.race([p.waitForLoadState('domcontentloaded', { timeout: loadMs }).then(() => p, () => null), failedP]);
      await new Promise((r) => setTimeout(r, 500));
    }
    return null;
  } finally {
    context.off('requestfailed', onFail);
  }
}

/**
 * Counts what the context downloads (all of it goes over the proxy) until stop(): "image 14 (220KB), script 6 (310KB)".
 * Measuring first: which resource types the treasury needs is unknown — block the rest only once the logs show them.
 */
function tally(context) {
  const reqs = [];
  const on = (r) => reqs.push(r);
  context.on('requestfinished', on);
  return async () => {
    context.off('requestfinished', on);
    const by = {};
    await Promise.all(reqs.map(async (r) => {
      const size = await r.sizes().then((x) => x.responseBodySize + x.responseHeadersSize, () => 0);
      const t = (by[r.resourceType()] ||= { n: 0, kb: 0 });
      t.n += 1; t.kb += size / 1024;
    }));
    return Object.entries(by).sort((a, b) => b[1].kb - a[1].kb).map(([k, t]) => `${k} ${t.n} (${Math.round(t.kb)}KB)`).join(', ') || 'nothing';
  };
}

/** Submits the captured treasury request ({ method, action, fields }) again as a form in the first tab. */
async function repost(context, req, io) {
  // ponytail: a fresh context posts from about:blank (no Vahan referer) — eGRAS took it in tests; watch the first live one
  const page = context.pages()[0] || (await context.newPage());
  await page?.evaluate(({ method, action, fields }) => {
    const form = Object.assign(document.createElement('form'), { method, action });
    for (const [name, value] of fields) form.appendChild(Object.assign(document.createElement('input'), { type: 'hidden', name, value }));
    document.body.appendChild(form);
    form.submit();
  }, req).catch((e) => io.log?.(`treasury re-post failed: ${e.message.split('\n')[0]}`));
}

/**
 * Fills the treasury page and waits for the bank. Throws only a driver outcome (captcha timeout / stopped).
 * @param {import('playwright').BrowserContext} context
 * @param {{ host: string, mode: RegExp, bank: RegExp }} cfg
 * @param {Promise<?object>} captured resolves with the bank hand-off once a page leaves the treasury
 * @param {?() => Promise<import('playwright').BrowserContext>} [respawn] wired context on a new proxy session
 * @param {() => boolean} [gone] true once the first treasury navigation failed (seen by bank.js before this listens)
 * @returns {Promise<?object>} bank page, or null → the filing fails no_qr (never handed to the driver)
 * @throws TREASURY_DOWN when the treasury page never loads, even after the re-post
 */
async function passTreasury(context, cfg, captured, io, again = null, respawn = null, gone = undefined) {
  const t0 = Date.now();
  const stop = tally(context);
  try {
    return await passThrough(context, cfg, captured, io, again, respawn, gone, t0);
  } finally {
    stop().then((s) => io.log?.(`treasury traffic (${Date.now() - t0}ms on ${cfg.host}): ${s}`), () => {});
  }
}

async function passThrough(context, cfg, captured, io, again, respawn, gone, t0) {
  let page = await treasuryPage(context, cfg.host, cfg.findMs, cfg.loadMs, gone); // gone: first post already failed
  if (!page && again) { // first load died/hung: post the same challan request again, on a new proxy IP when there is one
    const fresh = respawn && (await respawn().catch((e) => void io.log?.(`treasury: fresh proxy session failed: ${e.message.split('\n')[0]}`)));
    if (fresh) io.log?.('treasury pass-through: switching to a fresh proxy session');
    context = fresh || context;
    io.log?.('treasury pass-through: page never loaded — posting the challan request again');
    await repost(context, again, io);
    page = await treasuryPage(context, cfg.host, cfg.findMs, cfg.loadMs);
  }
  if (!page) {
    io.log?.(`treasury pass-through: no ${cfg.host} tab — tabs: ${context.pages().map((p) => { try { const u = new URL(p.url()); return `${u.hostname}${u.pathname}`; } catch { return p.url().slice(0, 30); } }).join(' | ')}`);
    if (again) throw portalError(BORDER_TAX_FAILURE.TREASURY_DOWN, `${cfg.host} never loaded (re-posted)`);
    return null;
  }
  io.log?.(`treasury page loaded in ${Date.now() - t0}ms`);
  // off the treasury = the bank is on its way: wait for it, don't give up (d79aac04 7 Dec: eGRAS → PayU took 21s,
  // round 2 found PayU's page, "controls missing" → no_qr with PayU open)
  // anyHost: the form is gone (no controls) — eGRAS can sit on its own GRN page 25s before PayU (HR 5f7eb000, 8 Dec)
  const late = (anyHost = false) => {
    const off = anyHost || (() => { try { return new URL(page.url()).hostname !== cfg.host; } catch { return false; } })();
    return off ? Promise.race([captured, new Promise((r) => { setTimeout(() => r(null), VERDICT_MS); })]) : null;
  };
  for (let i = 0; i < TRIES; i += 1) {
    try {
      const bank = (await attempt(page, cfg, captured, io)) || (await late());
      if (bank) return bank;
    } catch (e) {
      if (e.failureCode) throw Object.assign(e, { atBank: true }); // captcha timeout / stopped: past eTransPgi → clear the lock
      const bank = await late(true);
      if (bank) {
        io.log?.(`treasury pass-through: bank page came late (${e.message.split('\n')[0].slice(0, 60)})`);
        return bank;
      }
      io.log?.(`treasury pass-through: ${e.message.split('\n')[0]} — form: ${await describe(page)}`);
      return null;
    }
  }
  io.log?.(`treasury pass-through: no bank page after ${TRIES} tries — form: ${await describe(page)}`);
  return null;
}

/** One Chromium load of the probe URL in its own tab (ecProbe: bank.js leaves it alone). @returns {Promise<?string>} why it failed */
async function probeLoad(context, url, halt) {
  const page = await context.newPage();
  page.ecProbe = true;
  if (halt) halt.page = page; // stopProbe: the filing ended before the bank -> this tab is closed mid-load
  try {
    const r = await page.goto(url, { waitUntil: 'commit', timeout: PROBE_MS });
    // 407 = proxy refused us (RedScrape ran out, HR 4acbd1b9 1 Dec): passed as ok → filing locked at the bank
    return r && r.status() < 500 && r.status() !== 407 ? null : `HTTP ${r?.status()}`;
  } catch (e) {
    return e.message.split('\n')[0].slice(0, 100);
  } finally {
    await page.close().catch(() => {});
  }
}

/**
 * Loads cfg.probe in the context's browser (its proxy); on a failure moves to a fresh session (respawn), up to
 * PROBE_TRIES sessions. Runs before eTransPgi Submit, so giving up leaves no lock (bank_down).
 * @param {{ stopped?: boolean, page?: object }} [halt] set by stopProbe: no more loads (161c90ff, 3 Dec: kept probing after already_paid)
 * @returns {Promise<import('playwright').BrowserContext>} the context whose session reached the treasury
 */
async function pickSession(context, cfg, respawn, io, halt) {
  for (let i = 1; ; i += 1) {
    const t0 = Date.now();
    const why = await probeLoad(context, cfg.probe, halt);
    if (halt?.stopped) {
      io.log?.(`treasury probe ${i}: stopped, the filing ended first`);
      throw portalError(BORDER_TAX_FAILURE.BANK_DOWN, 'treasury probe stopped');
    }
    io.log?.(`treasury probe ${i}: ${why || 'ok'} in ${Date.now() - t0}ms`);
    if (!why) return context;
    if (i >= PROBE_TRIES || !respawn) throw portalError(BORDER_TAX_FAILURE.BANK_DOWN, `${cfg.host} unreachable on ${i} proxy sessions`);
    context = await respawn();
  }
}

/**
 * TLS check that the treasury host answers. HP himkosh was unreachable for hours on 2026-11-14 and a
 * filing that reaches Vahan's Pay Online then locks the vehicle with a bank-side PENDING row.
 * Not TCP alone: on 2026-12-20 himkosh failed 10 of 10 browser loads at 30 s and no check stopped them, so six
 * drivers were locked. rejectUnauthorized off and a TLS-level refusal counts as up: this only asks "does the server
 * talk" (NIC cert chains can trip Node while Chromium is fine); nothing is sent over the socket.
 * @param {string} host @param {number} [port] @param {number} [ms]
 * @returns {Promise<boolean>}
 */
function treasuryUp(host, port = 443, ms = UP_MS) {
  return new Promise((resolve) => {
    const sock = tls.connect({ host, port, servername: host, rejectUnauthorized: false });
    const done = (up) => { sock.destroy(); resolve(up); };
    sock.setTimeout(ms, () => done(false));
    sock.once('secureConnect', () => done(true));
    sock.once('error', (err) => done(/^ERR_SSL/.test(err.code)));
  });
}

/** Ends a running pickSession (its open probe tab closed): the filing stopped before the bank needed it. */
function stopProbe(halt) {
  halt.stopped = true;
  halt.page?.close().catch(() => {});
}

module.exports = { TREASURY, passTreasury, pickSession, stopProbe, repost, treasuryUp };
