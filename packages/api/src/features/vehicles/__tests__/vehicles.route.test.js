'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const express = require('express');
const pino = require('pino');
const { AppError, ERROR_CODES } = require('@easecab/shared');
const { createVehiclesRouter } = require('../vehicles.route');
const { createErrorHandler } = require('../../../middleware/errorHandler');

const ID = '7d4f1c2e-1b6a-4c55-9a51-2f3c4d5e6f70';
const V = { id: ID, regnNo: 'PB01C9079', documents: [], dueCount: 0 };

function appWith(service) {
  const app = express();
  app.use(express.json());
  const requireAuth = (req, _res, next) => { req.user = { id: 'u1' }; next(); };
  app.use('/api/v1/vehicles', createVehiclesRouter({ service, requireAuth }));
  app.use(createErrorHandler({ logger: pino({ level: 'silent' }) }));
  return app;
}

test('POST validates and returns 201 envelope', async () => {
  const app = appWith({ add: async () => V });
  await request(app).post('/api/v1/vehicles').send({ regnNo: 'nope', chassis5: '1' }).expect(422);
  const res = await request(app).post('/api/v1/vehicles').send({ regnNo: 'pb 01 c 9079', chassis5: '20897' }).expect(201);
  assert.deepStrictEqual(res.body, { success: true, data: { vehicle: V } });
});

test('PATCH alerts maps SUBSCRIPTION_EXPIRED to 403', async () => {
  const app = appWith({ setAlerts: async () => { throw AppError.fromCode(ERROR_CODES.SUBSCRIPTION_EXPIRED); } });
  const res = await request(app).patch(`/api/v1/vehicles/${ID}/alerts`).send({ doc: 'ins', on: true, days: [7] }).expect(403);
  assert.strictEqual(res.body.error.code, 'SUBSCRIPTION_EXPIRED');
});

test('bad id is rejected before the service', async () => {
  await request(appWith({ get: async () => { throw new Error('unreachable'); } })).get('/api/v1/vehicles/not-a-uuid').expect(422);
});

test('GET list and GET one return the vehicle envelope', async () => {
  const app = appWith({ list: async (uid) => [{ ...V, uid }], get: async () => V });
  const list = await request(app).get('/api/v1/vehicles').expect(200);
  assert.deepStrictEqual(list.body.data.vehicles, [{ ...V, uid: 'u1' }]);
  const one = await request(app).get(`/api/v1/vehicles/${ID}`).expect(200);
  assert.deepStrictEqual(one.body.data, { vehicle: V });
});

test('DELETE removes for the caller and refresh passes through', async () => {
  const calls = [];
  const app = appWith({
    remove: async (u, id) => { calls.push([u, id]); },
    refresh: async () => ({ queued: true }),
  });
  const del = await request(app).delete(`/api/v1/vehicles/${ID}`).expect(200);
  assert.deepStrictEqual(del.body.data, { removed: true });
  assert.deepStrictEqual(calls, [['u1', ID]]);
  const ref = await request(app).post(`/api/v1/vehicles/${ID}/refresh`).expect(200);
  assert.deepStrictEqual(ref.body.data, { queued: true });
});

test('PATCH /:id/tools validates and returns tools', async () => {
  const app = appWith({ setTools: async () => ({ papersOn: true, challanOn: false }) });
  await request(app).patch(`/api/v1/vehicles/${ID}/tools`).send({}).expect(422);
  const res = await request(app).patch(`/api/v1/vehicles/${ID}/tools`).send({ challan: false }).expect(200);
  assert.deepStrictEqual(res.body.data, { papersOn: true, challanOn: false });
});
