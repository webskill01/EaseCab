'use strict';

/**
 * Pay Online body (paymentApi submitTaxPaymentDetails1) — what the portal's own component sends, field for field.
 * Mapped from the HR capture on PB01C9079 (30 Nov) + masked live HR/UP shapes. Not sent by anything yet:
 * apiShapes' shadow check compares it with every real filing's request first (log-only).
 * Unlisted form fields go as the portal's own defaults ('0', '', null) — those it never fills for a cab.
 */
const { BORDER_TAX_STATES, TAX_MODE } = require('@easecab/shared');
const { istInput } = require('./checkpostv4');

const MODULE = 'NON NCR';
const code = (x) => String(x && typeof x === 'object' ? x.code : x);
// "YYYY-MM-DD HH:mm:ss" IST; date-only screens (UP) send midnight for both � main.js getDateAndDateTimeToString (UP b607734f, 3 Dec)
const dt = (d, dateOnly) => (dateOnly ? `${istInput(d).slice(0, 10)} 00:00:00` : `${istInput(d).replace('T', ' ')}:00`);
const day = (ms) => (ms === null || ms === undefined ? null : `${istInput(new Date(ms)).slice(0, 10)} 00:00:00`); // Vahan dates = IST midnights
const ZEROS = (keys) => Object.fromEntries(keys.split(' ').map((k) => [k, '0']));

/**
 * @param {object} ctx
 * @param {{ stateCd: string, permitType: string, taxMode?: string, distanceKm?: number }} ctx.job
 * @param {object} ctx.v VahanDtls
 * @param {{ rtoPayOnline: string }} ctx.excl getExclDriverDtls
 * @param {{ permitNo?: boolean, tempVehicleAllowed?: boolean, dateTime?: boolean }} ctx.form showFormAllField
 * @param {object[]} ctx.slabs taxSlab/getStateWise
 * @param {{ code: string, name: string, checkpost: string }} ctx.district rtoCode / rtoName / checkpost code
 * @param {{ totalAmount: number, taxList: object[] }} ctx.calc CalculationForPayment answer
 * @param {string} ctx.testAmount getSelectedState
 * @param {Date} ctx.from @param {Date} ctx.upto @param {Date} [ctx.now]
 */
function payBody({ job, v, excl, form, slabs, district, calc, testAmount, from, upto, now = new Date() }) {
  const st = BORDER_TAX_STATES[job.stateCd];
  const taxMode = job.taxMode || TAX_MODE.DAYS;
  // main.js: first slab of the class + tax mode, in list order (HR/UP/PB 58 MV Tax, HP 105 Special Road Tax)
  const head = slabs.find((s) => code(s.vehicleClass) === code(v.vhClass) && code(s.taxMode) === taxMode);
  return {
    stateCd: job.stateCd, rtoCode: district.code, rtoCodePayment: district.code, rtoName: district.name,
    paymentId: 'NA', purCdDto: head.taxPurCd.code, regnNo: v.regnNo, ownerName: v.ownerNameTemp, mobileNo: v.mobileNoTemp, // *Temp = full values; plain = masked for display
    fromDate: dt(from, !form.dateTime), uptoDate: dt(upto, !form.dateTime), amount: calc.totalAmount, opDt: '', fees: '0', fine: '0',
    checkpostModule: MODULE, vehicleCategory: v.vchCatg, taxModeDto: taxMode,
    vchTypeDto: v.classType, vchClass: v.vhClass, convertedVchClass: '',
    ...ZEROS('heightAmt widthAmt lengthAmt creditAmt debitAmt frontAmt'),
    userId: '', active: true, testAmount, chassisNo: v.chasiNo, serviceType: st.serviceType,
    distanceTravelled: job.distanceKm ? String(job.distanceKm) : '0', seatingCap: v.seatCap,
    rcptDate: `${istInput(now)}:${String(now.getSeconds()).padStart(2, '0')}+0530`,
    vchUlWt: v.unldWt, vchWt: v.ldWt, fromState: v.stateCd, permitType: String(job.permitType), permitCategory: '',
    sleeperCap: v.sleeperCap, ownerType: '', makerStatus: '', bankCode: 'ONLINE', paymentMode: 'I',
    checkpostName: district.checkpost, issuingAuthority: '', permitValidity: day(v.permitUpto), basePermitValidity: day(v.permitUptoDate),
    permitNo: form.permitNo ? v.permitNo : '0', insValidity: day(v.insUpto), fitnessValidity: day(v.fitValid), puccValidity: day(v.puccValidity),
    permitAuthNo: '0', permitAuthValidity: null, greenTaxUpto: null, cessUpto: null, entryExitStatus: 'NO',
    ...ZEROS('uptoDateString fromDateString destinationName'),
    vehRegnDate: istInput(new Date(v.regnDt)).slice(0, 10), stateName: st.name.toUpperCase(),
    dlNumber: '0', driverName: '0', dlValidity: 'null',
    ...ZEROS('route ordinarySeats pushbackSeats permit floorArea cubicCap registrationType saleAmount goodsDescription'),
    tipperBody: 'NA', roadTaxValidity: day(v.taxValidity), fuel: v.fuel,
    ...ZEROS('boarderEnteringName checkpostDescr permitTypeName servicetypeName taxModeName vehicleTypeName vehicleClassName'),
    rtoOnlinePay: excl.rtoPayOnline, tempVehicleAllowed: Boolean(form.tempVehicleAllowed),
    ...ZEROS('standingCap grossCombWt noOfWheelers projectName projectAddress'),
    vehicleFileProcess: false, acfitted: 'N', permitFrom: null, status: 'S', eduBus: false, taxList: calc.taxList,
  };
}

/** Names of the fields where two bodies differ (either side missing counts); rcptDate is a clock, never compared. */
function diffNames(ours, sent) {
  const keys = new Set([...Object.keys(ours), ...Object.keys(sent)]);
  keys.delete('rcptDate');
  return [...keys].filter((k) => JSON.stringify(ours[k]) !== JSON.stringify(sent[k]));
}

module.exports = { payBody, diffNames };
