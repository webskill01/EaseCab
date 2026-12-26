'use strict';

/**
 * checkpostv4 quote over plain HTTP — the browser flow's form + Vahan + Calculate, without Chromium (30 Nov).
 * Stops at the quote: nothing here creates a pending row (that is Pay Online = submitTaxPaymentDetails1).
 * Slab choice mirrors the portal's own component (main.js shortTaxSlabs / getTexMode / filterTaxSlab):
 * class + vehicle type, then each filter the state's screen config switches on, then seats, then tax mode.
 * Mapped on PB01C9079 (owner's car): HR ₹100 (1 slab), HP ₹230 (3 slabs: service charge, cess, SRT).
 * Mapped on PB01C9079 too: UP ₹150 (date-only screen: AC ₹30 × 5 seats).
 * Non-DAYS modes (monthly … yearly): only the start is ours; the portal's taxFromDate fixes the end (main.js getTaxUptoDate).
 */
const { BORDER_TAX_FAILURE, BORDER_TAX_STATES, TAX_MODE } = require('@easecab/shared');
const { portalError } = require('./portal');
const { istInput, portalWindow } = require('./checkpostv4');
const { API, createApi } = require('./checkpostApi');
const { payBody } = require('./payBody');
const { keepMiss } = require('../ocr');

const MODULE = 'NON NCR';
const CAPTCHA_LEN = 6;
const CAPTCHA_TRIES = 3; // portal refuses gencode turn >= 4
const ALL_FUEL = '99'; // HP: slabs exist for ELECTRIC (4), ETHANOL (13) and "OTHERS" (99) only
const OWN_FUEL = Object.freeze(['4', '13']);
const DRIVER_SEAT_STATES = Object.freeze(['HP', 'KA']); // portal: seat range checked on seats − 1
// DAYS slabs with a min/max-days band (main.js filterTaxSlab); PB is exempt there
const DAY_BAND_FLAGS = Object.freeze(['1004', '1013', '1014', '1015', '1021', '1022', '1026', '2008', '2009', '2017', '2021', '2033', '2034']);
const NO_DATA = /unable to get the details|no data found|not\s*found/i;
const SAME_STATE = /same state vehicle/i;
// Vahan locks an IP for 15 min after ~7 lookups inside ~10 min (2-min gaps never trip it; 90s gaps did on the 7th, 30 Nov)
const LOCKOUT = /maximum number of attempts/i;
const LOCKOUT_MS = 15 * 60_000;
// = tax paid elsewhere for this window (PB01E4323 17 Nov, HR 68261794 1 Dec): the browser path calls it already_paid too
const ZERO_TAX = /amount is zero/i;
const PGI_URL = /^https:\/\/vahan\.parivahan\.gov\.in\/eTransPgi\//; // urlConfigDetails.urlRequest: where Pay Online's blob is posted
// main.js calculateTax refuses these when before today (yyyy-MM-dd compare: the expiry day itself still files).
// code = the portal's own refusal → final here, no browser re-run (it would burn a Vahan lookup to say the same);
// null → the browser files it: insurance is checked against Vahan's insurer feed too ("No valid insurance" passed on a
// retry, HP 8464fed6) and road tax is on the screen only where the state's form flags it (taxValidty: UP, not HR).
// Not permitUpto: the portal files a lapsed permit (HR 0e2e317c/a449935e 2 Dec went through the browser fine).
const VALIDITY = Object.freeze([
  { key: 'fitValid', code: BORDER_TAX_FAILURE.FITNESS_EXPIRED, msg: 'Fitness Validity Must Be Greater Than Or Equal Current Date..' },
  { key: 'puccValidity', code: BORDER_TAX_FAILURE.PUCC_EXPIRED, msg: 'PUCC Validity Must Be Greater Than Or Equal Current Date..' },
  { key: 'insUpto', code: null },
  { key: 'taxValidity', code: null, flag: 'taxValidty' },
]);
const SETUP_TTL_MS = 10 * 60_000;
const setupCache = new Map(); // stateCd → { at, setup }; ponytail: per process, same as directLockedUntil
let directLockedUntil = 0; // ponytail: per process (the worker is one); share via Redis if filings ever run in several

