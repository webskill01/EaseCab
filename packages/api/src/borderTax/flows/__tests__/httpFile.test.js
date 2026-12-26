'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { httpQuote, httpPay, pickDistrict, lapsedValidity, clearSetupCache } = require('../httpQuote');
const { API, CIPHERS, decryptBody } = require('../checkpostApi');
const { FINAL } = require('../httpFile');

// HR 1 day ₹100 capture on the owner's car (30 Nov), dummies for owner/vehicle — same fixture as payBody.test
const FIX = require('./fixtures/payBody-HR.json');
const JOB = { stateCd: 'HR', vehicleNo: 'PB01XX1234', permitType: '0', checkpost: 'AMBALA', startAt: '2026-12-02T00:00:00+05:30', days: 1, distanceKm: 70 };
const PGI = 'https://vahan.parivahan.gov.in/eTransPgi/vahanPGIWebService';
const FAR = 4102425000000; // 2100

/** checkpost API answered from the capture; `over` replaces answers by path. Records decrypted request bodies. */
function portal(over = {}) {
  const sent = {};
  const answers = {
    ...Object.fromEntries(Object.entries(FIX).map(([k, v]) => [k, v.res])),
    'report/gencode': { imageData: 'x' }, 'bank/vehicleRegnNoWise/pendingTrans': 'success', noOfDays: 1,
    'report/checkAlreadyPaidTax': 'fail', urlConfigDetails: { urlRequest: PGI },
    submitTaxPaymentDetails1: { response: 'ab12', paymentId: 'HRP261201000001', amount: '100', pgiType: 'N' },
    ...over,
  };
  answers['rpt/VahanDtls'] = { status: 'Success', ...answers['rpt/VahanDtls'] };
  const fetch = async (url, init = {}) => {
    const base = Object.keys(CIPHERS).find((b) => url.includes(b));
    const path = url.split(`${base}/`)[1];
    sent[path] = init.body && (decryptBody(base, init.body, false) ?? init.body); // plain: getSelectedState's bare "HR"
    if (!(path in answers)) throw new Error(`unmapped ${path}`);
    return { ok: true, text: async () => JSON.stringify(answers[path]) };
  };
  return { fetch, sent };
}
const deps = (fetch) => ({ fetch, readCaptcha: async () => 'ABCDEF' });
// the capture's Vahan validities (insurance to 27 Dec 2026) must not lapse under the test as the calendar moves
const frozen = (t) => t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-01T12:00:00+05:30') });
test.beforeEach(clearSetupCache); // each test answers the state reads its own way

test('HTTP quote → Pay Online: the body sent is the one the browser sent on the live HR filing (rcptDate aside)', async (t) => {
  frozen(t);
  const { fetch, sent } = portal();
  const quote = await httpQuote(JOB, deps(fetch));
  assert.strictEqual(quote.taxPaise, 10000);
  const pgi = await httpPay(quote);
  assert.deepStrictEqual(pgi, { pgiUrl: PGI, response: 'ab12', paymentId: 'HRP261201000001', amount: '100' });
  const { rcptDate, ...ours } = sent.submitTaxPaymentDetails1;
  const { rcptDate: _r, ...browser } = FIX.submitTaxPaymentDetails1.req;
  assert.deepStrictEqual(ours, browser);
  assert.match(rcptDate, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+0530$/);
});

test('HTTP quote: "Road Tax amount is zero" = already paid elsewhere (HR 68261794, 1 Dec)', async (t) => {
  frozen(t);
  const msg = 'MV Tax Calculation of Road Tax amount is zero, it should not be. Please check details.';
  const { fetch } = portal({ 'tax/fee/CalculationForPayment': { msg, totalAmount: 0, taxList: null } });
  await assert.rejects(httpQuote(JOB, deps(fetch)), (e) => e.failureCode === 'already_paid');
});

