'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { formCategory, pickSlabs, calcBody } = require('../httpQuote');

// Slab rows shaped like taxSlab/getStateWise (HP class-71 set, read live 30 Nov); codes as the portal has them
const PUR = { 99: { code: 99, descr: 'Service/User Charge', slNo: 7 }, 60: { code: 60, descr: 'Cess', slNo: 11 }, 105: { code: 105, descr: 'Special Road Tax', slNo: 40 } };
const slab = (slabCode, pur, { fuel = '99', permit = 35, lo = 1, hi = 4, flag = '1005', cls = 71, mode = 1 } = {}) => ({
  slabCode, vehicleClass: { code: cls }, vehicleType: { code: 1 }, serviceType: { code: '0' }, permitType: { code: permit },
  vehicleCategory: { code: 'LPV' }, taxMode: { code: mode }, fuelType: fuel, lowerRange: lo, upperRange: hi, mandatoryFlag: flag,
  taxPurCd: PUR[pur], baseRate: '200', minDays: 0, maxDays: 0, taxPercentage: 0, extraWeight: 0, feeExtraWeight: 0, taxRateGivenIn: 1,
});
const HP_SLABS = [
  slab(13107, 105, { fuel: '4' }), slab(13116, 105, { fuel: '13' }), // electric / ethanol twins
  slab(13125, 105), slab(13126, 99, { flag: '1001' }), slab(13127, 60, { flag: '1009' }),
  slab(13128, 105, { permit: 102 }), // other permit
  slab(13197, 105, { lo: 5, hi: 17 }), // 5+ seats, i.e. no driver deduction
  slab(13152, 105, { mode: 5 }), // quarterly
];
const FORM = { serviceType: true, permitType: true, vehicleCategory: true, fuel: true, noOfPeriod: true, dateTime: true };
const CAR = { vhClass: 71, classType: 1, vchCatg: 'LPV', fuel: 3, seatCap: 5, sleeperCap: 0, standCap: 0, ldWt: 1500, unldWt: 1050, regnDt: 1653935400000, stateCd: 'PB' };
const HP_JOB = { stateCd: 'HP', permitType: '35', taxMode: '1', days: 1, vehicleNo: 'PB01AA0001' };

test('pickSlabs HP: permit 35, seats − driver (5 → 1–4), "others" fuel for petrol/CNG, DAYS only', () => {
  assert.deepStrictEqual(pickSlabs(HP_SLABS, CAR, FORM, HP_JOB).map((s) => s.slabCode), [13125, 13126, 13127]);
});

test('pickSlabs HP: an electric car takes its own fuel slabs', () => {
  assert.deepStrictEqual(pickSlabs(HP_SLABS, { ...CAR, fuel: 4 }, FORM, HP_JOB).map((s) => s.slabCode), [13107]);
});

test('pickSlabs HR: no driver deduction, fuel ignored when the screen has no fuel field', () => {
  const hr = [slab(1, 105, { permit: 0, fuel: null }), slab(6196, 105, { permit: 0, fuel: null, lo: 4, hi: 12 })];
  const got = pickSlabs(hr, CAR, { ...FORM, fuel: false }, { ...HP_JOB, stateCd: 'HR', permitType: '0' });
  assert.deepStrictEqual(got.map((s) => s.slabCode), [6196]);
});

test('formCategory: Vahan LPV on a class the state lists only as MPV → MPV, and its slab is found', () => {
  const mpv = { ...slab(6201, 105, { permit: 0, cls: 70, lo: 7, hi: 17 }), vehicleCategory: { code: 'MPV' } };
  const van = { ...CAR, vhClass: 70, seatCap: 13 };
  const form = { ...FORM, fuel: false };
  const job = { ...HP_JOB, stateCd: 'HR', permitType: '0' };
  const vchCatg = formCategory([mpv, ...HP_SLABS], van, form);
  assert.strictEqual(vchCatg, 'MPV');
  assert.deepStrictEqual(pickSlabs([mpv], { ...van, vchCatg }, form, job).map((s) => s.slabCode), [6201]);
  // no guessing: two other categories offered, or no category field on the screen → Vahan's stays
  assert.strictEqual(formCategory([mpv, { ...mpv, vehicleCategory: { code: 'HPV' } }], van, form), 'LPV');
  assert.strictEqual(formCategory([mpv], van, { ...form, vehicleCategory: false }), 'LPV');
  assert.strictEqual(formCategory(HP_SLABS, CAR, FORM), 'LPV');
});

test('calcBody: rows in purCdSlNo order (portal sorts), IST dates, vehicle numbers from Vahan', () => {
  const slabs = pickSlabs(HP_SLABS, CAR, FORM, HP_JOB);
  const body = calcBody(slabs, CAR, {
    job: HP_JOB, form: FORM, exDriverCondt: '1', testAmount: '1', noOfDays: 1,
    from: new Date('2026-12-01T22:00:00+05:30'), upto: new Date('2026-12-02T21:59:00+05:30'),
  });
  assert.deepStrictEqual(body.map((r) => r.slabCode), [13126, 13127, 13125]);
  assert.deepStrictEqual(
    (({ fromDate, uptoDate, regnDate, seatCap, distanceTravel, noOfPeriod, exDriverCondt, fromState, purCdSlNo }) => (
      { fromDate, uptoDate, regnDate, seatCap, distanceTravel, noOfPeriod, exDriverCondt, fromState, purCdSlNo }))(body[0]),
    { fromDate: '2026-12-01T22:00:00+0530', uptoDate: '2026-12-02T21:59:00+0530', regnDate: '2022-05-31', seatCap: 5,
      distanceTravel: '0', noOfPeriod: true, exDriverCondt: '1', fromState: 'PB', purCdSlNo: 7 },
  );
});

