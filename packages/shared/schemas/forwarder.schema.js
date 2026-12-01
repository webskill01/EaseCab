'use strict';

const { z } = require('zod');
const { FORWARDER } = require('../constants/forwarder');

/** `GET /internal/forwarder/rides` catch-up. limit is clamped (not rejected) to MAX_LIMIT. */
const forwarderRidesQuerySchema = z.object({
  after: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).default(FORWARDER.DEFAULT_LIMIT)
    .transform((v) => Math.min(v, FORWARDER.MAX_LIMIT)),
});

module.exports = { forwarderRidesQuerySchema };
