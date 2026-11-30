'use strict';

const express = require('express');
const { vehicleIdParamSchema } = require('@easecab/shared');
const { validate } = require('../../middleware/validate');
const { sendSuccess } = require('../../http/respond');

/**
 * Challan check (Phase 33), all authed, free for everyone. :id = vehicle id (a saved vehicle with Challan on).
 *   GET  /api/v1/challans            — my Challan vehicles with pending totals (re-queues results older than 6 h)
 *   GET  /api/v1/challans/:id        — one vehicle's challans with photo URLs (web polls while checkStatus is queued)
 *   POST /api/v1/challans/:id/check  — Check again (1/hour)
 * @param {{ service: ReturnType<import('./challans.service').createChallansService>, requireAuth: import('express').RequestHandler }} deps
 */
function createChallansRouter({ service, requireAuth }) {
  const router = express.Router();
  const idParam = validate(vehicleIdParamSchema, 'params');
  router.use(requireAuth);
  router.get('/', async (req, res) => sendSuccess(res, { data: { vehicles: await service.list(req.user.id) } }));
  router.get('/:id', idParam, async (req, res) => sendSuccess(res, { data: { vehicle: await service.get(req.user.id, req.valid.params.id) } }));
  router.post('/:id/check', idParam, async (req, res) => sendSuccess(res, { data: await service.checkAgain(req.user.id, req.valid.params.id) }));
  return router;
}

module.exports = { createChallansRouter };