const code = (x) => String(x && typeof x === 'object' ? x.code : x);

/**
 * The vehicle category the form would hold. Vahan's own, unless the state has no slab for it and offers exactly one
 * other for this class: the browser picks that (checkpostv4 fillCategory). HR 270d00cd 15 Dec: class 70 LPV, MPV only.
 */
function formCategory(slabs, v, form) {
  if (!form.vehicleCategory) return v.vchCatg;
  const offered = new Set(slabs.filter((s) => code(s.vehicleClass) === code(v.vhClass) && code(s.vehicleType) === code(v.classType))
    .map((s) => code(s.vehicleCategory)));
  return offered.size === 1 ? [...offered][0] : v.vchCatg;
}

/**
 * The slabs the portal would send to CalculationForPayment.
 * @param {object[]} slabs taxSlab/getStateWise
 * @param {{ vhClass: number, classType: number, vchCatg: string, fuel: number, seatCap: number, sleeperCap: number, standCap: number }} v VahanDtls
 * @param {object} form showFormAllField
 * @param {{ stateCd: string, permitType: string, taxMode: string, days: number }} job
 */
function pickSlabs(slabs, v, form, job) {
  const st = BORDER_TAX_STATES[job.stateCd];
  let list = slabs.filter((s) => code(s.vehicleClass) === code(v.vhClass) && code(s.vehicleType) === code(v.classType));
  if (form.serviceType) list = list.filter((s) => code(s.serviceType) === st.serviceType);
  if (form.permitType) list = list.filter((s) => code(s.permitType) === String(job.permitType));
  if (form.vehicleCategory) list = list.filter((s) => code(s.vehicleCategory) === v.vchCatg);
  if (form.fuel && job.stateCd === 'HP') {
    const fuel = OWN_FUEL.includes(String(v.fuel)) ? String(v.fuel) : ALL_FUEL;
    list = list.filter((s) => String(s.fuelType) === fuel);
  }
  const classFlag = String(slabs.find((s) => code(s.vehicleClass) === code(v.vhClass))?.mandatoryFlag || '');
  if (classFlag.startsWith('1')) {
    const seats = Number(v.seatCap) + Number(v.sleeperCap || 0) + Number(v.standCap || 0) - (DRIVER_SEAT_STATES.includes(job.stateCd) ? 1 : 0);
    list = list.filter((s) => s.lowerRange <= seats && s.upperRange >= seats);
  }
  list = list.filter((s) => code(s.taxMode) === String(job.taxMode));
  if (job.taxMode === TAX_MODE.DAYS && job.stateCd !== 'PB' && list.some((s) => DAY_BAND_FLAGS.includes(String(s.mandatoryFlag)))) {
    list = list.filter((s) => s.minDays <= job.days && s.maxDays >= job.days);
  }
  return list;
}

/** "YYYY-MM-DDTHH:mm:00+0530" — the portal's datepipe "yyyy-MM-dd'T'HH:mm:ssZ" in IST. */
// date-only screens (UP) send bare dates everywhere: main.js datepipe "yyyy-MM-dd"
const calcDate = (d, dateOnly) => (dateOnly ? istInput(d).slice(0, 10) : `${istInput(d)}:00+0530`);
const daysArg = (d, dateOnly) => (dateOnly ? `${istInput(d).slice(0, 10)} 00:00:00` : `${istInput(d).replace('T', ' ')}:00`);
const paidArg = (d, dateOnly) => (dateOnly ? istInput(d).slice(0, 10) : istInput(d));

