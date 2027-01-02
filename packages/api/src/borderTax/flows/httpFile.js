'use strict';

/**
 * HTTP filing up to Pay Online (1 Dec): quote + Pay Online as plain checkpost API calls, then the browser takes the
 * bank leg from eTransPgi exactly as the browser flow does. Anything failing before Pay Online → null, and the caller
 * files it in the browser instead. HR (1 Dec), HP (3 Dec), UP (5 Dec: shadow matched 4/4 after the date fix); PB stays
 * browser-only until a PB filing's shadow check matches. The bank leg (HP himkosh, UP SBIePay) runs in bankHandoff
 * exactly as after a browser Pay Online.
 */
const { BORDER_TAX_FAILURE: F } = require('@easecab/shared');
const { portalError } = require('./portal');
const { bankHandoff } = require('./bank');
const { httpQuote, httpPay } = require('./httpQuote');
const { istInput } = require('./checkpostv4');
const { aesPass } = require('./checkpostApi');
const { assertPgiUp } = require('./bundleCache');
const { readCaptcha } = require('../ocr');

const HTTP_STATES = Object.freeze(['HR', 'HP', 'UP']);
// portal answers the browser would only repeat — refiling them there just burns a Vahan lookup
const FINAL = new Set([F.ALREADY_PAID, F.VEHICLE_PENDING, F.SAME_STATE, F.VEHICLE_NOT_FOUND, F.FITNESS_EXPIRED, F.PUCC_EXPIRED, F.INSURANCE_UNVERIFIED, F.AITP_EXEMPT, F.LOOKUP_LIMIT]);
// served by page.route below, never fetched: a checkpostv4-origin page, so its localStorage is the one the return page reads
const HANDOFF_URL = 'https://services.parivahan.gov.in/checkpostv4/easecab-pay.html';
const STORE_KEY = 'checkpost'; // main.js sessionService: CryptoJS.AES with this passphrase
const PGI_MS = 30_000;
// TLS/connect refused before the post left (Vahan served a bad cert once: HR 585c0598, 10 Dec) → safe to post again, once
const PGI_REPOST = /net::ERR_(CERT_[A-Z_]+|SSL_[A-Z_]+|CONNECTION_[A-Z_]+)/;
const REPOST_MS = 2000;

/** Page that does what checkpostv4's Pay Online does after submitTaxPaymentDetails1: store amount + id, post the blob. */
function handoffHtml({ pgiUrl, response, paymentId, amount }) {
  const d = JSON.stringify({ url: pgiUrl, data: response, store: { '$a*m#t': aesPass(amount, STORE_KEY), '$r*.c#p.t': aesPass(paymentId, STORE_KEY) } });
  return `<!doctype html><meta charset="utf-8"><form method="post"></form><script>
const d = ${d};
for (const [k, v] of Object.entries(d.store)) localStorage.setItem(k, v);
const f = document.forms[0]; f.action = d.url;
const i = document.createElement('input'); i.type = 'hidden'; i.name = 'encryptedData'; i.value = d.data;
f.append(i); f.submit();
</script>`;
}

/** Browser onto eTransPgi with the HTTP Pay Online's answer (bank/paymentProcess reads amount + id back on return). */
async function openPgi(page, pgi, io, again = true) {
  await page.route(HANDOFF_URL, (r) => r.fulfill({ contentType: 'text/html', body: handoffHtml(pgi) }));
  // the auto-submit can interrupt goto itself; waitForURL is the real check
  await page.goto(HANDOFF_URL, { waitUntil: 'commit' }).catch((e) => io.log(`http pay: hand-off page ${e.message.split('\n')[0].slice(0, 80)}`));
  // commit, not load: an eTransPgi script hung "load" 30s (HR a109a67b 2 Dec; its jquery 502s on b7b1cf84) —
  // bankHandoff waits for #dropOperator itself and binds the terms rule when jQuery never loaded
  try {
    await page.waitForURL(/eTransPgi/, { timeout: PGI_MS, waitUntil: 'commit' });
  } catch (e) {
    if (!again || !PGI_REPOST.test(e.message)) throw e;
    io.log(`http pay: eTransPgi ${e.message.match(PGI_REPOST)[0]} — posting it again`);
    await page.waitForTimeout(REPOST_MS);
    return openPgi(page, pgi, io, false);
  }
}

/**
 * @param {import('playwright').Page} page
 * @param {object} job checkpostv4 job
 * @param {object} io runner io
 * @param {?Promise} probed treasury proxy session pick (checkpostv4)
 * @returns {Promise<?object>} fileCheckpost's result, or null → file it in the browser
 */
async function fileHttp(page, job, io, probed) {
  if (!HTTP_STATES.includes(job.stateCd)) return null;
  let quote;
  try {
    quote = await httpQuote(job, { readCaptcha, log: io.log, lookup: io.lookup });
  } catch (e) {
    // no rate list in 90s: the browser needs the same one within 30s, and would spend a Vahan lookup finding out
    if (FINAL.has(e.failureCode) || e.slabsHung) throw e;
    io.log(`http quote failed (${e.failureCode || 'error'}: ${e.message.slice(0, 100)}) — filing in the browser`);
    return null;
  }
  [1, 2, 3].forEach((n) => io.progress?.(n));
  io.log(`http quote ₹${quote.taxPaise / 100} ${istInput(quote.from)} → ${istInput(quote.upto)}`);
  await io.confirmFare?.(quote);
  await probed; // treasury unreachable → bank_down before a payment id locks the car (HR 9d05073a/2a1e2b84, 15 Dec)
  await assertPgiUp(); // the same for Vahan's payment page (HP d15f283e, 2 Jan)
  try {
    // from here the portal holds a payment id → any failure must clear the pending row (atBank)
    const pgi = await httpPay(quote);
    io.log('http pay: payment id minted');
    await openPgi(page, pgi, io);
    const handoff = await bankHandoff(page, job.stateCd, io, probed);
    if (handoff.live) return { from: quote.from, upto: quote.upto, taxPaise: quote.taxPaise, payPage: handoff.live, ref: handoff.ref, pay: handoff.pay };
    throw portalError(F.NO_QR, `no in-app QR page (bank ${new URL(handoff.action).hostname})`);
  } catch (e) {
    throw Object.assign(e, { atBank: true });
  }
}

module.exports = { fileHttp, handoffHtml, openPgi, HTTP_STATES, FINAL };
