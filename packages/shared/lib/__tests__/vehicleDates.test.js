'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { epochToIsoDate, istToday, daysLeft, docTone } = require('../vehicleDates');

test('epochToIsoDate: Checkpost IST-midnight epochs map to the IST calendar day', () => {
  assert.strictEqual(epochToIsoDate(1798396200000), '2026-12-28'); // insUpto sample
  assert.strictEqual(epochToIsoDate(1795545000000), '2026-11-25'); // permitAuthValidity sample
  assert.strictEqual(epochToIsoDate(null), null);
  assert.strictEqual(epochToIsoDate(0), null);
});

test('istToday: 20:00 UTC is already the next day in IST', () => {
  assert.strictEqual(istToday(new Date('2026-11-29T20:00:00Z')), '2026-11-30');
  assert.strictEqual(istToday(new Date('2026-11-29T18:00:00Z')), '2026-11-29');
});

test('daysLeft: whole IST days, negative once expired', () => {
  const now = new Date('2026-11-29T05:00:00Z');
  assert.strictEqual(daysLeft('2026-11-29', now), 0);
  assert.strictEqual(daysLeft('2026-12-29', now), 30);
  assert.strictEqual(daysLeft('2026-11-26', now), -3);
  assert.strictEqual(daysLeft(null, now), null);
});

test('docTone: red expired, amber within 30, green beyond, unknown null', () => {
  assert.strictEqual(docTone(-1), 'red');
  assert.strictEqual(docTone(0), 'amber');
  assert.strictEqual(docTone(30), 'amber');
  assert.strictEqual(docTone(31), 'green');
  assert.strictEqual(docTone(null), 'unknown');
});
