'use strict';

const crypto = require('node:crypto');

// Keys are public: they ship in checkpostv4's main.js. Not secrets.
const REQ_KEY = 'ewosdlksdiwoerksdjdh';
const RES_KEY = 'ofpsdlkjwieoweildlos';

/** OpenSSL EVP_BytesToKey (MD5, 1 round) → [32-byte key, 16-byte iv]; what CryptoJS.AES does with a passphrase. */
function kdf(pass, salt) {
  let d = Buffer.alloc(0);
  let prev = Buffer.alloc(0);
  while (d.length < 48) {
    prev = crypto.createHash('md5').update(Buffer.concat([prev, Buffer.from(pass), salt])).digest();
    d = Buffer.concat([d, prev]);
  }
  return [d.subarray(0, 32), d.subarray(32, 48)];
}

/** JSON → CryptoJS-compatible base64. */
function encrypt(obj, pass) {
  const salt = crypto.randomBytes(8);
  const [key, iv] = kdf(pass, salt);
  const c = crypto.createCipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([Buffer.from('Salted__'), salt, c.update(JSON.stringify(obj)), c.final()]).toString('base64');
}

/** CryptoJS base64 → parsed JSON (or '' for an empty body). Throws on a bad body. */
function decrypt(b64, pass) {
  const buf = Buffer.from(String(b64).trim(), 'base64');
  const [key, iv] = kdf(pass, buf.subarray(8, 16));
  const d = crypto.createDecipheriv('aes-256-cbc', key, iv);
  const s = Buffer.concat([d.update(buf.subarray(16)), d.final()]).toString('utf8');
  return s ? JSON.parse(s) : s;
}

module.exports = { encrypt, decrypt, REQ_KEY, RES_KEY };
