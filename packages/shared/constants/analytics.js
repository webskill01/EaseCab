'use strict';

/**
 * PostHog product analytics (Phase 40.1). Event names are shared so the web app and
 * the API never drift. No PII ever goes in an event or person property: the person
 * is the internal user id; `admin_url` links to the admin panel for the rest.
 */
const ANALYTICS_EVENT = Object.freeze({
  // server-side (packages/api)
  SIGNUP_COMPLETED: 'signup_completed',
  PAYMENT_COMPLETED: 'payment_completed',
  // client-side (apps/web)
  PAYWALL_SHOWN: 'paywall_shown',
  CHECKOUT_STARTED: 'checkout_started',
  CONTACT_TAPPED: 'contact_tapped',
  RIDE_POSTED: 'ride_posted',
  BT_STARTED: 'bt_started',
  BT_FARE_ANSWERED: 'bt_fare_answered',
  TOUR_STARTED: 'tour_started',
  TOUR_FINISHED: 'tour_finished',
  TOUR_SKIPPED: 'tour_skipped',
  OTP_SENT: 'otp_sent',
  OTP_VERIFIED: 'otp_verified',
  LOGIN_FAILED: 'login_failed',
  CITY_FILTER_CHANGED: 'city_filter_changed',
  INSTALL_GUIDE_OPENED: 'install_guide_opened',
  INSTALL_SHARE_TAPPED: 'install_share_tapped',
});

/** `kind` on payment_completed / `plan` on checkout_started. */
const ANALYTICS_PAYMENT_KIND = Object.freeze({
  MEMBERSHIP: 'membership',
  DAY_PASS: 'day_pass',
  BT_FEE: 'bt_fee',
});

/** `plan` person property, from /subscriptions/me. */
const ANALYTICS_PLAN = Object.freeze({ MEMBER: 'member', PASS: 'pass', NONE: 'none' });

const ANALYTICS = Object.freeze({
  // EU cloud; the web app reaches it through its own /ingest rewrite (ad blockers).
  HOST: 'https://eu.i.posthog.com',
  ASSETS_HOST: 'https://eu-assets.i.posthog.com',
  UI_HOST: 'https://eu.posthog.com',
  PROXY_PATH: '/ingest',
  ADMIN_USER_URL: 'https://admin.easecab.com/users/',
  SERVER_TIMEOUT_MS: 3000,
});

module.exports = { ANALYTICS_EVENT, ANALYTICS_PAYMENT_KIND, ANALYTICS_PLAN, ANALYTICS };
