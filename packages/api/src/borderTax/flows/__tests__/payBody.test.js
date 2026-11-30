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
