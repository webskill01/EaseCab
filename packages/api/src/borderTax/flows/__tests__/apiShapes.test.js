'use strict';

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const { decryptBody, shape } = require('../apiShapes');

const cbc = (key, iv, s) => { const c = crypto.createCipheriv('aes-256-cbc', key, iv); return Buffer.concat([c.update(s), c.final()]); };

// checkpostv4 main.js encryptors, ported: reportEncrypt (CryptoJS passphrase), paymentEncrypt, and the server's payment answer
function passEncrypt(obj, pass) {
  const salt = crypto.randomBytes(8);
  let d = Buffer.alloc(0);
  let prev = Buffer.alloc(0);
  while (d.length < 48) { prev = crypto.createHash('md5').update(Buffer.concat([prev, Buffer.from(pass), salt])).digest(); d = Buffer.concat([d, prev]); }
  return Buffer.concat([Buffer.from('Salted__'), salt, cbc(d.subarray(0, 32), d.subarray(32, 48), JSON.stringify(obj))]).toString('base64');
}
function paymentRequest(obj) {
  const iv = crypto.randomBytes(16);
  return Buffer.concat([iv, cbc(crypto.createHash('sha256').update('payment-checkpost-req').digest(), iv, JSON.stringify(obj))]).toString('base64');
}
function paymentResponse(obj) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(16);
  const key = crypto.pbkdf2Sync('payment-checkpost-res', salt, 65536, 32, 'sha256');
  return Buffer.concat([salt, iv, cbc(key, iv, JSON.stringify(obj))]).toString('base64');
}

test('decryptBody: each checkpostv4 cipher round-trips; unknown base → null', () => {
  const body = { regnNo: 'HR26AB1234', stateCd: 'HR' };
  assert.deepStrictEqual(decryptBody('checkpostReport/reportServiceApi', passEncrypt(body, 'ewosdlksdiwoerksdjdh'), false), body);
  assert.deepStrictEqual(decryptBody('checkpostTaxCalculation/TaxCalcServiceApi', passEncrypt(body, 'tax-calculation-checkpost-res'), true), body);
  assert.deepStrictEqual(decryptBody('checkpostPayment/paymentApi', paymentRequest(body), false), body);
  assert.deepStrictEqual(decryptBody('checkpostPayment/paymentApi', paymentResponse(body), true), body);
  assert.deepStrictEqual(decryptBody('checkpostPayment/paymentApi', '{"status":"ok"}', true), { status: 'ok' }); // plain answer
  assert.strictEqual(decryptBody('other/api', 'x', false), null);
});

test('shape: no vehicle no., name, mobile or amount-sized number survives; codes and formats do', () => {
  const s = JSON.stringify(shape({
    regnNo: 'HR26AB1234', ownerName: 'Ram Kumar', mobileNo: 9876543210, stateCd: 'HR', permit: '35',
    taxFrom: '2026-11-30T20:30', amount: 100, paid: true, rows: [{ chassis: 'MA3EWDE1S00123456' }, { chassis: 'X' }],
  }));
  for (const pii of ['HR26AB1234', 'Ram', '9876543210', 'MA3EWDE1S00123456']) assert.ok(!s.includes(pii), pii);
  assert.match(s, /"stateCd":"HR".*"permit":"35".*"taxFrom":"9999-99-99a99:99".*"amount":100.*"rows":\["2x",\{"chassis":"aa9aaaa9a99999999"\}\]/);
  assert.match(s, /"mobileNo":"N10"/);
  assert.strictEqual(shape({ imageData: 'x'.repeat(5000) }).imageData, '<str 5000>'); // captcha image: length only
});
