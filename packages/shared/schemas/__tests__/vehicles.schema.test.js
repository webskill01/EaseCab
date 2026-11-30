'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { vehicleAddSchema, vehicleAlertsSchema, normaliseRegnNo } = require('../vehicles.schema');

test('normaliseRegnNo strips spaces/dashes and uppercases', () => {
  assert.strictEqual(normaliseRegnNo(' pb-01 c 9079 '), 'PB01C9079');
});

test('vehicleAddSchema accepts state series and BH series', () => {
  assert.ok(vehicleAddSchema.safeParse({ regnNo: 'PB 01 C 9079', chassis5: '20897' }).success);
  assert.ok(vehicleAddSchema.safeParse({ regnNo: '22BH1234AB', chassis5: 'a1b2c' }).success);
  assert.strictEqual(vehicleAddSchema.parse({ regnNo: 'hr26dq5551', chassis5: 'ab12c' }).chassis5, 'AB12C');
});

test('vehicleAddSchema rejects junk', () => {
  assert.ok(!vehicleAddSchema.safeParse({ regnNo: 'HELLO', chassis5: '12345' }).success);
  assert.ok(!vehicleAddSchema.safeParse({ regnNo: 'PB01C9079', chassis5: '1234' }).success);
});

test('vehicleAlertsSchema: known doc, subset of reminder days', () => {
  assert.ok(vehicleAlertsSchema.safeParse({ doc: 'ins', on: true, days: [30, 7, 0] }).success);
  assert.ok(!vehicleAlertsSchema.safeParse({ doc: 'ins', on: true, days: [5] }).success);
  assert.ok(!vehicleAlertsSchema.safeParse({ doc: 'xyz', on: true, days: [] }).success);
});

const { vehicleCreateSchema, vehicleToolsSchema, challanNodeSchema, isPendingChallan } = require('../../index');

test('create: ticks default on, at least one tool', () => {
  assert.deepStrictEqual(vehicleCreateSchema.parse({ regnNo: 'pb01c9079', chassis5: '20897' }), { regnNo: 'PB01C9079', chassis5: '20897', papers: true, challan: true });
  assert.strictEqual(vehicleCreateSchema.safeParse({ regnNo: 'PB01C9079', chassis5: '20897', papers: false, challan: false }).success, false);
});

test('tools: needs one key, strict', () => {
  assert.strictEqual(vehicleToolsSchema.safeParse({}).success, false);
  assert.strictEqual(vehicleToolsSchema.safeParse({ challan: false }).success, true);
  assert.strictEqual(vehicleToolsSchema.safeParse({ challan: true, x: 1 }).success, false);
});

test('node body: regn date ISO, skip list capped', () => {
  assert.strictEqual(challanNodeSchema.safeParse({ regnNo: 'PB01C9079', regnDate: '2022-05-31' }).success, true);
  assert.strictEqual(challanNodeSchema.safeParse({ regnNo: 'PB01C9079', regnDate: '31-05-2022' }).success, false);
  assert.deepStrictEqual(challanNodeSchema.parse({ regnNo: 'PB01C9079', regnDate: '2022-05-31' }).skipPhotos, []);
});

test('isPendingChallan', () => {
  assert.strictEqual(isPendingChallan('Pending'), true);
  assert.strictEqual(isPendingChallan('Pending at Virtual Court'), true);
  assert.strictEqual(isPendingChallan('Disposed'), false);
});
