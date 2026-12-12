'use strict';

/* global document -- page.evaluate callbacks run in the browser */
const { BORDER_TAX, BORDER_TAX_FAILURE: F } = require('@easecab/shared');
const { portalError } = require('./portal');
const { tagQr, decodeQr, describe, keepMissShot, receiptOn, receiptPdf } = require('./payuQr');

/**
 * UP in-app UPI QR on SBIePay Lite (mapped live 2026-11-12): options page → UPI (paySubmitUPI) →
 * merchantotherupidisplay (CONFIRM) → merchantinterotherconfirm: the QR + "expire after MM:SS".
 * SBI's 5-min timer starts on the UPI page, so the QR shows with ~3 min left — the app timer uses SBI's.
 * The result path (SBI → parivahan → receipt) was not seen paid yet: the first real payment maps it.
 */
const QR_WAIT_MS = 25_000;
const STEP_MS = 30_000; // was networkidle: SBI's 5-min QR timer is already running, every second counts (2026-11-23)
const QR_POLL_MS = 400;
const UPI_LINK = 'a[onclick*="paySubmitUPI"]';
// SBI's GST/customer details form (merchantGSTNDetailsconfirm): every UP payment since 10 Dec (a modal);
// its "Click here" link CANCELS (a751f6b6, 12 Dec: redirect.htm → parivahan unpaid); ❌ skips GST and pays.
const GSTN_GO = '[name=upiConv]';
const FAILED = /fail|declin|reject|expir|cancel/i;
const SBI_HOST = /(^|\.)(sbi\.bank\.in|onlinesbi\.sbi)$/; // UP: merchant.sbi.bank.in, PB: merchant.onlinesbi.sbi

/** "This Transaction request will expire after 02:51 minutes" → seconds, or null. */
async function secondsLeft(page) {
  return page.evaluate(() => {
    const m = document.body.innerText.match(/expire after\s*(\d+):(\d+)/i);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }).catch(() => null);
}

/**
 * Headings + form field names of a page that beat us, never field values (payer data): UP 3ea0ea86 (10 Dec) got
 * merchantGSTNDetailsconfirm instead of the QR page, and the link texts alone could not say what it wanted.
 */
async function pageShape(page) {
  return page.evaluate(() => {
    const heads = [...document.querySelectorAll('h1,h2,h3,h4,label,th,legend')].map((e) => e.innerText.trim().slice(0, 40)).filter(Boolean).slice(0, 12);
    const fields = [...document.querySelectorAll('input:not([type=hidden]),select,textarea')].map((e) => e.name || e.id || e.type).slice(0, 12);
    return `heads {${heads.join('|')}} fields {${fields.join(',')}}`.replace(/\d/g, '#');
  }).catch(() => '');
}

/** Polls up to QR_WAIT_MS for SBI's QR (tagged data-ec=qr). */
async function waitQr(page) {
  let tag = { qr: false };
  for (let t = 0; t < QR_WAIT_MS && !tag.qr; t += QR_POLL_MS) {
    await page.waitForTimeout(QR_POLL_MS);
    tag = await tagQr(page).catch(() => ({ qr: false })); // page mid-navigation (a751f6b6: was a portal_error)
    if (!tag.qr && (await page.locator(GSTN_GO).first().isVisible().catch(() => false))) return { qr: false, gstn: true };
  }
  return tag;
}

/**
 * GST details form: optional. SBI's own alert on Submit (test 344c4322, 12 Dec): "Please enter GSTN details if GSTN
 * invoice is required ... Else click on ❌ button to proceed with the payment" → press its ❌ (close). Not "Click
 * here" (cancels, a751f6b6) and not Reset. Logs the element pressed, or every clickable thing when none matched.
 */
