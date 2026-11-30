'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const { encrypt, decrypt, REQ_KEY, RES_KEY } = require('../checkpostCipher');

test('round trip with both keys', () => {
  for (const key of [REQ_KEY, RES_KEY]) assert.deepStrictEqual(decrypt(encrypt({ regnNo: 'PB01C9079' }, key), key), { regnNo: 'PB01C9079' });
});

test('output is OpenSSL salted format (CryptoJS passphrase mode)', () => {
  const raw = Buffer.from(encrypt({ a: 1 }, REQ_KEY), 'base64');
  assert.strictEqual(raw.subarray(0, 8).toString(), 'Salted__');
  assert.strictEqual(raw.length % 16, 0);
});

test('decrypts a fixed known vector (salt 0102030405060708)', () => {
  // vector built once with the same EVP_BytesToKey derivation as CryptoJS
  const salt = Buffer.from('0102030405060708', 'hex');
  let d = Buffer.alloc(0); let prev = Buffer.alloc(0);
  while (d.length < 48) { prev = crypto.createHash('md5').update(Buffer.concat([prev, Buffer.from(REQ_KEY), salt])).digest(); d = Buffer.concat([d, prev]); }
  const c = crypto.createCipheriv('aes-256-cbc', d.subarray(0, 32), d.subarray(32, 48));
  const b64 = Buffer.concat([Buffer.from('Salted__'), salt, c.update('{"ok":true}'), c.final()]).toString('base64');
  assert.deepStrictEqual(decrypt(b64, REQ_KEY), { ok: true });
});
