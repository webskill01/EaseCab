'use strict';

const crypto = require('node:crypto');
const express = require('express');
const { vehicleAddSchema } = require('@easecab/shared');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Constant-time secret compare. */
function secretOk(given, secret) {
  const a = Buffer.from(String(given || ''));
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Stateless lookup node (botuser VPS). Internal API, root-only: not under /api/v1 and not in the public envelope.
 * Checkpost calls run one at a time with `gapMs` between them (per-IP portal limit).
 * @param {{ secret: string, gapMs: number, checkpost: { lookup: Function }, chassis: { check: Function }, logger?: object }} deps
 */
function buildLookupApp({ secret, gapMs, checkpost, chassis, logger = console }) {
  const app = express();
  app.use(express.json({ limit: '2kb' }));
  app.get('/ping', (_req, res) => res.json({ ok: true }));
  app.use((req, res, next) => (secretOk(req.get('x-lookup-secret'), secret) ? next() : res.status(401).json({ error: 'unauthorised' })));

  let chain = Promise.resolve();
  let lastAt = 0;
  const serial = (fn) => {
    const run = chain.then(async () => {
      const wait = lastAt + gapMs - Date.now();
      if (wait > 0) await sleep(wait);
      try { return await fn(); } finally { lastAt = Date.now(); }
    });
    chain = run.catch(() => {});
    return run;
  };

  const handle = (schema, work) => async (req, res) => {
    const body = schema.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: 'bad_request' });
    try {
      return res.json(await work(body.data));
    } catch (err) {
      logger.error({ msg: err.message, path: req.path }, 'lookup portal error'); // message only: never regn/chassis
      return res.status(502).json({ error: 'portal_error' });
    }
  };

  app.post('/checkpost', handle(vehicleAddSchema.pick({ regnNo: true }), ({ regnNo }) => serial(() => checkpost.lookup(regnNo))));
  app.post('/chassis', handle(vehicleAddSchema, ({ regnNo, chassis5 }) => chassis.check(regnNo, chassis5)));
  return app;
}

module.exports = { buildLookupApp };
