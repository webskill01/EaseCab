'use strict';

/**
 * Logs the shape of every checkpostv4 API call a filing makes: path + decrypted request/response with every
 * value masked (digits → 9, letters → a; short codes and small numbers kept). It maps the payloads an HTTP
 * filing would have to send (step 1 of "HTTP up to eTransPgi", 30 Nov). Never values: bodies carry the
 * vehicle no., owner, mobile, chassis.
 * ponytail: remove once the HTTP filing lands.
 */
const { decryptBody } = require('./checkpostApi');
const { BORDER_TAX_STATES, TAX_MODE } = require('@easecab/shared');

const API_RE = /^https:\/\/services\.parivahan\.gov\.in\/(checkpost\w+\/\w+Api)\/(.+)$/;
const MAX_LOG = 4000; // submitTaxPaymentDetails1 has ~70 fields: 1500 cut its answer off (30 Nov)
const LONG = 200; // captcha images, encrypted blobs: length only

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

const PAY = 'submitTaxPaymentDetails1';

/**
 * Shadow check for the HTTP Pay Online (30 Nov): our payBody from this filing's own answers vs what the browser sent.
 * Field names only, never values. Log-only: no portal call, nothing sent.
 * @param {Record<string, { req: any, res: any }>} seen decrypted calls so far, by path after the API base
 */
function shadowPay(seen, job, sent) {
  const { payBody, diffNames } = require('./payBody'); // lazy: payBody → checkpostv4 → this file
  const { portalWindow } = require('./checkpostv4');
  const { fromTaxTo } = require('./httpQuote');
  const form = seen.showFormAllField.res;
  const dateOnly = !form.dateTime;
  const taxMode = job.taxMode || TAX_MODE.DAYS;
  let { from, upto } = portalWindow(new Date(job.startAt), taxMode === TAX_MODE.DAYS ? job.days : 1, dateOnly);
  if (taxMode !== TAX_MODE.DAYS) upto = fromTaxTo(seen.taxFromDate.res.tax_to);
  const code = String(seen['getAll/checkpostDistrictWise'].req.disctCode);
  const district = {
    code,
    name: seen['getAll/districts'].res.find((d) => String(d.rtoCode) === code)?.rtoName,
    checkpost: BORDER_TAX_STATES[job.stateCd].portal?.[job.checkpost]?.[1] ?? code,
  };
  const ours = payBody({ job: { ...job, taxMode }, v: seen['rpt/VahanDtls'].res, excl: seen.getExclDriverDtls.res, form,
    slabs: seen['taxSlab/getStateWise'].res,
    district, calc: seen['tax/fee/CalculationForPayment'].res, testAmount: seen.getSelectedState.res.testAmount, from, upto });
  return diffNames(ours, sent);
}

/** Logs `api <base>/<path> <status> req=<shape>` then `… res=<shape>` (own lines: each gets MAX_LOG) per checkpost API call. */
function watchApi(page, io, job) {
  const seen = {};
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
      seen[m[2]] = { req: reqBody, res: resBody };
      if (m[2] === PAY && job) {
        const diff = shadowPay(seen, job, reqBody);
        io.log(`shadow pay: ${diff.length ? `diff ${diff.join(',')}` : 'match'}`);
      }
    } catch (e) {
      io.log(`api shape failed: ${e.message.slice(0, 80)}`); // diagnostics only — never stops a filing
    }
  });
}

module.exports = { watchApi, decryptBody, shape, shadowPay };
