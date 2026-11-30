'use strict';

const express = require('express');
const { HTTP_STATUS, vehicleCreateSchema, vehicleToolsSchema, vehicleAlertsSchema, vehicleIdParamSchema } = require('@easecab/shared');
const { validate } = require('../../middleware/validate');
const { sendSuccess } = require('../../http/respond');

/**
 * Vehicle papers (Phase 32), all authed. Lookups free; alert prefs member-only (service enforces).
 *   GET    /api/v1/vehicles              — my vehicles
 *   POST   /api/v1/vehicles              — add (chassis last-5 verified), 201
 *   GET    /api/v1/vehicles/:id          — one vehicle (web polls while lookupStatus is pending)
 *   DELETE /api/v1/vehicles/:id          — remove from my list
 *   POST   /api/v1/vehicles/:id/refresh  — queue a re-read (1/hour)
 *   PATCH  /api/v1/vehicles/:id/alerts   — member-only alert prefs for one paper
 *   PATCH  /api/v1/vehicles/:id/tools    — switch RC Details / Challan for one vehicle
 *
 * @param {{ service: ReturnType<import('./vehicles.service').createVehiclesService>, requireAuth: import('express').RequestHandler }} deps
 * @returns {import('express').Router}
 */
function createVehiclesRouter({ service, requireAuth }) {
  const router = express.Router();
  const idParam = validate(vehicleIdParamSchema, 'params');
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    sendSuccess(res, { data: { vehicles: await service.list(req.user.id) } });
  });

  router.post('/', validate(vehicleCreateSchema), async (req, res) => {
    const vehicle = await service.add(req.user.id, req.valid.body);
    sendSuccess(res, { data: { vehicle }, status: HTTP_STATUS.CREATED });
  });

  router.get('/:id', idParam, async (req, res) => {
    sendSuccess(res, { data: { vehicle: await service.get(req.user.id, req.valid.params.id) } });
  });

  router.delete('/:id', idParam, async (req, res) => {
    await service.remove(req.user.id, req.valid.params.id);
    sendSuccess(res, { data: { removed: true } });
  });

  router.post('/:id/refresh', idParam, async (req, res) => {
    sendSuccess(res, { data: await service.refresh(req.user.id, req.valid.params.id) });
  });

  router.patch('/:id/tools', idParam, validate(vehicleToolsSchema), async (req, res) => {
    sendSuccess(res, { data: await service.setTools(req.user.id, req.valid.params.id, req.valid.body) });
  });

  router.patch('/:id/alerts', idParam, validate(vehicleAlertsSchema), async (req, res) => {
    sendSuccess(res, { data: await service.setAlerts(req.user.id, req.valid.params.id, req.valid.body) });
  });

  return router;
}

module.exports = { createVehiclesRouter };
