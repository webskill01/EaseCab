'use strict';

/* global document, location, getComputedStyle -- page.evaluate callbacks run in the browser */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');
const jsQR = require('jsqr');
const { PNG } = require('pngjs');
const { BORDER_TAX, BORDER_TAX_FAILURE: F } = require('@easecab/shared');
const { portalError } = require('./portal');

/**
 * HR in-app UPI QR (2026-11-11). The worker's own browser stays on PayU, so the payment, the eGRAS
 * response and the checkpost receipt all happen in the session that filed — a driver paying in his own
 * browser got "Payment id or transaction amount is mismatch" and no receipt (live, 2026-11-11).
 * HP gets one of two PayU checkouts (2026-11-16): a QR only counts once it decodes to a upi:// link;
 * the newer one needs a "Generate QR" click first.
 */
const QR_WAIT_MS = 25_000;
const STATUS_POLL_MS = 3000; // receipt-tab check while waiting for PayU's result
const IDLE_MS = 5000; // no QR tab by then → switch the checkout to its QR view by URL hash
const QR_POLL_MS = 400;
const GENERATE_GAP_MS = 2000;
const UPI_PICK_MS = 8000; // still no QR: the checkout may be on its method list -> tap UPI
const BLANK_MS = 8000; // nothing on the checkout this long → reload (normal QR shows in ~5s)
const RELOADS = 2; // the last one gets the full QR_WAIT_MS
const QR_CANDIDATES = 4; // square images tried per poll (logos, icons, the QR)
const MISS_DIR = path.join(os.tmpdir(), 'easecab-payu-misses');
const UPI_RE = /upi:\/\/pay\?[^"'\s\\<>]+/;
const RECEIPT_RE = /Receipt\s*No\.?\s*:?\s*([A-Z]{2}[A-Z0-9]{6,})/i; // HRR2611110358690; other states same portal
const BAKE_STYLE = ['position', 'top', 'left', 'right', 'bottom', 'width', 'height', 'z-index', 'opacity', 'transform', 'display', 'margin'];
const BASE = '<base href="https://services.parivahan.gov.in/checkpostv4/">';

/**
 * The upi://pay link the QR itself encodes (payee + amount + PayU's txn ref) — what a scan pays, so the
 * app's UPI button opens the same payment. PayU's responses only carried `pa` (live 2026-11-11).
 * @param {Buffer} png @returns {?string}
 */
function decodeQr(png) {
  try {
    const { data, width, height } = PNG.sync.read(png);
    const text = jsQR(new Uint8ClampedArray(data), width, height)?.data || '';
    return UPI_RE.test(text) ? text : null;
  } catch {
    return null; // not a PNG / no QR found: the app just shows the QR without the button
  }
}

/** Tags the QR on the page: the biggest visible square-ish img/canvas ≥ 120px. */
async function tagQr(page) {
  return page.evaluate(() => {
    const els = [...document.querySelectorAll('img, canvas, svg')].map((e) => [e, e.getBoundingClientRect()])
      .filter(([, r]) => r.width >= 120 && Math.abs(r.width - r.height) < r.width * 0.15);
    els.sort((a, b) => b[1].width - a[1].width);
    if (els[0]) els[0][0].setAttribute('data-ec', 'qr');
    const link = document.querySelector('a[href^="upi:"]');
    return { qr: Boolean(els[0]), upi: link ? link.getAttribute('href') : null };
  });
}

/** Button texts only (PayU chrome, not payment data) — to map a changed checkout. */
async function describe(page) {
  return page.$$eval('button, a, [role=button], li', (els) => els.filter((e) => e.offsetParent)
    .map((e) => (e.innerText || '').trim().slice(0, 20)).filter(Boolean).slice(0, 25).join(',')).catch(() => '');
}

/** Nothing but PayU's footer links (HR aedb8059 27 Nov: empty UPI pane + footer → counted as filled, no reload). */
const isBlank = async (page) => !(await describe(page)).replace(/Privacy Policy|Manage Consent|,/g, '').trim();

/**
 * Candidate QR elements (visible square-ish img/canvas/svg ≥ 120px, biggest first) → the first whose
 * screenshot decodes to a upi:// link. Only a decoded QR counts: on HP's other PayU checkout the biggest
 * square was not a QR and a sniffed link was PayU's test VPA (test@payu, ₹100 — 2026-11-16).
 * @returns {Promise<?{ shot: Buffer, upi: string }>}
 */
async function findQr(page) {
  const n = await page.evaluate((max) => {
    const els = [...document.querySelectorAll('img, canvas, svg')].map((e) => [e, e.getBoundingClientRect()])
      .filter(([e, r]) => e.offsetParent !== null && r.width >= 120 && Math.abs(r.width - r.height) < r.width * 0.15);
    els.sort((a, b) => b[1].width - a[1].width);
    els.slice(0, max).forEach(([e], i) => e.setAttribute('data-ec-qr', String(i)));
    return Math.min(els.length, max);
  }, QR_CANDIDATES).catch(() => 0);
  for (let i = 0; i < n; i += 1) {
    const shot = await page.locator(`[data-ec-qr="${i}"]`).screenshot({ timeout: 3000 }).catch(() => null);
    const upi = shot && decodeQr(shot);
    if (upi) return { shot, upi };
  }
  // HP 9e3f62a3 (30 Nov): QR plainly on screen 19s, no candidate decoded (not a plain img/canvas/svg) → read
  // the viewport itself and crop the QR jsQR found, so the driver still gets just the code
  return cropQr(await page.screenshot({ timeout: 3000 }).catch(() => null));
}

/** The upi:// QR anywhere in a screenshot, cropped to it (+10% margin). @returns {?{ shot: Buffer, upi: string }} */
function cropQr(png) {
  try {
    const img = PNG.sync.read(png);
    const hit = jsQR(new Uint8ClampedArray(img.data), img.width, img.height);
    if (!hit || !UPI_RE.test(hit.data)) return null;
    const pts = Object.values(hit.location).filter((v) => v && typeof v.x === 'number');
    const [xs, ys] = [pts.map((v) => v.x), pts.map((v) => v.y)];
    const pad = (Math.max(...xs) - Math.min(...xs)) * 0.1;
    const x = Math.max(0, Math.floor(Math.min(...xs) - pad));
    const y = Math.max(0, Math.floor(Math.min(...ys) - pad));
    const w = Math.min(img.width, Math.ceil(Math.max(...xs) + pad)) - x;
    const h = Math.min(img.height, Math.ceil(Math.max(...ys) + pad)) - y;
    const out = new PNG({ width: w, height: h });
    PNG.bitblt(img, out, x, y, w, h, 0, 0);
    return { shot: PNG.sync.write(out), upi: hit.data };
  } catch {
    return null; // no screenshot / not a PNG
  }
}

/**
 * HP's other PayU checkout ("webcheckoutpro/…/recommended", live 2026-11-16) shows a blurred dummy QR
 * (it decodes to nothing) under a "Generate QR" button; the real QR shows ~1s after the click.
 */
async function generate(page) {
  const btn = page.getByText(/^\s*generate\s*qr\s*$/i).first();
  if (!(await btn.isVisible().catch(() => false))) return false;
  return btn.click({ timeout: 3000 }).then(() => true, () => false);
}

/**
 * PayU's method list: tap the visible "UPI" item (the one describe() lists). getByText().first() hit a
 * hidden "UPI" and never tapped (HR 887573b4, 8 Dec). @returns {Promise<string>} what happened, for the miss log
 */
async function upiOption(page) {
  const tagged = await page.$$eval('button, a, [role=button], li', (els) => {
    const el = els.find((e) => e.offsetParent && (e.innerText || '').trim() === 'UPI');
    if (el) el.setAttribute('data-ec', 'upi');
    return !!el;
  }).catch(() => false);
  if (!tagged) return 'no UPI item';
  const ok = await page.click('[data-ec=upi]', { timeout: 3000 }).then(() => true, () => false);
  return ok ? 'tapped UPI' : 'UPI tap failed';
}

/** Full-page screenshot of a QR miss → VPS tmp, to map the checkout that beat us. Path or null. */
async function keepMissShot(page) {
  try {
    fs.mkdirSync(MISS_DIR, { recursive: true });
    const file = path.join(MISS_DIR, `${Date.now()}.png`);
    await page.screenshot({ path: file, fullPage: true, timeout: 5000 });
    return file;
  } catch {
    return null; // ponytail: diagnostics only
  }
}

/**
 * Opens the QR tab and waits up to QR_WAIT_MS for a decodable QR (pressing Generate QR when shown).
 * `bailBlank`: stop after BLANK_MS if the checkout shows nothing at all — a blank PayU page never fills
 * in by itself, a reload does (HR 588ad820 2026-11-15: 32s blank, QR 5s after reload).
 */
async function showQr(page, bailBlank = false, seen = {}) {
  // Polled from the first moment (was: up to IDLE_MS of networkidle first — PayU→QR median 7.8 s, 2026-11-23).
  // Only a decoded upi:// QR counts, so looking early can't pick a wrong one.
  const qrTab = page.getByText(/scan.*qr|upi\s*qr|qr\s*code/i).first();
  const t0 = Date.now();
  let onTab = false;
  let found = null;
  let pressed = -Infinity; // Generate QR at most every GENERATE_GAP_MS: the real QR takes ~1 s to draw
  let upiOpened = false;
  while (!found && Date.now() - t0 < QR_WAIT_MS) {
    if (!onTab && (await qrTab.isVisible().catch(() => false))) onTab = await qrTab.click({ timeout: 2000 }).then(() => true, () => false);
    if (!onTab && Date.now() - t0 >= IDLE_MS) { // no QR tab on this checkout: jump to its QR view
      await page.evaluate(() => { location.hash = location.hash.replace(/paymentoptions.*$/, 'upfrontQr'); }).catch(() => {});
      onTab = true;
    }
    // HR 9699a350 (7 Dec): checkout sat on its method list (UPI, Cards, Net Banking, NEFT/RTGS) and the hash jump
    // did nothing: open UPI once, then look for its QR tab again
    if (!upiOpened && Date.now() - t0 >= UPI_PICK_MS) {
      upiOpened = true;
      seen.upi = await upiOption(page);
      if (seen.upi === 'tapped UPI') onTab = false;
    }
    if (Date.now() - pressed >= GENERATE_GAP_MS && (await generate(page))) pressed = Date.now();
    found = await findQr(page);
    // first moment the checkout showed anything: the data BLANK_MS is tuned on (healthy vs blank, Dec)
    if (seen.drawnMs === undefined && (found || !(await isBlank(page)))) seen.drawnMs = Date.now() - t0;
    if (found) break;
    if (bailBlank && Date.now() - t0 >= BLANK_MS && (await isBlank(page))) { seen.bailed = true; break; }
    await page.waitForTimeout(QR_POLL_MS);
  }
  return found;
}

/**
 * Opens PayU's UPI QR. @returns {Promise<{ qr: string, upi: string }>} qr = PNG data URL
 * @throws NO_QR
 */
async function openQr(page, io) {
  // HTML is enough — showQr polls for the QR; a hung subresource kept 'load' from firing (HR 638b321d, 26 Nov)
  // HR f8c73e27 (30 Nov): on api.payu.in but DOMContentLoaded never came in 25s → URL commit is enough
  await page.waitForURL(/api\.payu\.in/, { waitUntil: 'commit', timeout: QR_WAIT_MS });
  const seen = {};
  let found = await showQr(page, true, seen);
  // bailed as blank, then it drew in the same moment (HR e1ad0830, 14 Dec: method list ~9s in, no reload, no UPI tap)
  if (!found && seen.bailed && !(await isBlank(page))) found = await showQr(page, false, seen);
  // checkout rendered nothing (HR d549dc6c 2026-11-15: no button on the page) → reload; a reload can come up
  // blank again (1 in 3 HR blanks took 20-38s after it, late Nov), so that one bails at BLANK_MS too
  for (let n = 1; !found && n <= RELOADS && (await isBlank(page)); n += 1) {
    io.log(`PayU checkout blank (${new URL(page.url()).pathname}) — reload ${n}`);
    await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
    found = await showQr(page, n < RELOADS);
  }
  if (!found) {
    const file = await keepMissShot(page);
    const route = new URL(page.url()).hash.replace(/\d+/g, 'N').slice(0, 60); // which checkout view (ids masked)
    throw portalError(F.NO_QR, `no UPI QR on PayU ${new URL(page.url()).pathname}${route} (${seen.upi || 'no UPI tap'}) — [${await describe(page)}]${file ? ` shot ${file}` : ''}`);
  }
  const { shot, upi } = found;
  // never the link itself (payment data) — its param names + mode tell whether UPI apps accept it as an intent
  const shape = [...new URL(upi.replace('upi://', 'https://x/')).searchParams].map(([k, v]) => (k === 'mode' ? `mode=${v}` : k)).join(',');
  io.log(`PayU QR ready (upi link ${shape}; checkout drew at ${seen.drawnMs ?? '-'}ms)`);
  return { qr: `data:image/png;base64,${shot.toString('base64')}`, upi };
}

/**
 * PayU's result post back to the treasury (`back` host), or the checkpost receipt showing up in any tab —
 * HP's first real payment (513710ed, 2026-11-19) was paid but never matched the post-back, so it timed out.
 * @returns {Promise<{ status: string, reason?: string, found?: object }>} PayU status ('success' when paid) @throws PAYMENT_TIMEOUT
 */
async function payStatus(context, back, contexts = () => [context]) {
  const watch = watchStatus(context, back);
  try {
    const end = Date.now() + (BORDER_TAX.PAY_WAIT_SEC + BORDER_TAX.PAY_GRACE_SEC) * 1000;
    while (Date.now() < end) {
      if (watch.status() !== null) return { status: watch.status(), reason: watch.reason() };
      const found = await receiptOn(contexts());
      if (found) return { status: 'success', found };
      await new Promise((r) => setTimeout(r, STATUS_POLL_MS));
    }
    throw portalError(F.PAYMENT_TIMEOUT);
  } finally {
    watch.stop();
  }
}

/**
 * Listens for PayU's post-back to the treasury (`back` host). Also kept on through the after-timeout receipt
 * lookups: HR 7424aa51 (2026-11-21) got PayU's success ~8 min after the scan, 22s before we gave up.
 * reason = PayU's own words on a failure (unmappedstatus / error / error_Message, no PII) — 2026-11-22 HR had 2
 * fast failures we could not explain.
 * @returns {{ status: () => ?string, reason: () => string, stop: () => void }} status = PayU's (lower-case; 'success' when paid) or null
 */
function watchStatus(context, back) {
  let status = null;
  let reason = '';
  const onReq = (r) => {
    if (r.method() !== 'POST' || !back.test(r.url())) return;
    const form = new URLSearchParams(r.postData() || '');
    if (!form.has('status')) return;
    status = (form.get('status') || '').toLowerCase();
    reason = ['unmappedstatus', 'error', 'error_Message'].map((k) => form.get(k)).filter(Boolean).join(' / ').slice(0, 160);
  };
  context.on('request', onReq);
  return { status: () => status, reason: () => reason, stop: () => context.off('request', onReq) };
}

/** A page of the context(s) showing the checkpost receipt (number + its QR drawn), or null. */
async function receiptOn(contexts) {
  for (const p of [contexts].flat().flatMap((c) => c.pages())) {
    const text = await p.locator('body').innerText().catch(() => '');
    const m = text.match(RECEIPT_RE);
    if (m && (await p.locator('qrcode canvas').count().catch(() => 0))) return { page: p, receiptNo: m[1] };
  }
  return null;
}

/** receiptOn polled up to RECEIPT_WAIT_SEC. */
async function receiptPage(contexts) {
  for (let t = 0; t < BORDER_TAX.RECEIPT_WAIT_SEC; t += 2) {
    const found = await receiptOn(contexts());
    if (found) return found;
    await new Promise((r) => setTimeout(r, 2000));
  }
  return null;
}

/** Receipt page → A4 PDF with its QR + watermark (canvases baked to <img> first). null on failure. */
async function receiptPdf(page, log) {
  let headless;
  try {
    await page.waitForTimeout(2000); // the QR canvas draws after the text
    await page.evaluate((keep) => document.querySelectorAll('canvas').forEach((c) => {
      const img = document.createElement('img');
      const cs = getComputedStyle(c); // the watermark is placed by page CSS, not inline style (2026-11-11 PDF)
      img.src = c.toDataURL('image/png');
      img.style.cssText = keep.map((k) => `${k}:${cs.getPropertyValue(k)}`).join(';');
      c.replaceWith(img);
    }), BAKE_STYLE);
    const html = (await page.content()).replace(/<head>/i, `<head>${BASE}`).replace(/<script[\s\S]*?<\/script>/gi, '');
    // page.pdf needs headless; the worker's browser is headed. No Playwright signal handlers: on a deploy's SIGINT they
    // closed every browser + exit(130) mid-filing (HR 91956ff4 30 Nov: paid, receipt lost) — worker.js owns the drain.
    headless = await chromium.launch({ handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
    const hp = await headless.newPage();
    await hp.setContent(html, { waitUntil: 'networkidle', timeout: 60_000 });
    await hp.emulateMedia({ media: 'print' });
    return await hp.pdf({ format: 'A4', printBackground: true, scale: 0.9 }); // 1.0 pushed the last line onto page 2
  } catch (e) {
    log(`receipt PDF failed: ${e.message.split('\n')[0]}`);
    return null;
  } finally {
    await headless?.close().catch(() => {});
  }
}

/**
 * Waits for the driver's payment, then the receipt. Paid without a receipt → receiptNo null (support).
 * @returns {Promise<{ receiptNo: ?string, pdf: ?Buffer }>}
 * @throws PAYMENT_TIMEOUT, PAYMENT_FAILED
 */
async function awaitPaid(page, io, back, also = () => null) {
  // also: the session bank.js re-sent a failed bank return on (ref.resent) � its receipt page counts too
  const contexts = () => [page.context(), also()].filter((c) => c && typeof c.pages === 'function');
  const { status, reason, found: early } = await payStatus(page.context(), back, contexts);
  io.log(`PayU status: ${early ? 'receipt page seen' : status || 'none'}${reason ? ` (${reason})` : ''}`);
  if (status !== 'success') throw portalError(F.PAYMENT_FAILED, `PayU status ${status || 'none'}${reason ? ` (${reason})` : ''}`);
  await io.paid?.();
  const found = early || (await receiptPage(contexts));
  if (!found) {
    // where the bank return stopped: HP himkosh's success page never went on to Vahan (65794409 15 Dec, b4ff26ee 19 Dec)
    for (const p of contexts().flatMap((c) => c.pages())) {
      const u = new URL(p.url());
      io.log(`paid, return stuck at ${u.hostname}${u.pathname} [${await describe(p)}]`);
    }
    return { receiptNo: null, pdf: null };
  }
  io.log(`receipt ${found.receiptNo}`);
  return { receiptNo: found.receiptNo, pdf: await receiptPdf(found.page, io.log) };
}

module.exports = { openQr, awaitPaid, payStatus, watchStatus, receiptOn, receiptPdf, decodeQr, findQr, tagQr, describe, keepMissShot, RECEIPT_RE };
