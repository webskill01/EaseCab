'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const express = require('express');
const pino = require('pino');
const { createAdminVehiclesService } = require('../adminVehicles.service');
const { createAdminVehiclesRouter } = require('../adminVehicles.route');
const { createErrorHandler } = require('../../../middleware/errorHandler');

const NOW = new Date('2026-11-30T05:00:00Z');
const d = (s) => new Date(`${s}T00:00:00Z`);
const ROW = {
  id: 'uv1', createdAt: NOW, chassisVerifiedAt: NOW, papersOn: true, challanOn: false, alerts: { ins: { on: true, days: [7] }, puc: { on: false, days: [] } },
  user: { id: 'u1', name: 'Test', phone: '+919876543210', profilePicUrl: null, baseCity: 'Patiala', subscription: { status: 'active', expiresAt: d('2026-12-25') } },
  vehicle: { id: 'v1', regnNo: 'PB01C9079', regnDate: d('2022-05-31'), category: 'LPV', lookupStatus: 'ok', lastLookupAt: NOW,
    challanStatus: 'ok', challanCheckedAt: NOW, challans: [{ status: 'Pending', amount: 1500 }, { status: 'Disposed', amount: 500 }, { status: 'Pending', amount: 500 }],
    documents: [{ type: 'ins', validUpto: d('2026-12-10'), fetchedAt: NOW }, { type: 'fit', validUpto: d('2028-01-01'), fetchedAt: NOW }] },
};

test('service: specs, paper tones, member flag and totals; due cut-off = IST today + 30', async () => {
  let args;
  const repo = {
    async list() { return { rows: [ROW], matched: 1 }; },
    async summary(a) {
      args = a;
      const challans = [{ vehicleId: 'v1', status: 'Pending', amount: 1500 }, { vehicleId: 'v1', status: 'Paid', amount: 900 }, { vehicleId: 'v2', status: 'Pending', amount: 500 }];
      return { any: 4, rc: 3, challan: 2, fresh: 1, vehicles: 5, due: 1, failing: 1, challans };
    },
  };
  const out = await createAdminVehiclesService({ repo }).list({ page: 1, limit: 25 }, NOW);
  assert.deepStrictEqual([args.soonIso, args.weekAgo.toISOString()], ['2026-12-30', '2026-11-23T05:00:00.000Z']);
  const [x] = out.items;
  // alertsOn: ins saved on + fit with no saved pref (default on); puc is off but has no paper
  assert.deepStrictEqual([x.user.member, x.alertsOn, x.vehicle.category, x.vehicle.regnDate, x.vehicle.dueCount], [true, 2, 'LPV', '2022-05-31', 1]);
  assert.deepStrictEqual(x.vehicle.documents.map((p) => [p.type, p.validUpto, p.tone]), [['ins', '2026-12-10', 'amber'], ['fit', '2028-01-01', 'green']]);
  assert.deepStrictEqual([x.tools, x.challan.pending, x.vehicle.challans], [{ rc: true, challan: false }, { count: 2, amount: 2000 }, undefined]);
  assert.deepStrictEqual(out.summary, { drivers: 4, rcDrivers: 3, challanDrivers: 2, newDrivers: 1, vehicles: 5, due: 1, challanFailing: 1, challanVehicles: 2, pendingAmount: 2000 });
});

test('route: admin-gated, validates query, paged envelope', async () => {
  const app = express();
  let admin = false;
  const requireAdmin = (_req, res, next) => (admin ? next() : res.status(401).json({ success: false }));
  app.use('/api/v1/admin/vehicles', createAdminVehiclesRouter({ service: { list: async (q) => ({ items: [q], page: q.page, limit: q.limit, total: 1, summary: {} }) }, requireAdmin }));
  app.use(createErrorHandler({ logger: pino({ level: 'silent' }) }));
  await request(app).get('/api/v1/admin/vehicles').expect(401);
  admin = true;
  await request(app).get('/api/v1/admin/vehicles?limit=999').expect(422);
  const res = await request(app).get('/api/v1/admin/vehicles?q=pb01').expect(200);
  assert.deepStrictEqual(res.body.meta, { page: 1, limit: 25, total: 1 });
  assert.strictEqual(res.body.data.vehicles[0].q, 'pb01');
});
