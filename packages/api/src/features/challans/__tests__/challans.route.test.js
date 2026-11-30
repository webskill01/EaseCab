'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const express = require('express');
const pino = require('pino');
const { createChallansRouter } = require('../challans.route');
const { createErrorHandler } = require('../../../middleware/errorHandler');

const ID = '7d4f1c2e-1b6a-4c55-9a51-2f3c4d5e6f70';
function appWith(service) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/challans', createChallansRouter({ service, requireAuth: (req, _r, next) => { req.user = { id: 'u1' }; next(); } }));
  app.use(createErrorHandler({ logger: pino({ level: 'silent' }) }));
  return app;
}

test('GET list / one, POST check', async () => {
  const app = appWith({ list: async () => [{ id: ID }], get: async (_u, id) => ({ id }), checkAgain: async () => ({ queued: true }) });
  assert.deepStrictEqual((await request(app).get('/api/v1/challans').expect(200)).body, { success: true, data: { vehicles: [{ id: ID }] } });
  assert.deepStrictEqual((await request(app).get(`/api/v1/challans/${ID}`).expect(200)).body.data, { vehicle: { id: ID } });
  await request(app).get('/api/v1/challans/nope').expect(422);
  assert.deepStrictEqual((await request(app).post(`/api/v1/challans/${ID}/check`).expect(200)).body.data, { queued: true });
});