/** CalculationForPayment body: one row per slab, field for field what main.js filterTaxSlab sends, in purCdSlNo order (getTaxCalculation sorts). */
function calcBody(slabs, v, ctx) {
  const { job, form, exDriverCondt, testAmount, noOfDays, from, upto } = ctx;
  return [...slabs].sort((a, b) => a.taxPurCd.slNo - b.taxPurCd.slNo).map((s) => ({
    purCd: s.taxPurCd.code, baseRate: s.baseRate, noOfDays, seatCap: v.seatCap, sleeperCap: v.sleeperCap,
    distanceTravel: job.distanceKm ? String(job.distanceKm) : '0', ladenWt: v.ldWt, unLadenWt: v.unldWt,
    stateCd: job.stateCd, taxMode: job.taxMode, sleeper_cap: v.sleeperCap, fromDate: calcDate(from, !form.dateTime),
    noOfPeriods: job.taxMode === TAX_MODE.DAYS ? '' : '1', // main.js selectTaxFromDate: "1" for any period mode
    extraWeight: s.extraWeight, feeExtraWeight: s.feeExtraWeight, mandatoryFlag: s.mandatoryFlag,
    purCdDescr: s.taxPurCd.descr, purCdSlNo: s.taxPurCd.slNo, baseLadenWeight: s.lowerRange,
    taxPercentage: s.taxPercentage, minDays: s.minDays, exDriverCondt, ownerType: '', taxRateGivenInCode: s.taxRateGivenIn,
    roundOffBash: '0', addtionalSeatCap: '0', addtionalSleeperCap: '0', slabCode: s.slabCode, regnNo: job.vehicleNo,
    taxBasedOnFinMonth: 'NO', uptoDate: calcDate(upto, !form.dateTime), greenTaxUpto: null, // ponytail: HR/HP never had one; getGreenTaxValidity when a state does
    regnDate: istInput(new Date(v.regnDt)).slice(0, 10), vchClass: v.vhClass, noOfPeriod: Boolean(form.noOfPeriod),
    standingCap: String(v.standCap || 0), extraBaseRate: s.extraBaseRate, extraAdditionalFee: s.extraAdditionalFee,
    testAmount, checkpostModule: MODULE, destinationName: '0', fromState: v.stateCd, convertedVchClass: v.vhClass, floorArea: '0',
  }));
}

/** Vahan details behind the captcha: OCR, a short read or a refusal → fresh captcha (the portal's own retry). */
async function vahan(call, job, readCaptcha, lookup, tries = CAPTCHA_TRIES) {
  const q = { regnNo: job.vehicleNo, stateCd: job.stateCd, urlInsurance: '', checkpostModule: MODULE };
  let last = '';
  for (let tryNo = 1; tryNo <= tries; tryNo += 1) {
    const g = await call(API.REPORT, 'report/gencode', { regnNo: job.vehicleNo });
    if (!g?.imageData) throw portalError(BORDER_TAX_FAILURE.PORTAL_ERROR, 'captcha did not load');
    const image = `data:image/png;base64,${g.imageData}`;
    const token = await readCaptcha(image, CAPTCHA_LEN);
    if (token.length !== CAPTCHA_LEN) { keepMiss(image, token); continue; }
    await lookup?.(); // counted; throws when one more would lock us out
    const v = await call(API.REPORT, 'rpt/VahanDtls', { ...q, token });
    if (v?.status === 'Success') return v;
    keepMiss(image, `rejected-${token}`); // ponytail: any refusal counts as a wrong read — a human labels the dir anyway
    last = String(v?.message || v?.aitpStatusDesc || v?.status || '');
    if (LOCKOUT.test(last)) throw portalError(BORDER_TAX_FAILURE.PORTAL_ERROR, `vahan lockout: ${last.slice(0, 120)}`);
    if (SAME_STATE.test(last)) throw portalError(BORDER_TAX_FAILURE.SAME_STATE, last);
    if (NO_DATA.test(last)) throw portalError(BORDER_TAX_FAILURE.VEHICLE_NOT_FOUND, last);
  }
  throw portalError(BORDER_TAX_FAILURE.CAPTCHA_WRONG, `vahan captcha: ${last.slice(0, 120) || 'no answer'}`);
}

