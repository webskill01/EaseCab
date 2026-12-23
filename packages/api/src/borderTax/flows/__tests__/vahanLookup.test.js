'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { BORDER_TAX_FAILURE: F } = require('@easecab/shared');
const { vahanLookup } = require('../checkpostv4');

const fail = (failureCode) => Object.assign(new Error(failureCode), { failureCode });
const page = { waitForTimeout: async () => {}, goto: async () => {} };
const io = { log: () => {} };

async function run(results, atVehicle = [], retries = undefined) {
  let opened = 0;
  let looked = 0;
  let next = 0;
  const steps = {
    openForm: async () => { opened += 1; },
    ownerStep: async () => { const r = results[looked++]; if (r) throw r; },
    vehicleStep: async () => { const r = atVehicle[next++]; if (r) throw r; return 'ok'; },
  };
  const out = await vahanLookup(page, {}, io, steps, retries).catch((e) => e.failureCode);
  return { out, opened, looked };
}

test('insurance refusal is retried on a fresh form once, and not at all after an HTTP lookup', async () => {
  assert.deepStrictEqual(await run([fail(F.INSURANCE_UNVERIFIED), null]), { out: 'ok', opened: 2, looked: 2 });
  const ins = fail(F.INSURANCE_UNVERIFIED);
  assert.deepStrictEqual(await run([ins, ins, null]), { out: F.INSURANCE_UNVERIFIED, opened: 2, looked: 2 });
  assert.deepStrictEqual(await run([ins, null], [], 0), { out: F.INSURANCE_UNVERIFIED, opened: 1, looked: 1 });
});

test('other refusals are not retried', async () => {
  assert.deepStrictEqual(await run([fail(F.VEHICLE_PENDING)]), { out: F.VEHICLE_PENDING, opened: 1, looked: 1 });
});

test('insurance refusal after Next (details shown) is retried too (HR a54bc4bf)', async () => {
  assert.deepStrictEqual(await run([null, null], [fail(F.INSURANCE_UNVERIFIED), null]), { out: 'ok', opened: 2, looked: 2 });
});
