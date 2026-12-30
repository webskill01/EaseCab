'use strict';

const crypto = require('node:crypto');
const express = require('express');
const { vehicleAddSchema, challanNodeSchema, checkpostNodeSchema } = require('@easecab/shared');
const { isVahanOnly } = require('./vahanFallback');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Constant-time secret compare. */
function secretOk(given, secret) {
  const a = Buffer.from(String(given || ''));
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Stateless lookup node (botuser VPS). Internal API, root-only: not under /api/v1 and not in the public envelope.
 * Checkpost calls run one at a time with `gapMs` between them (per-IP portal limit); eChallan has its own queue.
 * CH plates skip Checkpost (no data there) and go to `vahan` (Pay Your Tax + PUC, needs chassis5).
 * @param {{ secret: string, gapMs: number, checkpost: { lookup: Function }, vahan: { lookup: Function }, chassis: { check: Function }, echallan: { check: Function }, challanGapMs?: number, logger?: object }} deps
 */
function buildLookupApp({ secret, gapMs, checkpost, vahan, chassis, echallan, challanGapMs = 0, logger = console }) {
  const app = express();
  app.use(express.json({ limit: '16kb' })); // /challan skip list: up to 200 challan nos
  app.get('/ping', (_req, res) => res.json({ ok: true }));
  app.use((req, res, next) => (secretOk(req.get('x-lookup-secret'), secret) ? next() : res.status(401).json({ error: 'unauthorised' })));

  /** One portal call at a time, `gap` ms apart (per-IP limits). Each portal gets its own queue. */
  const queue = (gap) => {
    let chain = Promise.resolve();
    let lastAt = 0;
    return (fn) => {
      const run = chain.then(async () => {
        const wait = lastAt + gap - Date.now();
        if (wait > 0) await sleep(wait);
        try { return await fn(); } finally { lastAt = Date.now(); }
      });
      chain = run.catch(() => {});
      return run;
    };
  };
  const serial = queue(gapMs);
  const serialChallan = queue(challanGapMs);

  const handle = (schema, work) => async (req, res) => {
    const body = schema.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: 'bad_request' });
    try {
      return res.json(await work(body.data));
    } catch (err) {
      logger.error({ msg: err.message, cause: err.cause?.code, path: req.path }, 'lookup portal error'); // message + network code only: never regn/chassis
      return res.status(502).json({ error: 'portal_error' });
    }
  };

  app.post('/checkpost', handle(checkpostNodeSchema, ({ regnNo, chassis5 }) => (isVahanOnly(regnNo) ? vahan.lookup(regnNo, chassis5) : serial(() => checkpost.lookup(regnNo)))));
  app.post('/chassis', handle(vehicleAddSchema, ({ regnNo, chassis5 }) => chassis.check(regnNo, chassis5)));
  // one retry on a fresh browser: eChallan sometimes never answers GET DETAILS (2026-12-01), the root doesn't auto-retry
  const challanTwice = (body) => echallan.check(body).catch((err) => {
    logger.error({ msg: err.message, path: '/challan' }, 'echallan retry');
    return echallan.check(body);
  });
  app.post('/challan', handle(challanNodeSchema, (body) => serialChallan(() => challanTwice(body))));
  return app;
}

module.exports = { buildLookupApp };
