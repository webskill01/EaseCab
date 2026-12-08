'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const pinoHttp = require('pino-http');

const { sendSuccess } = require('./http/respond');
const { createJwt } = require('./lib/jwt');
const { requestContext } = require('./middleware/requestContext');
const { createRequireAuth } = require('./middleware/requireAuth');
const { notFound } = require('./middleware/notFound');
const { createErrorHandler } = require('./middleware/errorHandler');
const { createAuthRepository } = require('./features/auth/auth.repository');
const { createAuthService } = require('./features/auth/auth.service');
const { createAuthRouter } = require('./features/auth/auth.route');
const { createRidesRepository } = require('./features/rides/rides.repository');
const { createRidesService } = require('./features/rides/rides.service');
const { createRideFeed } = require('./features/rides/rideFeed');
const { createRidesRouter } = require('./features/rides/rides.route');
const { createSubscriptionRepository } = require('./features/subscription/subscription.repository');
const { createSubscriptionService } = require('./features/subscription/subscription.service');
const { createSubscriptionRouter, createWebhookHandler } = require('./features/subscription/subscription.route');
const { createVerificationRepository } = require('./features/verification/verification.repository');
const { createVerificationService } = require('./features/verification/verification.service');
const { createVerificationRouter } = require('./features/verification/verification.route');
const { createCitiesRepository } = require('./features/cities/cities.repository');
const { createCitiesService } = require('./features/cities/cities.service');
const { createCitiesRouter } = require('./features/cities/cities.route');
const { createPostedRidesRepository } = require('./features/posted-rides/postedRides.repository');
const { createPostedRidesService } = require('./features/posted-rides/postedRides.service');
const { createPostParser } = require('./features/posted-rides/postedRides.parse');
const { createPostedRidesRouter } = require('./features/posted-rides/postedRides.route');
const { createGroupModeRepository } = require('./features/groupMode/groupMode.repository');
const { createGroupModeService } = require('./features/groupMode/groupMode.service');
const { createGroupModeRouter } = require('./features/groupMode/groupMode.route');
const { createCityResolver, redisKey } = require('@easecab/shared');
const { createMeRepository } = require('./features/me/me.repository');
const { createMeService } = require('./features/me/me.service');
const { createMeRouter } = require('./features/me/me.route');
const { createUsersRepository } = require('./features/users/users.repository');
const { createUsersService } = require('./features/users/users.service');
const { createUsersRouter } = require('./features/users/users.route');
const { createChatRepository } = require('./features/chat/chat.repository');
const { createChatService } = require('./features/chat/chat.service');
const { createChatRouter } = require('./features/chat/chat.route');
const { createBlocksRepository } = require('./features/blocks/blocks.repository');
const { createBlocksService } = require('./features/blocks/blocks.service');
const { createBlocksRouter } = require('./features/blocks/blocks.route');
const { createFuelRepository } = require('./features/fuel/fuel.repository');
const { createFuelService } = require('./features/fuel/fuel.service');
const { createFuelRouter } = require('./features/fuel/fuel.route');
const { createBorderTaxRepository } = require('./features/borderTax/borderTax.repository');
const { createBorderTaxService } = require('./features/borderTax/borderTax.service');
const { createBorderTaxRouter } = require('./features/borderTax/borderTax.route');
const { createBorderTaxFeeRepository } = require('./features/borderTax/borderTaxFee.repository');
const { createBorderTaxFeeService } = require('./features/borderTax/borderTaxFee.service');
const { createBorderTaxEstimateService } = require('./features/borderTax/borderTaxEstimate.service');
const { createPushRepository } = require('./features/push/push.repository');
const { createPushService } = require('./features/push/push.service');
const { createRenewalReminderService } = require('./features/push/renewalReminder.service');
const { createVehiclesRepository } = require('./features/vehicles/vehicles.repository');
const { createVehiclesService } = require('./features/vehicles/vehicles.service');
const { createVehiclesRouter } = require('./features/vehicles/vehicles.route');
const { createLookupClient } = require('./features/vehicles/lookupClient');
const { createVehicleLookupPump } = require('./features/vehicles/vehicleLookupPump');
const { createVehicleReminderService, notifyPapersReady } = require('./features/vehicles/vehicleReminder.service');
const { createChallansRepository } = require('./features/challans/challans.repository');
const { createChallansService } = require('./features/challans/challans.service');
const { createChallansRouter } = require('./features/challans/challans.route');
const { createChallanPump } = require('./features/challans/challanPump');
const { fixedWindowIncr } = require('./lib/rateLimit');
const { createPushRouter } = require('./features/push/push.route');
const { createPushDispatcher } = require('./features/push/pushDispatcher');
const { createUploadsService } = require('./features/uploads/uploads.service');
const { createUploadsRouter } = require('./features/uploads/uploads.route');
const { createRequireAdmin } = require('./middleware/requireAdmin');
const { createAdminAuthRepository } = require('./features/admin/adminAuth.repository');
const { createAdminAuthService } = require('./features/admin/adminAuth.service');
const { createAdminAuthRouter } = require('./features/admin/adminAuth.route');
const { createAdminVerificationsRepository } = require('./features/admin/adminVerifications.repository');
const { createAdminVerificationsService } = require('./features/admin/adminVerifications.service');
const { createAdminVerificationsRouter } = require('./features/admin/adminVerifications.route');
const { createAdminReportsRepository } = require('./features/admin/adminReports.repository');
const { createAdminReportsService } = require('./features/admin/adminReports.service');
const { createAdminReportsRouter } = require('./features/admin/adminReports.route');
const { createAdminUsersRepository } = require('./features/admin/adminUsers.repository');
const { createAdminUsersService } = require('./features/admin/adminUsers.service');
const { createAdminUsersRouter } = require('./features/admin/adminUsers.route');
const { createAdminCityStringsRepository } = require('./features/admin/adminCityStrings.repository');
const { createAdminCityStringsService } = require('./features/admin/adminCityStrings.service');
const { createAdminCityStringsRouter } = require('./features/admin/adminCityStrings.route');
const { createAdminBotFiltersRepository } = require('./features/admin/adminBotFilters.repository');
const { createAdminBotFiltersService } = require('./features/admin/adminBotFilters.service');
const { createAdminBotFiltersRouter } = require('./features/admin/adminBotFilters.route');
const { createFleetSyncRouter } = require('./features/fleetSync/fleetSync.route');
const { createMemberSyncRepository } = require('./features/memberSync/memberSync.repository');
const { createMemberSyncService } = require('./features/memberSync/memberSync.service');
const { createMemberSyncRouter } = require('./features/memberSync/memberSync.route');
const { createFinanceSyncRouter } = require('./features/financeSync/financeSync.route');
const { createForwarderFeedRepository } = require('./features/forwarderFeed/forwarderFeed.repository');
const { createForwarderFeedService } = require('./features/forwarderFeed/forwarderFeed.service');
const { createForwarderFeedRouter } = require('./features/forwarderFeed/forwarderFeed.route');
const { createAdminWaGroupsRepository } = require('./features/admin/adminWaGroups.repository');
const { createAdminWaGroupsService } = require('./features/admin/adminWaGroups.service');
const { createAdminWaGroupsRouter } = require('./features/admin/adminWaGroups.route');
const { createAdminWaInvitesRepository } = require('./features/admin/adminWaInvites.repository');
const { createAdminWaInvitesService } = require('./features/admin/adminWaInvites.service');
const { createAdminWaInvitesRouter } = require('./features/admin/adminWaInvites.route');
const { createAdminFuelRepository } = require('./features/admin/adminFuel.repository');
const { createAdminFuelService } = require('./features/admin/adminFuel.service');
const { createAdminFuelRouter } = require('./features/admin/adminFuel.route');
const { createAdminWaSessionsRepository } = require('./features/admin/adminWaSessions.repository');
const { createAdminWaSessionsService } = require('./features/admin/adminWaSessions.service');
const { createAdminWaSessionsRouter, createWaPairPublicRouter } = require('./features/admin/adminWaSessions.route');
const { createAdminBorderTaxRepository } = require('./features/admin/adminBorderTax.repository');
const { createAdminBorderTaxService } = require('./features/admin/adminBorderTax.service');
const { createAdminBorderTaxRouter } = require('./features/admin/adminBorderTax.route');
const { createFleetMirror } = require('./lib/fleetMirror');
const { createAdminUnresolvedRidesRepository } = require('./features/admin/adminUnresolvedRides.repository');
const { createAdminUnresolvedRidesService } = require('./features/admin/adminUnresolvedRides.service');
const { createAdminUnresolvedRidesRouter } = require('./features/admin/adminUnresolvedRides.route');
const { createAdminUserReportsRepository } = require('./features/admin/adminUserReports.repository');
const { createAdminUserReportsService } = require('./features/admin/adminUserReports.service');
const { createAdminUserReportsRouter } = require('./features/admin/adminUserReports.route');
const { createAdminStatsRepository } = require('./features/admin/adminStats.repository');
const { createAdminStatsService } = require('./features/admin/adminStats.service');
const { createAdminStatsRouter } = require('./features/admin/adminStats.route');
const { createAdminFounderPaymentsRepository } = require('./features/admin/adminFounderPayments.repository');
const { createAdminFounderPaymentsService } = require('./features/admin/adminFounderPayments.service');
const { createAdminFounderPaymentsRouter } = require('./features/admin/adminFounderPayments.route');
const { createAdminComplimentaryRepository } = require('./features/admin/adminComplimentary.repository');
const { createAdminComplimentaryService } = require('./features/admin/adminComplimentary.service');
const { createAdminComplimentaryRouter } = require('./features/admin/adminComplimentary.route');
const { createPasswordHasher } = require('./lib/passwordHasher');
const { createReferralsRepository } = require('./features/referrals/referrals.repository');
const { createReferralsService } = require('./features/referrals/referrals.service');
const { createReferralsRouter } = require('./features/referrals/referrals.route');
const { createAdminReferralsRepository } = require('./features/admin/adminReferrals.repository');
const { createAdminReferralsService } = require('./features/admin/adminReferrals.service');
const { createAdminReferralsRouter } = require('./features/admin/adminReferrals.route');
const { createAdminVehiclesRepository } = require('./features/admin/adminVehicles.repository');
const { createAdminVehiclesService } = require('./features/admin/adminVehicles.service');
const { createAdminVehiclesRouter } = require('./features/admin/adminVehicles.route');