/** Portal tax_to, e.g. "31-Dec-2026 11:59 PM" (IST) → Date; the browser's datepipe reads it the same way. */
const MONTHS = 'JanFebMarAprMayJunJulAugSepOctNovDec';
function fromTaxTo(t) {
  const m = /^(\d{2})-([A-Za-z]{3})-(\d{4}) (\d{2}):(\d{2}) ([AP]M)$/.exec(String(t).trim());
  if (!m) throw portalError(BORDER_TAX_FAILURE.PORTAL_ERROR, `unreadable end date from portal: ${String(t).slice(0, 40)}`);
  const hh = (Number(m[4]) % 12) + (m[6] === 'PM' ? 12 : 0);
  const mo = String(MONTHS.indexOf(m[2]) / 3 + 1).padStart(2, '0');
  return new Date(`${m[3]}-${mo}-${m[1]}T${String(hh).padStart(2, '0')}:${m[5]}:00+05:30`);
}

/** DAYS: our 24h blocks. Any other mode: our start, the portal's end (taxFromDate). */
async function taxWindow(call, j, dateOnly) {
  if (j.taxMode === TAX_MODE.DAYS) return portalWindow(new Date(j.startAt), j.days, dateOnly);
  const { from } = portalWindow(new Date(j.startAt), 1, dateOnly);
  const r = await call(API.TAX, 'taxFromDate', { taxFrom: daysArg(from, dateOnly), stateCd: j.stateCd, payment_mode: j.taxMode, no_of_period: '', checkpostModule: MODULE });
  if (!r?.tax_to) throw portalError(BORDER_TAX_FAILURE.PORTAL_ERROR, `portal set no end date for tax mode ${j.taxMode}`);
  return { from, upto: fromTaxTo(r.tax_to) };
}

/**
 * State screen config, driver rule, slabs, test-amount flag, districts, payment URL — independent admin reads, the
 * same for every driver: kept 10 min per state. Only a well-formed answer is kept.
 */
async function stateSetup(call, stateCd) {
  const hit = setupCache.get(stateCd);
  if (hit && Date.now() - hit.at < SETUP_TTL_MS) return hit.setup;
  const setup = await readSetup(call, stateCd);
  if (setup.form && Array.isArray(setup.slabs) && Array.isArray(setup.districts) && PGI_URL.test(String(setup.pgiUrl))) {
    setupCache.set(stateCd, { at: Date.now(), setup });
  }
  return setup;
}

async function readSetup(call, stateCd) {
  const [form, excl, slabs, state, districts, urls] = await Promise.all([
    call(API.ADMIN, 'showFormAllField', { stateCd, checkpostModule: MODULE }),
    call(API.ADMIN, 'getExclDriverDtls', stateCd),
    call(API.ADMIN, 'taxSlab/getStateWise', { checkpostModule: MODULE, stateCd }),
    call(API.ADMIN, 'getSelectedState', stateCd, { plain: true }),
    call(API.ADMIN, 'getAll/districts', stateCd),
    call(API.ADMIN, 'urlConfigDetails'),
  ]);
  return { form, excl, exDriverCondt: excl.exDriverCondt, slabs, testAmount: state.testAmount, districts, pgiUrl: urls?.urlRequest };
}

/**
 * The district + checkpost the browser would pick (checkpostv4 pickCheckpost): the state's code map (RJ/UK), the
 * district by label (HR/HP/UP: one checkpost each, same code), or the portal's first district.
 */
function pickDistrict(districts, job) {
  const codes = BORDER_TAX_STATES[job.stateCd].portal?.[job.checkpost];
  const d = codes ? districts.find((x) => String(x.rtoCode) === codes[0])
    : job.checkpost ? districts.find((x) => x.rtoName === job.checkpost) : districts[0];
  if (!d) throw portalError(BORDER_TAX_FAILURE.PORTAL_ERROR, `http quote: no district for checkpost ${job.checkpost}`);
  return { code: String(d.rtoCode), name: d.rtoName, checkpost: codes?.[1] ?? String(d.rtoCode) };
}

