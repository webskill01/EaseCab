'use strict';

const { chromium } = require('playwright');
const { lookupEnvSchema, VEHICLE_LOOKUP, CHALLAN } = require('@easecab/shared');
const { readCaptcha, stopOcr } = require('../borderTax/ocr');
const { createProxiedCheckpost } = require('./checkpost');
const { createVahanChassis } = require('./vahanChassis');
const { createPuc } = require('./puc');
const { createVahanFallback } = require('./vahanFallback');
const { createEchallan } = require('./echallan');
const { buildLookupApp } = require('./app');

const env = lookupEnvSchema.safeParse(process.env);
if (!env.success) {
  // eslint-disable-next-line no-console -- startup fault must reach the operator
  console.error('FATAL: invalid lookup env:', env.error.issues.map((i) => i.path.join('.')).join(', '));
  process.exit(1);
}

const app = buildLookupApp({
  secret: env.data.LOOKUP_SECRET,
  gapMs: env.data.LOOKUP_PROXY_URL ? 0 : VEHICLE_LOOKUP.GAP_SEC * 1000, // proxy: new IP per lookup, no per-IP gap
  checkpost: createProxiedCheckpost({ proxyUrl: env.data.LOOKUP_PROXY_URL, readCaptcha }),
  chassis: createVahanChassis(),
  vahan: createVahanFallback({ chassis: createVahanChassis(), puc: createPuc({ readCaptcha }) }),
  echallan: createEchallan({ chromium, readCaptcha }),
  challanGapMs: CHALLAN.GAP_SEC * 1000,
});
const server = app.listen(env.data.LOOKUP_PORT);
const stop = () => { stopOcr(); server.close(() => process.exit(0)); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