async function passGstnForm(page, io) {
  const hit = await page.evaluate(() => {
    const seen = (e) => e.getClientRects().length > 0;
    const sig = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${typeof e.className === 'string' && e.className ? `.${e.className.trim().replace(/\s+/g, '.')}` : ''}`;
    const all = [...document.querySelectorAll('button,a,span,i,img,div,input[type=image],input[type=button],svg')].filter(seen);
    const xs = all.filter((e) => e.name !== 'Cancel' && !/click here/i.test(e.innerText || '')
      && (/^\s*(×|✕|✖|❌|x)\s*$/i.test(e.innerText || e.value || '')
        || /close|cross|dismiss/i.test(`${e.className?.baseVal ?? e.className} ${e.id} ${e.getAttribute('aria-label') || ''} ${e.getAttribute('alt') || ''} ${e.getAttribute('src') || ''} ${e.getAttribute('onclick') || ''} ${e.getAttribute('data-dismiss') || ''}`)));
    const x = xs.find((e) => !xs.some((o) => o !== e && e.contains(o))); // innermost: a modal whose only text is × matched too
    if (x) { x.setAttribute('data-ec', 'gstx'); return { x: sig(x) }; }
    return { none: all.filter((e) => e.getAttribute('onclick')).map((e) => `${sig(e)}[${e.getAttribute('onclick').slice(0, 40)}]`).slice(0, 12).join(' ') };
  }).catch((e) => ({ none: e.message.split('\n')[0] }));
  if (!hit.x) return void io.log(`SBI GST form: no ❌ found — clickables ${hit.none}`);
  io.log(`SBI GST form: pressing ❌ ${hit.x} (no GST invoice)`);
  await page.locator('[data-ec=gstx]').first().click({ timeout: 5000 }).catch((e) => io.log(`SBI ❌: ${e.message.split('\n')[0]}`));
}

/** @returns {Promise<{ qr: string, upi: ?string, secLeft: ?number }>} @throws NO_QR */
async function openSbiQr(page, io) {
  await page.locator(UPI_LINK).first().waitFor({ state: 'attached', timeout: STEP_MS }).catch(() => {});
  if (!(await page.locator(UPI_LINK).count())) throw portalError(F.NO_QR, `no UPI on SBIePay — [${await describe(page)}]`);
  const from = page.url();
  await page.evaluate("paySubmitUPI('UPI')"); // the arrow is covered by a stretched-link twin: call SBI's own handler
  // on the next page before looking for CONFIRM (the click below then auto-waits for the button)
  await page.waitForURL((u) => u.href !== from, { waitUntil: 'domcontentloaded', timeout: STEP_MS }).catch(() => {});
  await page.getByRole('button', { name: /confirm/i }).or(page.locator('input[value*="CONFIRM" i]')).first().click();
  let tag = await waitQr(page);
  if (tag.gstn) {
    await passGstnForm(page, io);
    tag = await waitQr(page); // form still there (SBI refused it) → gstn again → no_qr below, with its shape
  }
  if (!tag.qr) {
    const shot = await keepMissShot(page);
    throw portalError(F.NO_QR, `no QR on SBIePay ${new URL(page.url()).pathname} — [${await describe(page)}] ${await pageShape(page)}${shot ? ` shot ${shot}` : ''}`);
  }
  const shot = await page.locator('[data-ec=qr]').screenshot();
  const upi = decodeQr(shot);
  const secLeft = await secondsLeft(page);
  io.log(`SBI QR ready (upi ${upi ? 'decoded' : 'missing'}, ${secLeft ?? '?'}s left)`); // never the link: payment data
  return { qr: `data:image/png;base64,${shot.toString('base64')}`, upi, secLeft };
}

/** SBI's own status line under "Transaction Status" while the QR page is up ('' once it left SBI). */
async function sbiStatus(page) {
  if (!SBI_HOST.test(new URL(page.url()).hostname)) return '';
  return page.evaluate(() => document.body.innerText.match(/Transaction Status\s*\n?\s*([^\n]+)/i)?.[1] || '').catch(() => '');
}

/**
 * Polls until a receipt shows (paid), SBI reports a failure, or time runs out.
 * @returns {Promise<{ receiptNo: ?string, pdf: ?Buffer }>}
 * @throws PAYMENT_FAILED, PAYMENT_TIMEOUT, PAYMENT_UNKNOWN (left SBI but no receipt: maybe paid → support)
 */
async function awaitSbiPaid(page, io, secLeft) {
  const qrEnd = Date.now() + (secLeft ?? BORDER_TAX.PAY_WAIT_SEC) * 1000;
  const until = qrEnd + BORDER_TAX.PAY_GRACE_SEC * 1000;
  let left = 0; // when the bank page went away (SBI → parivahan)
  while (Date.now() < until && !(left && Date.now() - left > BORDER_TAX.RECEIPT_WAIT_SEC * 1000)) {
    const found = await receiptOn(page.context());
    if (found) {
      io.log(`receipt ${found.receiptNo}`);
      return { receiptNo: found.receiptNo, pdf: await receiptPdf(found.page, io.log) };
    }
    const status = await sbiStatus(page);
    if (FAILED.test(status)) throw portalError(F.PAYMENT_FAILED, `SBI status ${status.slice(0, 60)}`);
    if (!left && !SBI_HOST.test(new URL(page.url()).hostname)) {
      left = Date.now();
      const u = new URL(page.url());
      io.log(`left SBI → ${u.hostname}${u.pathname}`); // maps the result path on the first real payment
      await io.paid?.(); // paid (or the QR ran out): no more "pay" pushes
    }
    await new Promise((r) => setTimeout(r, 2000)); // not page.waitForTimeout: the page may be closed by now
  }
  // SBI sends an expired QR back to parivahan too ("Your transaction status is Pending", UP 6da02f9a
  // 2026-11-15, unpaid) → left after the QR's end = timeout. Unlock still turns a late payment into PAID.
  throw portalError(left && left < qrEnd ? F.PAYMENT_UNKNOWN : F.PAYMENT_TIMEOUT);
}

module.exports = { openSbiQr, awaitSbiPaid };