/**
 * First Vahan validity the portal would refuse (a VALIDITY entry), or null. A missing date counts too.
 * @param {object} v VahanDtls
 * @param {object} form showFormAllField
 * @param {Date} [now]
 */
function lapsedValidity(v, form, now = new Date()) {
  const today = istInput(now).slice(0, 10);
  const lapsed = (x) => x === null || x === undefined || x === '' || istInput(new Date(x)).slice(0, 10) < today;
  return VALIDITY.find((c) => (!c.flag || form?.[c.flag]) && lapsed(v[c.key])) || null;
}

/**
 * Server IP first; once Vahan locks it out, the same quote again through `proxyFetch` (and the proxy for the next 15 min).
 * @param {{ stateCd: string, vehicleNo: string, permitType: string, startAt: Date|string, days: number, distanceKm?: number, taxMode?: string }} job
 * @param {{ readCaptcha: (dataUrl: string, len: number) => Promise<string>, lookup?: () => Promise<void>, fetch?: typeof fetch, proxyFetch?: typeof fetch, log?: (m: string) => void }} deps
 * @returns {Promise<{ from: Date, upto: Date, taxPaise: number, taxList: object[] }>}
 */
async function httpQuote(job, deps) {
  const { proxyFetch, log = () => {} } = deps;
  if (!proxyFetch || Date.now() >= directLockedUntil) {
    try {
      return await quoteVia(job, deps, deps.fetch);
    } catch (e) {
      // portal answers (failureCode set) are final; a lockout or a failed server request (network, HTTP status) → proxy.
      // A quote leaves nothing on the portal, so redoing it is safe.
      const locked = LOCKOUT.test(e.message);
      if (!proxyFetch || (!locked && e.failureCode)) throw e;
      if (locked) directLockedUntil = Date.now() + LOCKOUT_MS;
      log(`http quote: ${locked ? 'server IP locked out by Vahan — proxy for 15 min' : `server fetch failed (${e.message.slice(0, 60)}) — retry via proxy`}`);
    }
  }
  return quoteVia(job, deps, proxyFetch);
}