test('HTTP quote: lapsed insurance → plain error (the browser files it: its insurer check glitches)', async (t) => {
  frozen(t);
  const v = { ...FIX['rpt/VahanDtls'].res, insUpto: Date.parse('2020-01-01T00:00:00+05:30') };
  const { fetch, sent } = portal({ 'rpt/VahanDtls': v });
  await assert.rejects(httpQuote(JOB, deps(fetch)), (e) => e.failureCode === 'portal_error' && /insUpto lapsed/.test(e.message));
  assert.ok(!('submitTaxPaymentDetails1' in sent));
});

test('HTTP quote: no insurance date from Vahan → one more lookup; a date then → quote goes on', async (t) => {
  frozen(t);
  const { fetch: base } = portal();
  const { insUpto, ...noIns } = FIX['rpt/VahanDtls'].res;
  let lookups = 0;
  const fetch = async (url, init) => {
    if (!url.endsWith('rpt/VahanDtls')) return base(url, init);
    lookups += 1;
    await base(url, init); // keeps the body decryptable as before
    return { ok: true, text: async () => JSON.stringify({ status: 'Success', ...(lookups === 1 ? noIns : { ...noIns, insUpto }) }) };
  };
  const logs = [];
  const quote = await httpQuote(JOB, { ...deps(fetch), log: (m) => logs.push(m) });
  assert.strictEqual(quote.taxPaise, 10000);
  assert.strictEqual(lookups, 2);
  assert.ok(logs.some((m) => /no insurance date/.test(m)));
});

test('HTTP quote: still no insurance date after the retry → insurance_unverified, final (no 3rd lookup in the browser); state reads kept 10 min', async (t) => {
  frozen(t);
  const { insUpto, ...noIns } = FIX['rpt/VahanDtls'].res;
  const { fetch, sent } = portal({ 'rpt/VahanDtls': noIns });
  let forms = 0;
  const counted = async (url, init) => { if (url.endsWith('showFormAllField')) forms += 1; return fetch(url, init); };
  await assert.rejects(httpQuote(JOB, deps(counted)), (e) => FINAL.has(e.failureCode) && e.failureCode === 'insurance_unverified');
  await assert.rejects(httpQuote(JOB, deps(counted)), /insUpto missing/);
  assert.strictEqual(forms, 1);
  t.mock.timers.tick(10 * 60_000);
  await assert.rejects(httpQuote(JOB, deps(counted)), /insUpto missing/);
  assert.strictEqual(forms, 2);
  assert.ok(!('submitTaxPaymentDetails1' in sent));
});

test('HTTP quote: lapsed fitness / PUC → the portal\'s own refusal, final (no browser re-run)', async (t) => {
  frozen(t);
  const old = Date.parse('2026-11-30T00:00:00+05:30');
  for (const [key, code] of [['fitValid', 'fitness_expired'], ['puccValidity', 'pucc_expired']]) {
    const { fetch } = portal({ 'rpt/VahanDtls': { ...FIX['rpt/VahanDtls'].res, [key]: old } });
    await assert.rejects(httpQuote(JOB, deps(fetch)), (e) => e.failureCode === code && /Current Date/.test(e.message));
  }
});

test('HTTP quote: a payment URL off vahan eTransPgi stops before Vahan', async (t) => {
  frozen(t);
  const { fetch, sent } = portal({ urlConfigDetails: { urlRequest: 'https://evil.example/pay' } });
  await assert.rejects(httpQuote(JOB, deps(fetch)), /payment URL/);
  assert.ok(!('rpt/VahanDtls' in sent));
});

test('httpPay: Pay Online amount ≠ the quote the driver OK\'d → error, never a QR', async (t) => {
  frozen(t);
  const { fetch } = portal({ submitTaxPaymentDetails1: { response: 'ab12', paymentId: 'HRP1', amount: '200' } });
  await assert.rejects(httpPay(await httpQuote(JOB, deps(fetch))), /amount 200/);
});

