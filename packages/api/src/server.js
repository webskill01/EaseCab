'use strict';

// Side-effect import: validates the server env via Zod and exits on bad config.
const { serverEnv } = require('../config/serverEnv');

const { PrismaClient } = require('@prisma/client');
const Redis = require('ioredis');
const pino = require('pino');
const { CHALLAN, PAYMENT_RECONCILE, RENEWAL_REMINDER, VEHICLE_LOOKUP, VEHICLE_REMINDER } = require('@easecab/shared');
const { buildApp } = require('./app');
const { createFirebaseIdentity } = require('./lib/firebaseAdmin');
const { createChatStore } = require('./lib/firestoreChat');
const { createPushSender } = require('./lib/fcm');
const { createCashfreeClient, createStubCashfreeClient } = require('./lib/cashfree');
const { createTwoFactorClient } = require('./lib/twoFactor');
const { createGoogleRoutesClient } = require('./lib/googleRoutes');
const { createSurepassClient, createStubSurepassClient } = require('./lib/surepass');
const { createR2Client, createStubR2Client } = require('./lib/r2.js');
const { createAnalytics } = require('./lib/analytics');

/**
 * Express server entry point (PM2 `easecab-api`, port 4000). Validates env, builds
 * the shared clients, assembles the app, and listens — with graceful shutdown so
 * PM2 reloads/redeploys drain cleanly. Live-I/O glue: coverage-excluded (.c8rc),
 * exercised by the deploy health check `GET /ping`, mirroring src/cron/worker.js.
 */