async function quoteVia(job, { readCaptcha, lookup, log = () => {} }, fetch) {
  const j = { ...job, taxMode: job.taxMode || TAX_MODE.DAYS };
  const { call } = createApi({ fetch });
  const setup = await stateSetup(call, j.stateCd);
  const pending = await call(API.PAYMENT, 'bank/vehicleRegnNoWise/pendingTrans',
    { regnNo: j.vehicleNo, stateCd: j.stateCd, urlInsurance: '', token: '', checkpostModule: MODULE });
  if (pending !== 'success') throw portalError(BORDER_TAX_FAILURE.VEHICLE_PENDING, String(pending).slice(0, 200));
  const dateOnly = !setup.form.dateTime; // UP: whole IST days, through 23:59 of the last one
  const { from, upto } = await taxWindow(call, j, dateOnly); // before the captcha: a date failure costs no Vahan try
  if (!PGI_URL.test(String(setup.pgiUrl))) throw portalError(BORDER_TAX_FAILURE.PORTAL_ERROR, 'http quote: unexpected payment URL');
  const district = pickDistrict(setup.districts, j);
  let v = await vahan(call, j, readCaptcha, lookup);
  log(`http vahan: class ${v.vhClass} ${v.vchCatg} seats ${v.seatCap}`);
  let lapsed = lapsedValidity(v, setup.form);
  // Vahan's insurer feed sometimes answers no insUpto, then a date seconds later (HP d9a072fe/4c44c161 4 Dec: the
  // browser's own lookup got one) → one more lookup, one captcha try. Missing twice is final: a third lookup in the
  // browser was refused 6 of 6 times (Dec) and brings Vahan's lockout closer for every driver
  if (lapsed?.key === 'insUpto' && !v.insUpto) {
    log('http quote: Vahan sent no insurance date — one more lookup');
    v = await vahan(call, j, readCaptcha, lookup, 1);
    lapsed = lapsedValidity(v, setup.form);
    if (lapsed?.key === 'insUpto' && !v.insUpto) throw portalError(BORDER_TAX_FAILURE.INSURANCE_UNVERIFIED, 'http quote: Vahan insUpto missing twice');
  }
  // only the portal's refusal of a real date is final; another missing one (or lapsed insurance / road tax) → the browser
  if (lapsed?.code && v[lapsed.key]) throw portalError(lapsed.code, lapsed.msg);
  if (lapsed) throw portalError(BORDER_TAX_FAILURE.PORTAL_ERROR, `http quote: Vahan ${lapsed.key} ${v[lapsed.key] ? 'lapsed' : 'missing'}`);
  const noOfDays = await call(API.TAX, 'noOfDays', { taxFrom: daysArg(from, dateOnly), tax_to: daysArg(upto, dateOnly), dateAndTime: !dateOnly });
  const paid = await call(API.REPORT, 'report/checkAlreadyPaidTax', { regnNo: j.vehicleNo, stateCd: j.stateCd, purCd: 58,
    checkpostModule: MODULE, taxFrom: paidArg(from, dateOnly), taxUpto: paidArg(upto, dateOnly) });
  if (paid !== 'fail') throw portalError(BORDER_TAX_FAILURE.ALREADY_PAID, 'Tax already paid for this periods.');
  v = { ...v, vchCatg: formCategory(setup.slabs, v, setup.form) }; // also what payBody sends
  const slabs = pickSlabs(setup.slabs, v, setup.form, j);
  if (!slabs.length) throw portalError(BORDER_TAX_FAILURE.NO_TAX_MODE, `http quote: no slab for class ${v.vhClass} seats ${v.seatCap}`);
  const calc = await call(API.TAX, 'tax/fee/CalculationForPayment',
    calcBody(slabs, v, { ...setup, job: j, noOfDays, from, upto }), { plain: true }); // main.js posts this one unencrypted
  // null taxList = the portal's own refusal; its msg is what the browser shows (main.js getTaxCalculation)
  if (!calc?.taxList || !(calc.totalAmount > 0)) {
    const msg = calc?.msg || 'http quote: no amount';
    throw portalError(ZERO_TAX.test(msg) ? BORDER_TAX_FAILURE.ALREADY_PAID : BORDER_TAX_FAILURE.PORTAL_ERROR, msg);
  }
  return { from, upto, taxPaise: Math.round(calc.totalAmount * 100), taxList: calc.taxList, pay: { call, job: j, v, setup, district, calc } };
}

/**
 * Pay Online over HTTP: payBody (shadow-matched on live filings) → submitTaxPaymentDetails1. This mints the payment
 * id, i.e. the pending row on the portal — only after the driver OKs the fare.
 * @param {{ from: Date, upto: Date, pay: object }} quote httpQuote's answer
 * @returns {Promise<{ pgiUrl: string, response: string, paymentId: string, amount: string }>}
 */
async function httpPay({ from, upto, pay: { call, job, v, setup, district, calc } }) {
  const body = payBody({ job, v, excl: setup.excl, form: setup.form, slabs: setup.slabs, district, calc, testAmount: setup.testAmount, from, upto });
  const res = await call(API.PAYMENT, 'submitTaxPaymentDetails1', body);
  if (!res?.response || !res.paymentId) throw portalError(BORDER_TAX_FAILURE.PORTAL_ERROR, 'Pay Online answered no payment id');
  // the driver OK'd calc's amount: a different one at the bank must not reach the QR
  if (Number(res.amount) !== Number(calc.totalAmount)) throw portalError(BORDER_TAX_FAILURE.PORTAL_ERROR, `Pay Online amount ${res.amount} ≠ quote ${calc.totalAmount}`);
  return { pgiUrl: setup.pgiUrl, response: String(res.response), paymentId: String(res.paymentId), amount: String(res.amount) };
}

module.exports = { httpQuote, httpPay, formCategory, pickSlabs, calcBody, fromTaxTo, pickDistrict, lapsedValidity, clearSetupCache: () => setupCache.clear() };
