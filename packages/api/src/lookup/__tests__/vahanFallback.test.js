'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { createVahanFallback, isVahanOnly } = require('../vahanFallback');
const { parseValidity } = require('../puc');

const chassis = (r) => ({ check: async () => r });
const OK_TAX = { match: true, regnDate: '2021-06-21', taxUpto: '2027-03-31', fitUpto: null };
const quiet = { error() {} };

test('isVahanOnly: CH plates only', () => {
  assert.strictEqual(isVahanOnly('CH01CE7100'), true);
  assert.strictEqual(isVahanOnly('PB01C9079'), false);
});

test('tax + PUC read → ok, vahan_tax source, unknown dates left out', async () => {
  const fb = createVahanFallback({ chassis: chassis(OK_TAX), puc: { validity: async () => '2027-01-31' }, logger: quiet });
  const r = await fb.lookup('CH01CE7100', 'AB123');
  assert.deepStrictEqual(r, { status: 'ok', source: 'vahan_tax', dates: { tax: '2027-03-31', puc: '2027-01-31' }, regnDate: '2021-06-21', category: null });
});

test('PUC portal throws → still ok with tax, no puc key', async () => {
  const fb = createVahanFallback({ chassis: chassis(OK_TAX), puc: { validity: async () => { throw new Error('fetch failed'); } }, logger: quiet });
  const r = await fb.lookup('CH01CE7100', 'AB123');
  assert.deepStrictEqual(r.dates, { tax: '2027-03-31' });
});

test('no stored chassis5 / mismatch → blocked; unknown regn → not_found', async () => {
  const puc = { validity: async () => assert.fail('no PUC call') };
  assert.strictEqual((await createVahanFallback({ chassis: chassis(OK_TAX), puc }).lookup('CH01CE7100', null)).status, 'blocked');
  assert.strictEqual((await createVahanFallback({ chassis: chassis({ match: false }), puc }).lookup('CH01CE7100', 'AB123')).status, 'blocked');
  assert.strictEqual((await createVahanFallback({ chassis: chassis({ match: false, notFound: true }), puc }).lookup('CH01CE7100', 'AB123')).status, 'not_found');
});

test('PUC print page → ISO validity date', () => {
  assert.strictEqual(parseValidity('<td>Validity upto</td><td> : 31/01/2027</td>'), '2027-01-31');
  assert.strictEqual(parseValidity('<p>no certificate</p>'), null);
});
