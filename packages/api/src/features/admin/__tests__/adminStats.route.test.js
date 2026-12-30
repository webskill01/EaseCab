'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const express = require('express');
const request = require('supertest');
const pino = require('pino');
const { AppError, ERROR_CODES } = require('@easecab/shared');
const { createErrorHandler } = require('../../../middleware/errorHandler');
const { createAdminStatsRouter } = require('../adminStats.route');

function app({ admin = true } = {}) {
  const service = {
    async renewalCalendar(q) { return { ...q, today: '2026-12-30', days: [] }; },
    async renewalDay(q) { return { ...q, drivers: [] }; },
  };
  const requireAdmin = (_req, _res, next) => next(admin ? undefined : AppError.fromCode(ERROR_CODES.AUTH_REQUIRED));
  const a = express();
  a.use('/stats', createAdminStatsRouter({ service, requireAdmin }));
  a.use(createErrorHandler({ logger: pino({ level: 'silent' }) }));
  return a;
}

test('renewal calendar routes return the standard envelope', async () => {
  const cal = await request(app()).get('/stats/renewals/calendar?month=2026-12');
  assert.strictEqual(cal.status, 200);
  assert.strictEqual(cal.body.success, true);
  assert.strictEqual(cal.body.data.calendar.month, '2026-12');
  const day = await request(app()).get('/stats/renewals/calendar/day?date=2026-12-30');
  assert.deepStrictEqual(day.body.data.day, { date: '2026-12-30', drivers: [] });
});

test('renewal calendar routes reject bad input and non-admins', async () => {
  for (const url of ['calendar', 'calendar?month=2026-13', 'calendar/day?date=30-12-2026']) {
    assert.strictEqual((await request(app()).get(`/stats/renewals/${url}`)).status, 422, url);
  }
  assert.strictEqual((await request(app({ admin: false })).get('/stats/renewals/calendar?month=2026-12')).status, 401);
});
