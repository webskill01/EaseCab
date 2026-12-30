'use strict';

const express = require('express');
const { adminRenewalsQuerySchema, adminRenewalCalendarQuerySchema, adminRenewalDayQuerySchema } = require('@easecab/shared');
const { validate } = require('../../middleware/validate');
const { sendSuccess } = require('../../http/respond');

/**
 * Mount /api/v1/admin/stats (Step 24a — dashboard). Single read endpoint, gated by
 * requireAdmin (admin JWT cookie → req.admin; never reads the users table — §6).
 *
 * @param {object} deps
 * @param {ReturnType<import('./adminStats.service').createAdminStatsService>} deps.service
 * @param {import('express').RequestHandler} deps.requireAdmin
 * @returns {import('express').Router}
 */
function createAdminStatsRouter({ service, requireAdmin }) {
  const router = express.Router();
  router.use(requireAdmin);

  router.get('/', async (_req, res) => {
    const stats = await service.get();
    sendSuccess(res, { data: { stats } });
  });

  router.get('/growth', async (_req, res) => {
    const growth = await service.growth();
    sendSuccess(res, { data: { growth } });
  });

  router.get('/renewals/summary', async (_req, res) => {
    const summary = await service.renewalSummary();
    sendSuccess(res, { data: { summary } });
  });

  router.get('/renewals/calendar', validate(adminRenewalCalendarQuerySchema, 'query'), async (req, res) => {
    const calendar = await service.renewalCalendar(req.valid.query);
    sendSuccess(res, { data: { calendar } });
  });

  router.get('/renewals/calendar/day', validate(adminRenewalDayQuerySchema, 'query'), async (req, res) => {
    const day = await service.renewalDay(req.valid.query);
    sendSuccess(res, { data: { day } });
  });

  router.get('/renewals', validate(adminRenewalsQuerySchema, 'query'), async (req, res) => {
    const { items, page, limit, total } = await service.renewals(req.valid.query);
    sendSuccess(res, { data: { renewals: items }, meta: { page, limit, total } });
  });

  router.get('/track-record', async (_req, res) => {
    const trackRecord = await service.trackRecord();
    sendSuccess(res, { data: { trackRecord } });
  });

  router.get('/monthly', async (_req, res) => {
    const monthly = await service.monthly();
    sendSuccess(res, { data: { monthly } });
  });

  return router;
}

module.exports = { createAdminStatsRouter };
