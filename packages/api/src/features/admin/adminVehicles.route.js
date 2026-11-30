'use strict';

const express = require('express');
const { adminVehiclesQuerySchema } = require('@easecab/shared');
const { validate } = require('../../middleware/validate');
const { sendSuccess } = require('../../http/respond');

/**
 * Mount /api/v1/admin/vehicles (read-only, Phase 32). Gated by requireAdmin.
 * @param {{ service: ReturnType<import('./adminVehicles.service').createAdminVehiclesService>, requireAdmin: import('express').RequestHandler }} deps
 * @returns {import('express').Router}
 */
function createAdminVehiclesRouter({ service, requireAdmin }) {
  const router = express.Router();
  router.use(requireAdmin);

  router.get('/', validate(adminVehiclesQuerySchema, 'query'), async (req, res) => {
    const { items, page, limit, total, summary } = await service.list(req.valid.query);
    sendSuccess(res, { data: { vehicles: items, summary }, meta: { page, limit, total } });
  });

  return router;
}

module.exports = { createAdminVehiclesRouter };
