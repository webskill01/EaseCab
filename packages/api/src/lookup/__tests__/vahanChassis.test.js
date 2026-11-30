'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { parseTaxResult } = require('../vahanChassis');

const fx = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');

test('match: regn date + tax upto present', () => {
  const r = parseTaxResult(fx('vahan-tax-ok.xml'));
  assert.strictEqual(r.match, true);
  assert.match(r.taxUpto, /^\d{4}-\d{2}-\d{2}$/);
});

test('mismatch: no regn date in reply', () => {
  assert.strictEqual(parseTaxResult(fx('vahan-tax-mismatch.xml')).match, false);
});