async function main() {
  const logger = pino({ level: serverEnv.NODE_ENV === 'production' ? 'info' : 'debug' });

  // Refuse to boot a production server with the Surepass stub on — it would silently
  // pass every KYC verification and bypass the posting gate (security-review M3).
  if (serverEnv.SUREPASS_STUB && serverEnv.NODE_ENV === 'production') {
    logger.error('FATAL: SUREPASS_STUB=true in production — refusing to start (KYC would be bypassed)');
    process.exit(1);
  }
  const prisma = new PrismaClient({ datasources: { db: { url: serverEnv.DATABASE_URL } } });
  const redis = new Redis(serverEnv.REDIS_URL);
  // Dedicated connection for the rides SSE fan-out — once it enters subscriber mode
  // it can't run normal commands, so it must be separate from the main `redis`.
  const subscriber = redis.duplicate();
  // A second dedicated subscriber for the Step-15 push dispatcher (separate from the
  // SSE one so each owns its own channel set cleanly).
  const pushSubscriber = redis.duplicate();
  // Third one for the forwarder ride stream — only when that feed is enabled.
  const forwarderSubscriber = serverEnv.FORWARDER_TOKEN ? redis.duplicate() : null;

  const config = {
    corsOrigins: serverEnv.CORS_ORIGINS,
    // `secure` defaults to "production only", but COOKIE_SECURE overrides it so the
    // HTTPS investor-demo box (stubs on, NODE_ENV !== production) still gets Secure
    // cookies (Phase 9c). `??` keeps an explicit COOKIE_SECURE=false honoured.
    cookie: {
      secure: serverEnv.COOKIE_SECURE ?? serverEnv.NODE_ENV === 'production',
      adminDomain: serverEnv.ADMIN_COOKIE_DOMAIN,
    },
    jwt: {
      accessSecret: serverEnv.JWT_ACCESS_SECRET,
      refreshSecret: serverEnv.JWT_REFRESH_SECRET,
      accessTtl: serverEnv.JWT_ACCESS_TTL,
      refreshTtl: serverEnv.JWT_REFRESH_TTL,
    },
    adminJwt: {
      accessSecret: serverEnv.ADMIN_JWT_ACCESS_SECRET,
      refreshSecret: serverEnv.ADMIN_JWT_REFRESH_SECRET,
      accessTtl: serverEnv.ADMIN_JWT_ACCESS_TTL,
      refreshTtl: serverEnv.ADMIN_JWT_REFRESH_TTL,
    },
    cashfree: {
      secretKey: serverEnv.CASHFREE_SECRET_KEY,
      // Sent to the browser with each checkout so the web SDK mode always matches the API keys.
      env: serverEnv.CASHFREE_ENV,
      // stub demo mode → the service skips webhook signature verification (see subscription.service).
      stub: serverEnv.CASHFREE_STUB,
    },
    // Phase 19: KYC off in v1 (routes unmounted, posting gated on profile only).
    verificationEnabled: serverEnv.VERIFICATION_ENABLED,
    // Who sees the referral program (Phase 22): { all, phones }.
    referrals: serverEnv.REFERRAL_TESTERS,
    // Fleet control-panel peer sync (Phase 17.5).
    fleet: { syncToken: serverEnv.FLEET_SYNC_TOKEN, peers: serverEnv.FLEET_PEERS },
    // Read-only member sync for the manager bots.
    memberSync: { token: serverEnv.MEMBER_SYNC_TOKEN },
    // Read-only daily earnings for the finance panel.
    financeSync: { token: serverEnv.FINANCE_SYNC_TOKEN },
    // Read-only bot-ride feed for the group forwarder (multibot).
    forwarder: { token: serverEnv.FORWARDER_TOKEN },
    // Vehicle papers (Phase 32): botuser lookup node(s).
    vehicleLookup: { nodes: serverEnv.LOOKUP_NODES, secret: serverEnv.LOOKUP_SECRET, stub: serverEnv.VEHICLE_LOOKUP_STUB },
  };

  const identity = createFirebaseIdentity({
    projectId: serverEnv.FIREBASE_PROJECT_ID,
    clientEmail: serverEnv.FIREBASE_CLIENT_EMAIL,
    privateKey: serverEnv.FIREBASE_PRIVATE_KEY,
  });

  // 2Factor SMS OTP (Phase 16.5) — only when OTP_PROVIDER=twofactor; null keeps the
  // legacy Firebase client-side flow. The reviewer test login only applies in that mode.
  const smsOtp = serverEnv.OTP_PROVIDER === 'twofactor'
    ? createTwoFactorClient({ apiKey: serverEnv.TWOFACTOR_API_KEY, template: serverEnv.TWOFACTOR_TEMPLATE })
    : null;
  const testLogin = serverEnv.OTP_TEST_PHONE
    ? { phone: serverEnv.OTP_TEST_PHONE, code: serverEnv.OTP_TEST_CODE }
    : null;

  // Firestore chat boundary (Step 14) — same Firebase project, separate named app.
  const chatStore = createChatStore({
    projectId: serverEnv.FIREBASE_PROJECT_ID,
    clientEmail: serverEnv.FIREBASE_CLIENT_EMAIL,
    privateKey: serverEnv.FIREBASE_PRIVATE_KEY,
  });

  // FCM push sender (Step 15) — same Firebase project, separate named app.
  const pushSender = createPushSender({
    projectId: serverEnv.FIREBASE_PROJECT_ID,
    clientEmail: serverEnv.FIREBASE_CLIENT_EMAIL,
    privateKey: serverEnv.FIREBASE_PRIVATE_KEY,
  });

  // Cashfree: deterministic stub until activation (CASHFREE_STUB=true), real client at
  // go-live — swapping is an env change, zero code change (Phase 16.1). FATAL in prod so
  // payments can never be silently bypassed live (mirrors the SUREPASS_STUB/R2_STUB guards).
  if (serverEnv.CASHFREE_STUB && serverEnv.NODE_ENV === 'production') {
    logger.error('FATAL: CASHFREE_STUB=true in production — refusing to start (payments would be bypassed)');
    process.exit(1);
  }
  const cashfree = serverEnv.CASHFREE_STUB
    ? createStubCashfreeClient()
    : createCashfreeClient({
        appId: serverEnv.CASHFREE_APP_ID,
        secretKey: serverEnv.CASHFREE_SECRET_KEY,
        env: serverEnv.CASHFREE_ENV,
        returnUrl: serverEnv.CASHFREE_RETURN_URL,
      });

  // Surepass: deterministic stub until incorporation (SUREPASS_STUB=true), real
  // client at go-live — swapping is an env change, zero code change (Step 12).
  const surepass = serverEnv.SUREPASS_STUB
    ? createStubSurepassClient()
    : createSurepassClient({ token: serverEnv.SUREPASS_TOKEN, baseUrl: serverEnv.SUREPASS_BASE_URL });

  // R2: deterministic stub until the bucket exists (R2_STUB=true), real client at
  // go-live — swapping is an env change, zero code change (Step 21a).
  if (serverEnv.R2_STUB && serverEnv.NODE_ENV === 'production') {
    logger.error('FATAL: R2_STUB=true in production — refusing to start (uploads would be broken)');
    process.exit(1);
  }
  const uploads = serverEnv.R2_STUB
    ? createStubR2Client({ bucket: serverEnv.R2_BUCKET, publicBaseUrl: serverEnv.R2_PUBLIC_BASE_URL })
    : createR2Client({
        accountId: serverEnv.R2_ACCOUNT_ID,
        accessKeyId: serverEnv.R2_ACCESS_KEY_ID,
        secretAccessKey: serverEnv.R2_SECRET_ACCESS_KEY,
        bucket: serverEnv.R2_BUCKET,
        publicBaseUrl: serverEnv.R2_PUBLIC_BASE_URL,
      });

  // Unset key → fuel route search falls back to a straight line (no Google call).
  const googleRoutes = serverEnv.GOOGLE_MAPS_SERVER_KEY ? createGoogleRoutesClient({ apiKey: serverEnv.GOOGLE_MAPS_SERVER_KEY }) : null;
  const analytics = createAnalytics({ key: serverEnv.POSTHOG_KEY, logger });
  const app = buildApp({ prisma, redis, logger, config, identity, smsOtp, testLogin, subscriber, cashfree, surepass, chatStore, pushSender, pushSubscriber, forwarderSubscriber, uploads, googleRoutes, analytics });
  const server = app.listen(serverEnv.PORT, () => {
    logger.info({ port: serverEnv.PORT, env: serverEnv.NODE_ENV }, 'easecab api listening');
  });

  // Payment reconciliation (Phase 16.1): credit paid-but-unconfirmed orders if a webhook
  // was lost. Off in stub mode — the stub reports every order paid.
  async function reconcilePayments() {
    try {
      const credited = await app.locals.subscriptionService.reconcileOpenOrders();
      if (credited > 0) logger.warn({ credited }, 'payment reconcile credited orders the webhook missed');
    } catch (err) {
      logger.error({ err }, 'payment reconcile failed');
    }
  }
  const jobs = serverEnv.BACKGROUND_JOBS; // off on laptops: see env.schema BACKGROUND_JOBS
  if (!jobs) logger.warn('background jobs OFF (BACKGROUND_JOBS!=true): no pumps, reconcile or reminders on this box');
  const every = (fn, ms) => (jobs ? setInterval(fn, ms) : null);
  const reconcileTimer = serverEnv.CASHFREE_STUB ? null : every(reconcilePayments, PAYMENT_RECONCILE.INTERVAL_MS);

  // Renewal reminder push (Phase 21.3): one push per paid period, ~1 day before expiry.
  async function remindRenewals() {
    try {
      const out = await app.locals.renewalReminder.sweep();
      if (out.users > 0) logger.info(out, 'renewal reminders sent');
      const pass = await app.locals.renewalReminder.sweepPasses(); // Phase 39: day pass 1 h left
      if (pass.users > 0) logger.info(pass, 'day pass reminders sent');
    } catch (err) {
      logger.error({ err }, 'renewal reminder sweep failed');
    }
  }
  const renewalTimer = every(remindRenewals, RENEWAL_REMINDER.SWEEP_INTERVAL_MS);

  // Vehicle papers (Phase 32): lookup pump + 9 AM IST reminder sweep. PM2 api = 1 instance, no gating.
  async function pumpVehicleLookups() {
    try {
      await app.locals.vehicleLookupPump.tick();
    } catch (err) {
      logger.error({ err }, 'vehicle lookup pump failed');
    }
  }
  async function remindVehicleDocs() {
    try {
      const out = await app.locals.vehicleReminder.sweep();
      if (out.sent > 0) logger.info(out, 'vehicle reminders sent');
    } catch (err) {
      logger.error({ err }, 'vehicle reminder sweep failed');
    }
  }
  // Challan check (Phase 33): one due vehicle per tick → lookup node /challan.
  async function pumpChallans() {
    try {
      await app.locals.challanPump.tick();
    } catch (err) {
      logger.error({ err }, 'challan pump failed');
    }
  }
  const vehiclePumpTimer = every(pumpVehicleLookups, VEHICLE_LOOKUP.PUMP_INTERVAL_MS);
  const challanPumpTimer = every(pumpChallans, CHALLAN.PUMP_INTERVAL_MS);
  const vehicleReminderTimer = every(remindVehicleDocs, VEHICLE_REMINDER.SWEEP_INTERVAL_MS);

  const shutdown = (signal) => {
    logger.info({ signal }, 'shutting down api server');
    [reconcileTimer, renewalTimer, vehiclePumpTimer, challanPumpTimer, vehicleReminderTimer].forEach((t) => clearInterval(t));
    server.close(async () => {
      await app.locals.rideFeed?.close().catch(() => {});
      await app.locals.pushDispatcher?.close().catch(() => {});
      await app.locals.forwarderFeed?.close().catch(() => {});
      await prisma.$disconnect().catch(() => {});
      subscriber.disconnect();
      pushSubscriber.disconnect();
      forwarderSubscriber?.disconnect();
      redis.disconnect();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  // eslint-disable-next-line no-console -- startup fault must reach the operator
  console.error('fatal: api server failed to start:', err.message);
  process.exit(1);
});