/**
 * Assemble the Express application — pure wiring, no `listen` (server.js owns the
 * socket; tests drive the returned app via supertest). Everything is injected so
 * nothing here reads env or creates a connection (CLAUDE.md layering + testability).
 *
 * Shared deps (prisma, redis, jwt) are stashed on `app.locals` so the route
 * factories added in Steps 9–10 (`app.use('/api/v1', ...)`) reuse a single
 * instance of each. Step 8 mounts only `/ping` + an empty `/api/v1` router.
 *
 * @param {object} deps
 * @param {import('@prisma/client').PrismaClient} deps.prisma
 * @param {import('ioredis').Redis} deps.redis
 * @param {import('pino').Logger} deps.logger
 * @param {object} deps.config
 * @param {string[]} deps.config.corsOrigins
 * @param {{ secure: boolean }} deps.config.cookie
 * @param {{ accessSecret, refreshSecret, accessTtl, refreshTtl }} deps.config.jwt
 * @param {{ accessSecret, refreshSecret, accessTtl, refreshTtl }} deps.config.adminJwt
 *   - SEPARATE admin JWT secrets/TTLs (Step 24a, §6); a second createJwt instance.
 * @param {{ verifyOtpToken(idToken: string): Promise<{ phone: string }> }} deps.identity
 * @param {?object} [deps.smsOtp] - 2Factor client (OTP_PROVIDER=twofactor) or null
 * @param {?object} [deps.googleRoutes] - Google Routes client (GOOGLE_MAPS_SERVER_KEY) or null → straight-line fallback
 * @param {?{ phone: string, code: string }} [deps.testLogin] - Play-reviewer login
 * @param {import('ioredis').Redis} deps.subscriber - dedicated redis subscriber
 *   (a `redis.duplicate()`) backing the rides SSE fan-out; a subscriber-mode
 *   connection can't run normal commands, so it must be separate from `redis`.
 * @param {{ createOrder, getActiveSession, getPaymentState }} deps.cashfree - injected
 *   Cashfree PG vendor boundary (Phase 16.1); the subscription service depends only on
 *   this interface, never on HTTP details.
 * @param {{ generateAadhaarOtp, submitAadhaarOtp, verifyDl, verifyRc }} deps.surepass
 *   - injected Surepass KYC vendor boundary (Step 12); stub until incorporation.
 * @param {{ createChatDoc, appendMessage }} [deps.chatStore] - injected Firestore
 *   chat boundary (Step 14); the API is the sole writer to Firestore. Only the chat
 *   routes touch it, so other deploy/test harnesses may omit it.
 * @param {{ sendToTokens }} [deps.pushSender] - injected FCM boundary (Step 15).
 *   Only the push dispatcher uses it; harnesses that don't exercise dispatch omit it.
 * @param {import('ioredis').Redis} [deps.pushSubscriber] - dedicated subscriber
 *   (a second `redis.duplicate()`) backing the live city-targeted push fan-out. The
 *   dispatcher starts only when BOTH pushSubscriber and pushSender are provided.
 * @param {import('ioredis').Redis} [deps.forwarderSubscriber] - dedicated subscriber for the
 *   forwarder ride stream; the forwarder feed mounts only with it + config.forwarder.token.
 * @param {{ presignPut, presignGet, headObject, publicUrl }} [deps.uploads] - injected
 *   Cloudflare R2 boundary (Step 21a). Optional like chatStore/pushSender — only the
 *   uploads routes touch it, so harnesses that don't exercise uploads may omit it.
 * @param {{ capture: Function }} [deps.analytics] - PostHog server capture (Phase 40.1); no-op when omitted
 * @returns {import('express').Express}
 */
