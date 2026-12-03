'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { shadowPay } = require('../apiShapes');

// HR 1 day ₹100 Pay Online captured on the owner's car (30 Nov), owner/vehicle fields swapped for dummies
const FIX = require('./fixtures/payBody-HR.json');
const JOB = { stateCd: 'HR', vehicleNo: 'PB01XX1234', permitType: '0', checkpost: 'AMBALA', startAt: '2026-12-02T00:00:00+05:30', days: 1, distanceKm: 70 };
const { submitTaxPaymentDetails1: pay, ...seen } = FIX;

test('payBody: the HR filing\'s own answers rebuild exactly what the browser sent (rcptDate aside)', () => {
  assert.deepStrictEqual(shadowPay(seen, JOB, pay.req), []);
});

test('shadowPay: names the differing fields, never values', () => {
  const sent = { ...pay.req, amount: 101, rtoName: 'KARNAL', extra: 'x' };
  assert.deepStrictEqual(shadowPay(seen, JOB, sent).sort(), ['amount', 'extra', 'rtoName']);
});

test('payBody: purCdDto = first slab of class + tax mode; permitValidity = Vahan permitUpto (HP b0e6f8c5, 1 Dec)', () => {
  const { payBody } = require('../payBody');
  const srt = { vehicleClass: { code: 71 }, taxMode: { code: '1' }, taxPurCd: { code: 105 } };
  const other = { vehicleClass: { code: 72 }, taxMode: { code: '1' }, taxPurCd: { code: 99 } };
  const body = payBody({
    job: { ...JOB, stateCd: 'HP', permitType: '35' }, v: { ...seen['rpt/VahanDtls'].res, permitUpto: 1909765800000 },
    excl: {}, form: {}, slabs: [other, srt], district: {}, calc: { taxList: [] }, from: new Date(), upto: new Date(),
  });
  assert.strictEqual(body.purCdDto, 105);
  assert.strictEqual(body.permitValidity, '2030-07-09 00:00:00');
});

test('payBody: date-only screen (UP) sends midnight for both dates, as main.js does (UP b607734f, 3 Dec)', () => {
  const { payBody } = require('../payBody');
  const slab = { vehicleClass: { code: seen['rpt/VahanDtls'].res.vhClass }, taxMode: { code: '1' }, taxPurCd: { code: 58 } };
  const args = { job: { ...JOB, stateCd: 'UP' }, v: seen['rpt/VahanDtls'].res, excl: {}, slabs: [slab], district: {}, calc: { taxList: [] },
    from: new Date('2026-12-03T00:00:00+05:30'), upto: new Date('2026-12-03T23:59:00+05:30') };
  const up = payBody({ ...args, form: {} });
  assert.deepStrictEqual([up.fromDate, up.uptoDate], ['2026-12-03 00:00:00', '2026-12-03 00:00:00']);
  assert.strictEqual(payBody({ ...args, form: { dateTime: true } }).uptoDate, '2026-12-03 23:59:00');
});
