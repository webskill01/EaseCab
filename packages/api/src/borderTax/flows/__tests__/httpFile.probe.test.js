'use strict';

const test = require('node:test');
const assert = require('node:assert');

// swapped before httpFile destructures them; node --test runs each file in its own process
const quoteModule = require('../httpQuote');
let minted = 0;
quoteModule.httpQuote = async () => ({ taxPaise: 10000, from: new Date(), upto: new Date() });
quoteModule.httpPay = async () => { minted += 1; throw new Error('minted'); };
const { fileHttp } = require('../httpFile');

const JOB = { stateCd: 'HR' };
const io = { log: () => {} };

test('treasury check failed → bank_down with no payment id minted, no lock to clear (HR 9d05073a, 15 Dec)', async () => {
  const probed = Promise.reject(Object.assign(new Error('8 proxy sessions'), { failureCode: 'bank_down' }));
  await assert.rejects(fileHttp({}, JOB, io, probed), (e) => e.failureCode === 'bank_down' && !e.atBank);
  assert.strictEqual(minted, 0);
});

test('treasury check passed, or none for the state → Pay Online goes ahead', async () => {
  for (const probed of [Promise.resolve({}), null]) await assert.rejects(fileHttp({}, JOB, io, probed), (e) => e.message === 'minted' && e.atBank);
  assert.strictEqual(minted, 2);
});
