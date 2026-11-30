'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { createChallanPump } = require('../challanPump');
const { NodeDownError } = require('../../vehicles/lookupClient');

const NOW = new Date('2026-11-30T10:00:00Z');
const V = { id: 'v1', regnNo: 'PB01C9079', regnDate: '2022-05-31' };

test('one due vehicle → node with skip list → apply', async () => {
  const seen = {};
  const repo = { findDue: async () => V, listByVehicle: async () => [{ challanNo: 'A1', photoKeys: ['k'] }, { challanNo: 'B2', photoKeys: [] }], queue: async () => {} };
  const lookup = { challan: async (...a) => { seen.args = a; return { status: 'ok', challans: [] }; } };
  const service = { applyCheck: async (v, r) => { seen.applied = [v.id, r.status]; } };
  await createChallanPump({ repo, lookup, service }).tick(NOW);
  assert.deepStrictEqual(seen.args, ['PB01C9079', '2022-05-31', ['A1']]);
  assert.deepStrictEqual(seen.applied, ['v1', 'ok']);
});

test('node down → requeue in 5 min, nothing applied', async () => {
  const queued = [];
  const repo = { findDue: async () => V, listByVehicle: async () => [], queue: async (id, at) => queued.push([id, at - NOW]) };
  const lookup = { challan: async () => { throw new NodeDownError('x'); } };
  const service = { applyCheck: async () => assert.fail('applied') };
  await createChallanPump({ repo, lookup, service, logger: { warn() {} } }).tick(NOW);
  assert.deepStrictEqual(queued, [['v1', 5 * 60000]]);
});

test('nothing due → no node call', async () => {
  const repo = { findDue: async () => null };
  await createChallanPump({ repo, lookup: { challan: async () => assert.fail('called') }, service: {} }).tick(NOW);
});
