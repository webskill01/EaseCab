'use strict';

const { z } = require('zod');
const { VEHICLE_DOC_TYPES, VEHICLE_REMINDER, VEHICLE_LOOKUP } = require('../constants/vehicleDocs');

/** 'pb-01 c 9079' → 'PB01C9079'. */
const normaliseRegnNo = (s) => String(s).replace(/[\s-]/g, '').toUpperCase();

// State series (PB01C9079, DL3CAB1234) or Bharat series (22BH1234AB).
const REGN_RE = /^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}|\d{2}BH\d{4}[A-Z]{1,2})$/;

const regnNoSchema = z.string().max(20).transform(normaliseRegnNo).pipe(z.string().regex(REGN_RE));

const vehicleAddSchema = z.object({
  regnNo: regnNoSchema,
  chassis5: z.string().trim().toUpperCase().pipe(z.string().regex(/^[A-Z0-9]{5}$/)),
}).strict();

const reminderDay = z.number().int().refine((d) => VEHICLE_REMINDER.DAYS.includes(d));

const vehicleAlertsSchema = z.object({
  doc: z.enum(VEHICLE_DOC_TYPES),
  on: z.boolean(),
  days: z.array(reminderDay).max(VEHICLE_REMINDER.DAYS.length),
}).strict();

const vehicleIdParamSchema = z.object({ id: z.string().uuid() });

/** Admin vehicles list (offset paged, §8). q = regn no, driver name or phone. */
const adminVehiclesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(VEHICLE_LOOKUP.ADMIN_MAX_PAGE_SIZE).default(VEHICLE_LOOKUP.ADMIN_PAGE_SIZE),
  q: z.string().trim().min(1).max(100).optional(),
});

/** Lookup node env (packages/api/src/lookup/main.js). */
const lookupEnvSchema = z.object({
  LOOKUP_SECRET: z.string().min(32),
  LOOKUP_PORT: z.coerce.number().int().default(4100),
  LOOKUP_PROXY_URL: z.string().url().optional(), // Checkpost lookups via proxy (one IP each); unset = server IP + GAP_SEC
});

module.exports = { normaliseRegnNo, regnNoSchema, vehicleAddSchema, vehicleAlertsSchema, vehicleIdParamSchema, adminVehiclesQuerySchema, lookupEnvSchema };
