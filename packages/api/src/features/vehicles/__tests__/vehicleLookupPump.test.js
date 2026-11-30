'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { createVehicleLookupPump } = require('../vehicleLookupPump');
const { NodeDownError } = require('../lookupClient');

const NOW = new Date('2026-11-29T05:00:00Z');

test('one due vehicle per node per tick; result applied', async () => {
  const applied = [];
  const pump = createVehicleLookupPump({
    repo: { findDue: async (_n, limit) => [{ id: 'v1', regnNo: 'PB01C9079' }, { id: 'v2', regnNo: 'HR26DQ5551' }].slice(0, limit), queueLookup: async () => {}, ownerIds: async () => [] },
    lookup: { nodeCount: 1, checkpost: async () => ({ status: 'ok', dates: {} }) },
    service: { applyLookup: async (v) => { applied.push(v.id); return { found: false }; } },
    notifyFound: async () => {},
  });
  await pump.tick(NOW);
  assert.deepStrictEqual(applied, ['v1']);
});

test('node down → requeued +5 min, not counted as a failure', async () => {
  const queued = [];
  const pump = createVehicleLookupPump({
    repo: { findDue: async () => [{ id: 'v1', regnNo: 'PB01C9079' }], queueLookup: async (id, at) => queued.push([id, at - NOW]) },
    lookup: { nodeCount: 1, checkpost: async () => { throw new NodeDownError('down'); } },
    service: { applyLookup: async () => assert.fail('must not apply') },
    notifyFound: async () => {},
    logger: { warn() {}, info() {} },
  });
  await pump.tick(NOW);
  assert.deepStrictEqual(queued, [['v1', 5 * 60000]]);
});

test('found → owners notified', async () => {
  const told = [];
  const pump = createVehicleLookupPump({
    repo: { findDue: async () => [{ id: 'v1', regnNo: 'PB01C9079' }], queueLookup: async () => {}, ownerIds: async () => ['u1', 'u2'] },
    lookup: { nodeCount: 1, checkpost: async () => ({ status: 'ok', dates: { ins: '2027-01-01' } }) },
    service: { applyLookup: async () => ({ found: true }) },
    notifyFound: async (userIds, regnNo) => told.push([userIds, regnNo]),
  });
  await pump.tick(NOW);
  assert.deepStrictEqual(told, [[['u1', 'u2'], 'PB01C9079']]);
});

test('no nodes configured → tick is a no-op', async () => {
  const pump = createVehicleLookupPump({ repo: { findDue: async () => assert.fail('no query') }, lookup: { nodeCount: 0 }, service: {}, notifyFound: async () => {} });
  await pump.tick(NOW);
});
