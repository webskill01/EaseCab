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
let directLockedUntil = 0; // ponytail: per process (the worker is one); share via Redis if filings ever run in several

const code = (x) => String(x && typeof x === 'object' ? x.code : x);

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
async function vahan(call, job, readCaptcha) {
  const q = { regnNo: job.vehicleNo, stateCd: job.stateCd, urlInsurance: '', checkpostModule: MODULE };
  let last = '';
  for (let tryNo = 1; tryNo <= CAPTCHA_TRIES; tryNo += 1) {
    const g = await call(API.REPORT, 'report/gencode', { regnNo: job.vehicleNo });
    if (!g?.imageData) throw portalError(BORDER_TAX_FAILURE.PORTAL_ERROR, 'captcha did not load');
    const token = await readCaptcha(`data:image/png;base64,${g.imageData}`, CAPTCHA_LEN);
    if (token.length !== CAPTCHA_LEN) continue;
    const v = await call(API.REPORT, 'rpt/VahanDtls', { ...q, token });
    if (v?.status === 'Success') return v;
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

/** State screen config, driver rule, slabs and test-amount flag — four independent admin reads. */
async function stateSetup(call, stateCd) {
  const [form, excl, slabs, state] = await Promise.all([
    call(API.ADMIN, 'showFormAllField', { stateCd, checkpostModule: MODULE }),
    call(API.ADMIN, 'getExclDriverDtls', stateCd),
    call(API.ADMIN, 'taxSlab/getStateWise', { checkpostModule: MODULE, stateCd }),
    call(API.ADMIN, 'getSelectedState', stateCd, { plain: true }),
  ]);
  return { form, exDriverCondt: excl.exDriverCondt, slabs, testAmount: state.testAmount };
}

/**
 * Server IP first; once Vahan locks it out, the same quote again through `proxyFetch` (and the proxy for the next 15 min).
 * @param {{ stateCd: string, vehicleNo: string, permitType: string, startAt: Date|string, days: number, distanceKm?: number, taxMode?: string }} job
 * @param {{ readCaptcha: (dataUrl: string, len: number) => Promise<string>, fetch?: typeof fetch, proxyFetch?: typeof fetch, log?: (m: string) => void }} deps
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

async function quoteVia(job, { readCaptcha, log = () => {} }, fetch) {
  const j = { ...job, taxMode: job.taxMode || TAX_MODE.DAYS };
  const { call } = createApi({ fetch });
  const setup = await stateSetup(call, j.stateCd);
  const pending = await call(API.PAYMENT, 'bank/vehicleRegnNoWise/pendingTrans',
    { regnNo: j.vehicleNo, stateCd: j.stateCd, urlInsurance: '', token: '', checkpostModule: MODULE });
  if (pending !== 'success') throw portalError(BORDER_TAX_FAILURE.VEHICLE_PENDING, String(pending).slice(0, 200));
  const dateOnly = !setup.form.dateTime; // UP: whole IST days, through 23:59 of the last one
  const { from, upto } = await taxWindow(call, j, dateOnly); // before the captcha: a date failure costs no Vahan try
  const v = await vahan(call, j, readCaptcha);
  log(`http vahan: class ${v.vhClass} ${v.vchCatg} seats ${v.seatCap}`);
  const noOfDays = await call(API.TAX, 'noOfDays', { taxFrom: daysArg(from, dateOnly), tax_to: daysArg(upto, dateOnly), dateAndTime: !dateOnly });
  const paid = await call(API.REPORT, 'report/checkAlreadyPaidTax', { regnNo: j.vehicleNo, stateCd: j.stateCd, purCd: 58,
    checkpostModule: MODULE, taxFrom: paidArg(from, dateOnly), taxUpto: paidArg(upto, dateOnly) });
  if (paid !== 'fail') throw portalError(BORDER_TAX_FAILURE.ALREADY_PAID, 'Tax already paid for this periods.');
  const slabs = pickSlabs(setup.slabs, v, setup.form, j);
  if (!slabs.length) throw portalError(BORDER_TAX_FAILURE.NO_TAX_MODE, `http quote: no slab for class ${v.vhClass} seats ${v.seatCap}`);
  const calc = await call(API.TAX, 'tax/fee/CalculationForPayment',
    calcBody(slabs, v, { ...setup, job: j, noOfDays, from, upto }), { plain: true }); // main.js posts this one unencrypted
  // null taxList = the portal's own refusal; its msg is what the browser shows (main.js getTaxCalculation)
  if (!calc?.taxList || !(calc.totalAmount > 0)) throw portalError(BORDER_TAX_FAILURE.PORTAL_ERROR, calc?.msg || 'http quote: no amount');
  return { from, upto, taxPaise: Math.round(calc.totalAmount * 100), taxList: calc.taxList };
}

module.exports = { httpQuote, pickSlabs, calcBody, fromTaxTo };