/** Caller ids for the request log (internal ids, not PII). */
const who = (req) => (req.user ? { userId: req.user.id } : req.admin ? { adminId: req.admin.id } : {});

function buildApp({ prisma, redis, logger, config, identity, smsOtp = null, testLogin = null, subscriber, cashfree, surepass, chatStore, pushSender, pushSubscriber, forwarderSubscriber, uploads, googleRoutes = null, analytics = { capture: () => {} } }) {
  const app = express();
  app.disable('x-powered-by');
  // Behind Nginx — trust the first proxy hop so client IP (rate limiting) and
  // protocol (secure-cookie decisions) are read from X-Forwarded-* correctly.
  app.set('trust proxy', 1);

  app.locals.prisma = prisma;
  app.locals.redis = redis;
  app.locals.jwt = createJwt(config.jwt);
  // Admin JWT (Step 24a) — a SECOND createJwt with separate secrets (§6). Optional in
  // buildApp wiring like chatStore/uploads: production ALWAYS supplies config.adminJwt
  // (serverEnvSchema requires ADMIN_JWT_* and exits if absent), so the only callers
  // that omit it are non-admin test harnesses, which simply don't mount /admin/auth.
  if (config.adminJwt) {
    app.locals.adminJwt = createJwt(config.adminJwt);
  }
  app.locals.config = config;

  // requestId first so every log line + error envelope can carry it.
  app.use(requestContext);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.id,
      // Health probes are high-frequency noise — don't log them.
      autoLogging: { ignore: (req) => req.url === '/ping' },
      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
      // who made the call (internal ids, not PII) — ties a driver's app activity to their filings (2026-11-23)
      // (not customProps: it needs pino-http's own pino build and threw on every request here)
      customSuccessObject: (req, _res, val) => ({ ...val, ...who(req) }),
      customErrorObject: (req, _res, _err, val) => ({ ...val, ...who(req) }),
      // Minimal serializers — NEVER log headers/cookies (JWT + PII, §10).
      serializers: {
        // Fuel queries carry the driver's GPS (lat/lng) — log the path only (privacy policy §2.3).
        req: (req) => ({ id: req.id, method: req.method, url: req.url.startsWith('/api/v1/fuel') ? req.url.split('?')[0] : req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins, credentials: true }));

  // Subscription service (Step 11). The webhook must read the RAW body for HMAC, so
  // it is mounted with express.raw() BEFORE the global express.json() below.
  // Referral rewards (Phase 22) run after every credit. A failure is logged and never fails
  // the payment. ponytail: no retry queue — the next paid referee or claim re-runs it.
  const referralsService = createReferralsService({ repo: createReferralsRepository({ prisma, redis }), pushSender, access: config.referrals });
  const onPaid = async (userId) => {
    try {
      await referralsService.rewardFor(userId);
    } catch (err) {
      logger.error({ err, userId }, 'referral reward failed');
    }
  };
  const subscriptionRepo = createSubscriptionRepository({ prisma, redis });
  // ₹25 border-tax fee (Phase 35.7): its btf_ orders settle through the same Cashfree webhook
  const borderTaxRepo = createBorderTaxRepository({ prisma, redis });
  const borderTaxFees = createBorderTaxFeeService({
    repo: createBorderTaxFeeRepository({ prisma, redis }), cashfree, config,
    findSub: borderTaxRepo.findSubscriptionByUserId, findPayer: subscriptionRepo.findPayer, analytics,
  });
  const subscriptionService = createSubscriptionService({ repo: subscriptionRepo, cashfree, config, onPaid, settleFee: borderTaxFees.settle, analytics });
  app.locals.subscriptionService = subscriptionService; // server.js runs the reconcile sweep on it
  app.use(
    '/api/v1/subscriptions/webhook',
    express.raw({ type: '*/*', limit: '100kb' }),
    createWebhookHandler({ service: subscriptionService }),
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // Deploy health check — root path, OUTSIDE /api/v1 (CLAUDE.md §11 probes /ping).
  app.get('/ping', (_req, res) => sendSuccess(res, { data: { status: 'ok' } }));

  // Shared cookie auth gate for the protected routers (auth routes are public).
  const authRepo = createAuthRepository({ prisma, redis });
  const requireAuth = createRequireAuth({ jwt: app.locals.jwt, getSessionId: authRepo.getSessionId });

  // Versioned API surface.
  const v1 = express.Router();

  // Auth (Step 9) — public.
  const authService = createAuthService({ repo: authRepo, jwt: app.locals.jwt, identity, smsOtp, testLogin, analytics });
  v1.use('/auth', createAuthRouter({ service: authService, config, requireAuth }));

  // Cities (Step 13) — authed typeahead for the post form + Step-18 filter bar.
  // Built before the admin block so Step-24e can reuse citiesService behind requireAdmin.
  const citiesRepo = createCitiesRepository({ prisma });
  const citiesService = createCitiesService({ repo: citiesRepo, redis });

  // Admin auth (Step 24a) — fully isolated: own JWT secret, own cookies, checks the
  // admin_users table only (CLAUDE.md §6). requireAdmin gates the 24b–24e admin
  // feature routers. Password hashing via the bcryptjs boundary. Mounted only when
  // config.adminJwt is present (always true in production — see app.locals above).
  if (app.locals.adminJwt) {
    const requireAdmin = createRequireAdmin({ jwt: app.locals.adminJwt });
    const adminAuthRepo = createAdminAuthRepository({ prisma, redis });
    const adminAuthService = createAdminAuthService({ repo: adminAuthRepo, jwt: app.locals.adminJwt, hasher: createPasswordHasher() });
    v1.use('/admin/auth', createAdminAuthRouter({ service: adminAuthService, config, requireAdmin }));

    // Dashboard stats (Step 24a) — queue counts + today's ride count for the landing page.
    const adminStatsRepo = createAdminStatsRepository({ prisma });
    const adminStatsService = createAdminStatsService({ repo: adminStatsRepo });
    v1.use('/admin/stats', createAdminStatsRouter({ service: adminStatsService, requireAdmin }));

    // Founder payments: credit ₹149 paid from a founder collection account to the real member.
    const adminFounderPaymentsService = createAdminFounderPaymentsService({
      repo: createAdminFounderPaymentsRepository({ prisma, redis }),
      onPaid,
      r2: uploads,
    });
    v1.use('/admin/founder-payments', createAdminFounderPaymentsRouter({ service: adminFounderPaymentsService, requireAdmin }));

    // Free members (barter/help): plan time without payment, left out of analytics.
    const adminComplimentaryService = createAdminComplimentaryService({
      repo: createAdminComplimentaryRepository({ prisma, redis }),
      r2: uploads,
    });
    v1.use('/admin/complimentary', createAdminComplimentaryRouter({ service: adminComplimentaryService, requireAdmin }));

    // Referrals (Phase 22) — read-only list + totals + rollout state.
    const adminReferralsService = createAdminReferralsService({ repo: createAdminReferralsRepository({ prisma }), access: config.referrals, r2: uploads });
    v1.use('/admin/referrals', createAdminReferralsRouter({ service: adminReferralsService, requireAdmin }));
    const adminVehiclesService = createAdminVehiclesService({ repo: createAdminVehiclesRepository({ prisma }), r2: uploads });
    v1.use('/admin/vehicles', createAdminVehiclesRouter({ service: adminVehiclesService, requireAdmin }));

    // Verifications queue (Step 24b) — submitted DL/RC review + manual driver badge.
    // `uploads` is the optional R2 client (presignGet for private KYC images); when
    // absent (non-admin/test harnesses) image URLs resolve to null, never an error.
    const adminVerificationsRepo = createAdminVerificationsRepository({ prisma });
    const adminVerificationsService = createAdminVerificationsService({ repo: adminVerificationsRepo, r2: uploads });
    v1.use('/admin/verifications', createAdminVerificationsRouter({ service: adminVerificationsService, requireAdmin }));

    // Ride reports moderation (Step 24c) — dismiss/remove on bot + posted-ride reports.
    // r2=uploads presigns the user-supplied screenshot (§12); null when R2 absent.
    const adminReportsRepo = createAdminReportsRepository({ prisma });
    const adminReportsService = createAdminReportsService({ repo: adminReportsRepo, r2: uploads });
    v1.use('/admin/reports', createAdminReportsRouter({ service: adminReportsService, requireAdmin }));

    // User management (Step 24d) — searchable directory + flag-only soft-delete/restore.
    const adminUsersRepo = createAdminUsersRepository({ prisma });
    const adminUsersService = createAdminUsersService({ repo: adminUsersRepo, r2: uploads, borderTax: createAdminBorderTaxRepository({ prisma, redis }) });
    v1.use('/admin/users', createAdminUsersRouter({ service: adminUsersService, requireAdmin }));

    // City-string resolution (Step 24e) — admin clears unresolved_city_strings by
    // writing manual aliases (feeds CityResolverService) or dismissing junk; the
    // /cities sub-route reuses citiesService behind requireAdmin for the picker.
    const adminCityStringsRepo = createAdminCityStringsRepository({ prisma });
    const adminCityStringsService = createAdminCityStringsService({ repo: adminCityStringsRepo });
    v1.use('/admin/city-strings', createAdminCityStringsRouter({ service: adminCityStringsService, citiesService, requireAdmin }));

    // Bot filter editor (Phase 17.4): writes notify easecab-bot to hot-reload, and
    // blocks are replayed to the fleet control panels in config.fleet.peers (17.5).
    const adminBotFiltersRepo = createAdminBotFiltersRepository({ prisma });
    const fleetPeers = (config.fleet && config.fleet.peers) || [];
    const adminBotFiltersService = createAdminBotFiltersService({
      repo: adminBotFiltersRepo, redis, logger,
      fleet: fleetPeers.length > 0 ? createFleetMirror({ peers: fleetPeers }) : undefined,
    });
    v1.use('/admin/bot-filters', createAdminBotFiltersRouter({ service: adminBotFiltersService, requireAdmin }));
    // WhatsApp groups (Phase 18): switch which groups easecab-bot reads rides from.
    const adminWaGroupsRepo = createAdminWaGroupsRepository({ prisma });
    const adminWaGroupsService = createAdminWaGroupsService({ repo: adminWaGroupsRepo, redis, logger });
    v1.use('/admin/wa-groups', createAdminWaGroupsRouter({ service: adminWaGroupsService, requireAdmin }));
    // Group links (Phase 29): chat.whatsapp.com invites the bot caught, to join or avoid.
    const adminWaInvitesService = createAdminWaInvitesService({
      repo: createAdminWaInvitesRepository({ prisma }), groupsRepo: adminWaGroupsRepo, redis,
    });
    v1.use('/admin/wa-invites', createAdminWaInvitesRouter({ service: adminWaInvitesService, requireAdmin }));
    // Fuel stations (Phase 30): driver-added stations + driver reports to review.
    const adminFuelService = createAdminFuelService({ repo: createAdminFuelRepository({ prisma }) });
    v1.use('/admin/fuel', createAdminFuelRouter({ service: adminFuelService, requireAdmin }));
    // WhatsApp sessions (Phase 25): add / name / pause / pair the numbers easecab-bot runs,
    // plus the public share page someone remote scans the QR from (token-gated).
    const adminWaSessionsService = createAdminWaSessionsService({
      repo: createAdminWaSessionsRepository({ prisma }), redis, logger,
    });
    v1.use('/admin/wa-sessions', createAdminWaSessionsRouter({ service: adminWaSessionsService, requireAdmin }));
    v1.use('/wa-pair', createWaPairPublicRouter({ service: adminWaSessionsService, redis }));
    // Border tax (Phase 26.8): filings list + receipts, and the per-state on/off switch.
    const adminBorderTaxService = createAdminBorderTaxService({ repo: createAdminBorderTaxRepository({ prisma, redis }), r2: uploads, logger });
    v1.use('/admin/border-tax', createAdminBorderTaxRouter({ service: adminBorderTaxService, requireAdmin }));

    // Inbound fleet peer API — mounted only when FLEET_SYNC_TOKEN is set.
    if (config.fleet && config.fleet.syncToken) {
      v1.use('/fleet', createFleetSyncRouter({
        service: adminBotFiltersService, repo: adminBotFiltersRepo, token: config.fleet.syncToken, redis, logger,
      }));
    }

    // Read-only member sync for the WhatsApp manager bots — mounted only when MEMBER_SYNC_TOKEN is set.
    if (config.memberSync && config.memberSync.token) {
      v1.use('/member-sync', createMemberSyncRouter({
        service: createMemberSyncService({ repo: createMemberSyncRepository({ prisma }) }),
        token: config.memberSync.token, redis, logger,
      }));
    }

    // Read-only daily earnings for the finance panel — mounted only when FINANCE_SYNC_TOKEN is set.
    if (config.financeSync && config.financeSync.token) {
      v1.use('/finance-sync', createFinanceSyncRouter({
        repo: createAdminStatsRepository({ prisma }), token: config.financeSync.token, redis, logger,
      }));
    }

    // Read-only bot-ride feed (SSE + catch-up) for the external group forwarder — mounted
    // only when FORWARDER_TOKEN is set; its own dedicated subscriber, like pushDispatcher.
    if (config.forwarder && config.forwarder.token && forwarderSubscriber) {
      const forwarderFeed = createForwarderFeedService({
        repo: createForwarderFeedRepository({ prisma }), subscriber: forwarderSubscriber, logger,
      });
      forwarderFeed.start().catch((err) => logger.error({ err: err.message }, 'forwarder feed subscribe failed'));
      app.locals.forwarderFeed = forwarderFeed;
      v1.use('/internal/forwarder', createForwarderFeedRouter({ service: forwarderFeed, token: config.forwarder.token, redis, logger }));
    }

    // Unresolved-rides queue — live bot rides the CityResolver left without a
    // pickup/drop city; admin fills the missing FK (reusing the /cities picker) or
    // hides the ride. Distinct from city-strings: a per-ride fix, not a resolver alias.
    const adminUnresolvedRidesRepo = createAdminUnresolvedRidesRepository({ prisma });
    const adminUnresolvedRidesService = createAdminUnresolvedRidesService({ repo: adminUnresolvedRidesRepo });
    v1.use('/admin/unresolved-rides', createAdminUnresolvedRidesRouter({ service: adminUnresolvedRidesService, citiesService, requireAdmin }));

    const adminUserReportsService = createAdminUserReportsService({ repo: createAdminUserReportsRepository({ prisma }), r2: uploads });
    v1.use('/admin/user-reports', createAdminUserReportsRouter({ service: adminUserReportsService, requireAdmin }));
  }

  // Uploads (Step 21a) — built early because the report (rides/posted-rides), profile-DP,
  // and image-attach paths all consume its verifyUpload gate. R2 boundary injected as
  // `uploads` (optional); bytes go direct to R2, never here (§8/§12).
  const uploadsService = createUploadsService({ r2: uploads });

  // Rides (Step 10) — authed. One SSE fan-out (backed by `subscriber`) serves all
  // stream clients; start the subscription now and stash it for graceful shutdown.
  const ridesRepo = createRidesRepository({ prisma, redis });
  const ridesService = createRidesService({ repo: ridesRepo, uploads: uploadsService });
  const rideFeed = createRideFeed({ subscriber, repo: ridesRepo, logger });
  rideFeed.start().catch((err) => logger.error({ err: err.message }, 'rides SSE subscribe failed'));
  app.locals.rideFeed = rideFeed;
  v1.use('/rides', createRidesRouter({ service: ridesService, feed: rideFeed, requireAuth }));

  // Subscriptions (Step 11) — authed checkout/verify/me (webhook mounted above).
  v1.use('/subscriptions', createSubscriptionRouter({ service: subscriptionService, requireAuth }));
  // Referrals (Phase 22) — Refer & Earn overview + "who referred you?" claim.
  v1.use('/referrals', createReferralsRouter({ service: referralsService, requireAuth }));

  // Verification (Step 12) — authed Surepass KYC flows (aadhaar otp/verify, dl, rc, me).
  // Phase 19: mounted only when VERIFICATION_ENABLED — v1 does no KYC at all, so the
  // Surepass-backed routes stay unreachable rather than deleted.
  if (config.verificationEnabled) {
    const verificationRepo = createVerificationRepository({ prisma, redis });
    const verificationService = createVerificationService({ repo: verificationRepo, surepass });
    v1.use('/verification', createVerificationRouter({ service: verificationService, requireAuth }));
  }

  // Cities (Step 13) — mount the authed typeahead (citiesService built above).
  v1.use('/cities', createCitiesRouter({ service: citiesService, requireAuth }));

  // Posted rides (Step 13) — authed app-native posts (24h TTL); KYC-gated create,
  // subscription-gated contact. The free-text parser (Step 20) reuses the shared
  // CityResolver + extractors to turn a pasted message into a draft preview.
  const postedRidesRepo = createPostedRidesRepository({ prisma, redis });
  const postedRidesService = createPostedRidesService({ repo: postedRidesRepo, logger, uploads: uploadsService, requireKyc: config.verificationEnabled });
  const postParser = createPostParser({
    repo: postedRidesRepo,
    resolver: createCityResolver({ prisma, redis, logger }),
    logger,
  });
  v1.use('/posted-rides', createPostedRidesRouter({ service: postedRidesService, parser: postParser, requireAuth }));

  // Group Mode (Phase 31) — paid WhatsApp-style rides view: settings + open feeds + chat-list summary.
  v1.use('/group-mode', createGroupModeRouter({ service: createGroupModeService({ repo: createGroupModeRepository({ prisma, redis }) }), requireAuth }));

  // Uploads (Step 21a) — authed presigned-POST issuance for DP/car/KYC/report images.
  // Service built above (consumed by the report + me paths); just mount the router here.
  v1.use('/uploads', createUploadsRouter({ service: uploadsService, requireAuth }));

  // My Rides → Contacted (Step 19) + profile read/update + image-attach (Step 21b).
  const meRepo = createMeRepository({ prisma });
  const meService = createMeService({ repo: meRepo, uploads: uploadsService });
  v1.use('/me', createMeRouter({ service: meService, requireAuth, cookieSecure: config.cookie.secure }));

  // Public poster profile (T3-2) — read-only, no PII; opened by tapping another user.
  const usersService = createUsersService({ repo: createUsersRepository({ prisma, redis }), uploads: uploadsService });
  v1.use('/users', createUsersRouter({ service: usersService, requireAuth }));

  // Chat (Step 14) — authed 1:1 chat per verified ride contact. API is the sole
  // writer to both Postgres (durable) and Firestore (realtime, via chatStore).
  const chatRepo = createChatRepository({ prisma, redis });
  const chatService = createChatService({ repo: chatRepo, chatStore, uploads: uploadsService });
  v1.use('/chats', createChatRouter({ service: chatService, requireAuth }));

  // Blocks (P12-4c) — authed user-to-user block; chat-scoped enforcement lives in
  // the chat service (open/send check isBlockedBetween).
  const blocksService = createBlocksService({ repo: createBlocksRepository({ prisma }) });
  v1.use('/blocks', createBlocksRouter({ service: blocksService, requireAuth }));

  // Fuel station finder (Phase 30): nearest CNG/petrol/diesel + driver contributions.
  const fuelService = createFuelService({ repo: createFuelRepository({ prisma, redis }), routes: googleRoutes, logger });
  v1.use('/fuel', createFuelRouter({ service: fuelService, requireAuth, redis }));

  const borderTaxService = createBorderTaxService({ repo: borderTaxRepo, logger, r2: uploads, fees: borderTaxFees });
  v1.use('/border-tax', createBorderTaxRouter({ service: borderTaxService, fees: borderTaxFees, estimate: createBorderTaxEstimateService({ repo: borderTaxRepo }), requireAuth }));

  // Push (Step 15) — authed FCM token registration + per-source notification
  // preferences. The live city-targeted fan-out runs via a dedicated subscriber,
  // started only when BOTH it and the FCM sender are provided (other harnesses omit
  // them, exactly like chatStore — the routes themselves never touch pushSender).
  const pushRepo = createPushRepository({ prisma, redis });
  const pushService = createPushService({ repo: pushRepo, pushSender });
  v1.use('/push', createPushRouter({ service: pushService, requireAuth }));
  if (pushSubscriber && pushSender) {
    const pushDispatcher = createPushDispatcher({ subscriber: pushSubscriber, service: pushService, logger });
    pushDispatcher.start().catch((err) => logger.error({ err: err.message }, 'push dispatcher subscribe failed'));
    app.locals.pushDispatcher = pushDispatcher;
  }
  // Renewal reminder push (Phase 21.3) — server.js runs the sweep on an interval.
  if (pushSender) app.locals.renewalReminder = createRenewalReminderService({ repo: pushRepo, pushSender });

  // Vehicle papers (Phase 32): lookups run on the botuser node(s); root only queues + stores.
  // Absent config.vehicleLookup (test harnesses) → stub client.
  const vehiclesRepo = createVehiclesRepository(prisma);
  const lookupClient = createLookupClient({ nodes: config.vehicleLookup?.nodes, secret: config.vehicleLookup?.secret, stub: config.vehicleLookup?.stub ?? true });
  const isMember = async (userId) => (await subscriptionService.getStatus(userId)).isActive;
  const hasAccess = async (userId) => (await subscriptionService.getStatus(userId)).hasAccess;
  const incr = (parts, windowSec) => fixedWindowIncr(redis, redisKey('rl', ...parts), windowSec);
  const challansRepo = createChallansRepository(prisma);
  const challansService = createChallansService({ repo: challansRepo, r2: uploads || null, incr });
  const vehiclesService = createVehiclesService({ repo: vehiclesRepo, lookup: lookupClient, isMember: hasAccess, incr, onChallanOff: (id) => challansService.dropIfUnwatched(id) });
  v1.use('/vehicles', createVehiclesRouter({ service: vehiclesService, requireAuth }));
  v1.use('/challans', createChallansRouter({ service: challansService, requireAuth }));
  app.locals.challanPump = createChallanPump({ repo: challansRepo, lookup: lookupClient, service: challansService, logger });
  app.locals.vehicleLookupPump = createVehicleLookupPump({
    repo: vehiclesRepo, lookup: lookupClient, service: vehiclesService, logger,
    notifyFound: (userIds, regnNo) => (pushSender ? notifyPapersReady({ userIds, regnNo, pushRepo, pushSender }) : Promise.resolve()),
  });
  if (pushSender) app.locals.vehicleReminder = createVehicleReminderService({ repo: vehiclesRepo, pushRepo, pushSender, isMember, logger });

  app.use('/api/v1', v1);

  // Terminal: unmatched route -> 404, then the single global error handler.
  app.use(notFound);
  app.use(createErrorHandler({ logger }));

  return app;
}

module.exports = { buildApp };