test('UP (date-only screen): AITP + AC slab, bare dates in the calc body', () => {
  const up = [slab(13776, 105, { permit: 103, fuel: null, lo: 3, hi: 12 }), slab(13777, 105, { permit: 103, fuel: null, lo: 3, hi: 12 })];
  up[0].serviceType = { code: '1' }; // ordinary
  up[1].serviceType = { code: '5' }; // AC — BORDER_TAX_STATES.UP
  const job = { ...HP_JOB, stateCd: 'UP', permitType: '103' };
  const form = { serviceType: true, permitType: true, vehicleCategory: true, dateTime: false };
  const slabs = pickSlabs(up, CAR, form, job);
  assert.deepStrictEqual(slabs.map((s) => s.slabCode), [13777]);
  const [row] = calcBody(slabs, CAR, { job, form, exDriverCondt: '0', testAmount: '1', noOfDays: 1,
    from: new Date('2026-12-01T00:00:00+05:30'), upto: new Date('2026-12-01T23:59:00+05:30') });
  assert.deepStrictEqual([row.fromDate, row.uptoDate], ['2026-12-01', '2026-12-01']);
});

test('fromTaxTo: portal "dd-MMM-yyyy hh:mm AM/PM" is IST', () => {
  const { fromTaxTo } = require('../httpQuote');
  assert.strictEqual(fromTaxTo('31-Dec-2026 11:59 PM').toISOString(), '2026-12-31T18:29:00.000Z');
  assert.strictEqual(fromTaxTo('02-Jan-2027 12:00 AM').toISOString(), '2027-01-01T18:30:00.000Z');
});

test('httpQuote: a failed server request retries via proxy; a portal answer does not', async () => {
  const { httpQuote } = require('../httpQuote');
  const job = { stateCd: 'HR', vehicleNo: 'PB01AA0002', permitType: '0', startAt: new Date('2026-12-01T10:00:00+05:30'), days: 1 };
  const proxyFetch = async () => { throw new Error('proxy reached'); };
  const down = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(httpQuote(job, { readCaptcha: async () => '', fetch: down, proxyFetch }), /proxy reached/);
  const pending = async (url) => ({ ok: true, text: async () => JSON.stringify(url.endsWith('pendingTrans') ? 'pending' : {}) });
  await assert.rejects(httpQuote(job, { readCaptcha: async () => '', fetch: pending, proxyFetch }), (e) => e.failureCode === 'vehicle_pending');
});

// keep last: a lockout makes this process skip the server IP for 15 min
test('httpQuote: Vahan lockout on the server IP → same quote again via proxyFetch, server IP skipped after', async () => {
  const { httpQuote } = require('../httpQuote');
  // ponytail: only the lockout path — the full quote is covered by replaying real captures
  let direct = 0;
  const lockedFetch = async (url) => {
    direct += 1;
    if (url.endsWith('report/gencode')) return { ok: true, text: async () => JSON.stringify({ imageData: 'x' }) };
    if (url.endsWith('rpt/VahanDtls')) return { ok: true, text: async () => JSON.stringify({ status: 'Fail', message: 'You have reached maximum number of attempts. Please try after 15 minutes.' }) };
    if (url.endsWith('pendingTrans')) return { ok: true, text: async () => JSON.stringify('success') };
    if (url.endsWith('getExclDriverDtls')) return { ok: true, text: async () => JSON.stringify({ exDriverCondt: '0' }) };
    if (url.endsWith('getSelectedState')) return { ok: true, text: async () => JSON.stringify({ testAmount: '0' }) };
    if (url.endsWith('noOfDays')) return { ok: true, text: async () => '1' };
    if (url.endsWith('getAll/districts')) return { ok: true, text: async () => JSON.stringify([{ rtoCode: '1', rtoName: 'AMBALA' }]) };
    if (url.endsWith('urlConfigDetails')) return { ok: true, text: async () => JSON.stringify({ urlRequest: 'https://vahan.parivahan.gov.in/eTransPgi/vahanPGIWebService' }) };
    return { ok: true, text: async () => JSON.stringify(url.endsWith('getStateWise') ? [] : { dateTime: true }) };
  };
  const seen = [];
  const proxyFetch = async (url) => { seen.push(url); throw new Error('proxy reached'); };
  const job = { stateCd: 'HR', vehicleNo: 'PB01AA0001', permitType: '0', startAt: new Date('2026-12-01T10:00:00+05:30'), days: 1 };
  const deps = { readCaptcha: async () => 'ABCDEF', fetch: lockedFetch, proxyFetch };
  await assert.rejects(httpQuote(job, deps), /proxy reached/);
  const before = direct;
  await assert.rejects(httpQuote(job, deps), /proxy reached/); // straight to the proxy now
  assert.strictEqual(direct, before);
});