test('lapsedValidity: before today lapses, the expiry day itself files (portal compare), missing lapses', () => {
  const now = new Date('2026-12-01T15:00:00+05:30');
  const day = (d) => Date.parse(`${d}T00:00:00+05:30`);
  const ok = { fitValid: FAR, puccValidity: FAR, insUpto: FAR, taxValidity: FAR };
  assert.strictEqual(lapsedValidity({ ...ok, insUpto: day('2026-12-01') }, {}, now), null);
  assert.strictEqual(lapsedValidity({ ...ok, insUpto: day('2026-11-30') }, {}, now).key, 'insUpto');
  assert.strictEqual(lapsedValidity({ ...ok, puccValidity: null }, {}, now).key, 'puccValidity');
  // road tax only where the state's screen asks for it (UP taxValidty; HR does not)
  assert.strictEqual(lapsedValidity({ ...ok, taxValidity: day('2020-01-01') }, {}, now), null);
  assert.strictEqual(lapsedValidity({ ...ok, taxValidity: day('2020-01-01') }, { taxValidty: true }, now).key, 'taxValidity');
});

test('pickDistrict: by label, else the portal\'s first; unknown label → error', () => {
  const ds = [{ rtoCode: '1', rtoName: 'AMBALA' }, { rtoCode: '10', rtoName: 'KAITHAL' }];
  assert.deepStrictEqual(pickDistrict(ds, { stateCd: 'HR', checkpost: 'KAITHAL' }), { code: '10', name: 'KAITHAL', checkpost: '10' });
  assert.strictEqual(pickDistrict(ds, { stateCd: 'HR', checkpost: null }).code, '1');
  assert.throws(() => pickDistrict(ds, { stateCd: 'HR', checkpost: 'NOWHERE' }));
});

test('handoffHtml: stores amount + id as CryptoJS AES("checkpost") and posts encryptedData to the PGI URL', () => {
  const { handoffHtml } = require('../httpFile');
  const html = handoffHtml({ pgiUrl: PGI, response: 'ab12', paymentId: 'HRP1', amount: '100' });
  const d = JSON.parse(html.match(/const d = (.*);/)[1]);
  assert.deepStrictEqual([d.url, d.data], [PGI, 'ab12']);
  // same "Salted__" + EVP format the portal's report API already accepts from encryptBody
  const { aesPass } = require('../checkpostApi');
  const roundTrip = decryptBody(API.REPORT, aesPass('"x"', CIPHERS[API.REPORT][0]), false);
  assert.strictEqual(roundTrip, 'x');
  assert.match(d.store['$a*m#t'], /^U2FsdGVkX1/); // base64 "Salted__"
  assert.match(d.store['$r*.c#p.t'], /^U2FsdGVkX1/);
});

test('openPgi: Vahan bad cert once (HR 585c0598) → posted again and lands; a timeout is never re-posted', async () => {
  const { openPgi } = require('../httpFile');
  const PG = { pgiUrl: PGI, response: 'ab12', paymentId: 'HRP1', amount: '100' };
  const fake = (errs) => {
    const p = { gotos: 0, route: async () => {}, goto: async () => { p.gotos += 1; }, waitForTimeout: async () => {},
      waitForURL: async () => { const e = errs.shift(); if (e) throw new Error(e); } };
    return p;
  };
  const io = { log: () => {} };
  const cert = fake(['page.waitForURL: net::ERR_CERT_AUTHORITY_INVALID']);
  await openPgi(cert, PG, io);
  assert.strictEqual(cert.gotos, 2);
  const twice = fake(['net::ERR_CERT_AUTHORITY_INVALID', 'net::ERR_CERT_AUTHORITY_INVALID']);
  await assert.rejects(openPgi(twice, PG, io), /ERR_CERT/);
  assert.strictEqual(twice.gotos, 2);
  const slow = fake(['page.waitForURL: Timeout 30000ms exceeded.']);
  await assert.rejects(openPgi(slow, PG, io), /Timeout/);
  assert.strictEqual(slow.gotos, 1);
});
