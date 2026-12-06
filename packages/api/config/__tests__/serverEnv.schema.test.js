'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseServerEnv } = require('../env.schema');

// 32+ char secrets (schema floor — short secrets are trivially brute-forced).
const SECRET_A = 'a'.repeat(32);
const SECRET_B = 'b'.repeat(40);
// Admin JWT secrets — separate from the user ones (CLAUDE.md §6).
const ADMIN_SECRET_A = 'c'.repeat(32);
const ADMIN_SECRET_B = 'd'.repeat(40);

// BASE includes the full required server env (Phase 3 Step 9 added FIREBASE_* fields).
// Tests that exercise "missing required field" spread BASE and delete/override the target.
const BASE = Object.freeze({
  DATABASE_URL: 'postgresql://u:p@host:6543/db?pgbouncer=true',
  REDIS_URL: 'redis://127.0.0.1:6379',
  JWT_ACCESS_SECRET: SECRET_A,
  JWT_REFRESH_SECRET: SECRET_B,
  ADMIN_JWT_ACCESS_SECRET: ADMIN_SECRET_A,
  ADMIN_JWT_REFRESH_SECRET: ADMIN_SECRET_B,
  FIREBASE_PROJECT_ID: 'easecab-test',
  FIREBASE_CLIENT_EMAIL: 'svc@easecab-test.iam.gserviceaccount.com',
  FIREBASE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----\\n',
  CASHFREE_APP_ID: 'TEST_abc123',
  CASHFREE_SECRET_KEY: 'x'.repeat(16),
  SUREPASS_TOKEN: 't'.repeat(16),
  R2_ACCOUNT_ID: 'acc_test',
  R2_ACCESS_KEY_ID: 'akid_test',
  R2_SECRET_ACCESS_KEY: 's'.repeat(16),
  R2_BUCKET: 'easecab-test',
  R2_PUBLIC_BASE_URL: 'https://cdn.easecab.com',
});

test('accepts valid server env and freezes the result', () => {
  const r = parseServerEnv(BASE);
  assert.equal(r.success, true);
  assert.equal(r.data.JWT_ACCESS_SECRET, SECRET_A);
  assert.ok(Object.isFrozen(r.data));
});

test('still inherits the base contract (missing DATABASE_URL fails)', () => {
  const r = parseServerEnv({ ...BASE, DATABASE_URL: undefined });
  assert.equal(r.success, false);
  assert.ok(r.errors.some((e) => e.startsWith('DATABASE_URL')));
});

test('applies server defaults (NODE_ENV, PORT, TTLs, CORS) when omitted', () => {
  const r = parseServerEnv(BASE);
  assert.equal(r.success, true);
  assert.equal(r.data.NODE_ENV, 'development');
  assert.equal(r.data.PORT, 4000);
  assert.equal(r.data.JWT_ACCESS_TTL, '15m');
  assert.equal(r.data.JWT_REFRESH_TTL, '30d');
  // CORS_ORIGINS is parsed into a trimmed array of the three prod origins.
  assert.deepEqual(r.data.CORS_ORIGINS, [
    'https://easecab.com',
    'https://api.easecab.com',
    'https://admin.easecab.com',
  ]);
});

test('coerces PORT and splits CORS_ORIGINS csv into a trimmed array', () => {
  const r = parseServerEnv({
    ...BASE,
    PORT: '4100',
    CORS_ORIGINS: 'http://localhost:3000, https://easecab.com ',
  });
  assert.equal(r.success, true);
  assert.equal(r.data.PORT, 4100);
  assert.deepEqual(r.data.CORS_ORIGINS, ['http://localhost:3000', 'https://easecab.com']);
});

test('rejects a JWT_ACCESS_SECRET shorter than 32 chars, naming it (no value leaked)', () => {
  const r = parseServerEnv({ ...BASE, JWT_ACCESS_SECRET: 'short' });
  assert.equal(r.success, false);
  assert.ok(r.errors.some((e) => e.startsWith('JWT_ACCESS_SECRET')));
  assert.ok(!r.errors.some((e) => e.includes('short')));
});

test('rejects a missing JWT_REFRESH_SECRET, naming it', () => {
  const r = parseServerEnv({ ...BASE, JWT_REFRESH_SECRET: undefined });
  assert.equal(r.success, false);
  assert.ok(r.errors.some((e) => e.startsWith('JWT_REFRESH_SECRET')));
});

test('rejects an invalid NODE_ENV, naming it', () => {
  const r = parseServerEnv({ ...BASE, NODE_ENV: 'staging' });
  assert.equal(r.success, false);
  assert.ok(r.errors.some((e) => e.startsWith('NODE_ENV')));
});

test('COOKIE_SECURE: unset → undefined; "true"/"false" → boolean (Phase 9c demo override)', () => {
  // Unset → undefined so server.js falls back to the NODE_ENV default.
  assert.equal(parseServerEnv(BASE).data.COOKIE_SECURE, undefined);
  // Explicit true/false are coerced to real booleans (false must stay honoured).
  assert.equal(parseServerEnv({ ...BASE, COOKIE_SECURE: 'true' }).data.COOKIE_SECURE, true);
  assert.equal(parseServerEnv({ ...BASE, COOKIE_SECURE: 'false' }).data.COOKIE_SECURE, false);
  // Anything else is rejected, naming the var.
  const bad = parseServerEnv({ ...BASE, COOKIE_SECURE: 'yes' });
  assert.equal(bad.success, false);
  assert.ok(bad.errors.some((e) => e.startsWith('COOKIE_SECURE')));
});

test('serverEnvSchema requires the FIREBASE_* credentials', () => {
  // Build a base that has every required field EXCEPT the Firebase ones.
  const baseNoFirebase = {
    DATABASE_URL: BASE.DATABASE_URL,
    REDIS_URL: BASE.REDIS_URL,
    JWT_ACCESS_SECRET: BASE.JWT_ACCESS_SECRET,
    JWT_REFRESH_SECRET: BASE.JWT_REFRESH_SECRET,
    ADMIN_JWT_ACCESS_SECRET: BASE.ADMIN_JWT_ACCESS_SECRET,
    ADMIN_JWT_REFRESH_SECRET: BASE.ADMIN_JWT_REFRESH_SECRET,
  };
  // Missing all FIREBASE_* → fail
  assert.equal(parseServerEnv(baseNoFirebase).success, false);
  // With them → success, private key preserved verbatim (newline restore happens in firebaseAdmin)
  const ok = parseServerEnv({
    ...baseNoFirebase,
    FIREBASE_PROJECT_ID: 'easecab',
    FIREBASE_CLIENT_EMAIL: 'svc@easecab.iam.gserviceaccount.com',
    FIREBASE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----\\n',
    CASHFREE_APP_ID: BASE.CASHFREE_APP_ID,
    CASHFREE_SECRET_KEY: BASE.CASHFREE_SECRET_KEY,
    SUREPASS_TOKEN: BASE.SUREPASS_TOKEN,
    R2_ACCOUNT_ID: BASE.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: BASE.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: BASE.R2_SECRET_ACCESS_KEY,
    R2_BUCKET: BASE.R2_BUCKET,
    R2_PUBLIC_BASE_URL: BASE.R2_PUBLIC_BASE_URL,
  });
  assert.equal(ok.success, true);
  assert.equal(ok.data.FIREBASE_PROJECT_ID, 'easecab');
});

test('serverEnvSchema requires the R2 upload credentials', () => {
  const r = parseServerEnv({ ...BASE, R2_ACCOUNT_ID: undefined });
  assert.equal(r.success, false);
  assert.ok(r.errors.some((e) => e.startsWith('R2_ACCOUNT_ID')));
});

test('serverEnvSchema requires ADMIN_JWT secrets ≥32 chars and defaults the TTLs', () => {
  const ok = parseServerEnv(BASE);
  assert.equal(ok.success, true);
  assert.equal(ok.data.ADMIN_JWT_ACCESS_SECRET, ADMIN_SECRET_A);
  assert.equal(ok.data.ADMIN_JWT_ACCESS_TTL, '15m');
  assert.equal(ok.data.ADMIN_JWT_REFRESH_TTL, '7d');

  const bad = parseServerEnv({ ...BASE, ADMIN_JWT_ACCESS_SECRET: 'short' });
  assert.equal(bad.success, false);
  assert.ok(bad.errors.some((e) => e.startsWith('ADMIN_JWT_ACCESS_SECRET')));
  assert.ok(!bad.errors.some((e) => e.includes('short')));

  const missing = parseServerEnv({ ...BASE, ADMIN_JWT_REFRESH_SECRET: undefined });
  assert.equal(missing.success, false);
  assert.ok(missing.errors.some((e) => e.startsWith('ADMIN_JWT_REFRESH_SECRET')));
});

test('FLEET_PEERS defaults to [] and parses a JSON peer list', () => {
  assert.deepEqual(parseServerEnv(BASE).data.FLEET_PEERS, []);
  const peers = [{ name: 'fleet', url: 'https://control.example.com', token: 'tok' }];
  assert.deepEqual(parseServerEnv({ ...BASE, FLEET_PEERS: JSON.stringify(peers) }).data.FLEET_PEERS, peers);
});

test('FLEET_PEERS rejects bad JSON or a bad peer, naming the var only', () => {
  for (const bad of ['not json', '[{"name":"x","url":"nope","token":"t"}]', '[{"name":"x","url":"http://p.example","token":"t"}]']) {
    const r = parseServerEnv({ ...BASE, FLEET_PEERS: bad });
    assert.equal(r.success, false);
    assert.ok(r.errors.some((e) => e.startsWith('FLEET_PEERS')));
  }
});

test('FLEET_SYNC_TOKEN is optional but floored at 32 chars', () => {
  assert.equal(parseServerEnv(BASE).data.FLEET_SYNC_TOKEN, undefined);
  assert.equal(parseServerEnv({ ...BASE, FLEET_SYNC_TOKEN: 'short' }).success, false);
});

test('Cashfree App ID must match CASHFREE_ENV unless stubbed (security-review L1)', () => {
  assert.equal(parseServerEnv({ ...BASE, CASHFREE_ENV: 'production' }).success, false); // TEST id in prod
  assert.equal(parseServerEnv({ ...BASE, CASHFREE_APP_ID: '12345abc', CASHFREE_ENV: 'sandbox' }).success, false);
  assert.equal(parseServerEnv({ ...BASE, CASHFREE_APP_ID: '12345abc', CASHFREE_ENV: 'production' }).success, true);
  assert.equal(parseServerEnv({ ...BASE, CASHFREE_ENV: 'production', CASHFREE_STUB: 'true' }).success, true);
});

test('OTP_PROVIDER defaults to firebase; twofactor requires TWOFACTOR_API_KEY', () => {
  assert.equal(parseServerEnv({ ...BASE }).data.OTP_PROVIDER, 'firebase');
  const missing = parseServerEnv({ ...BASE, OTP_PROVIDER: 'twofactor' });
  assert.equal(missing.success, false);
  assert.match(missing.errors.join(), /TWOFACTOR_API_KEY/);
  assert.equal(parseServerEnv({ ...BASE, OTP_PROVIDER: 'twofactor', TWOFACTOR_API_KEY: 'k'.repeat(36) }).success, true);
});

test('VEHICLE_LOOKUP_STUB defaults true; false requires LOOKUP_NODES + LOOKUP_SECRET', () => {
  const ok = parseServerEnv({ ...BASE });
  assert.equal(ok.success, true);
  assert.equal(ok.data.VEHICLE_LOOKUP_STUB, true);
  assert.deepEqual(ok.data.LOOKUP_NODES, []);
  const off = parseServerEnv({ ...BASE, VEHICLE_LOOKUP_STUB: 'false' });
  assert.equal(off.success, false);
  assert.match(off.errors.join(), /LOOKUP_NODES/);
  const live = { ...BASE, VEHICLE_LOOKUP_STUB: 'false', LOOKUP_NODES: 'http://a:4100, http://b:4100', LOOKUP_SECRET: 's'.repeat(32) };
  assert.deepEqual(parseServerEnv(live).data.LOOKUP_NODES, ['http://a:4100', 'http://b:4100']);
  assert.equal(parseServerEnv({ ...live, LOOKUP_SECRET: undefined }).success, false);
});

test('OTP_TEST_PHONE and OTP_TEST_CODE must be set together', () => {
  const half = parseServerEnv({ ...BASE, OTP_TEST_PHONE: '+919876543210' });
  assert.equal(half.success, false);
  assert.equal(parseServerEnv({ ...BASE, OTP_TEST_PHONE: '+919876543210', OTP_TEST_CODE: '424242' }).success, true);
});

test('FORWARDER_TOKEN is optional outside production, required (32+) in production', () => {
  assert.equal(parseServerEnv(BASE).success, true);
  assert.deepEqual(parseServerEnv({ ...BASE, NODE_ENV: 'production' }).errors, ['FORWARDER_TOKEN: required in production']);
  assert.equal(parseServerEnv({ ...BASE, NODE_ENV: 'production', FORWARDER_TOKEN: 'short' }).success, false);
  assert.equal(parseServerEnv({ ...BASE, NODE_ENV: 'production', FORWARDER_TOKEN: 'f'.repeat(40) }).success, true);
});

test('BACKGROUND_JOBS: off by default; on refuses fake lookups or a fake file store', () => {
  assert.equal(parseServerEnv(BASE).data.BACKGROUND_JOBS, false);
  const real = { ...BASE, VEHICLE_LOOKUP_STUB: 'false', LOOKUP_NODES: 'http://10.0.0.1:4100', LOOKUP_SECRET: 'k'.repeat(32), R2_STUB: 'false' };
  assert.equal(parseServerEnv({ ...real, BACKGROUND_JOBS: 'true' }).data.BACKGROUND_JOBS, true);
  for (const bad of [{ VEHICLE_LOOKUP_STUB: 'true' }, { R2_STUB: 'true' }]) {
    const r = parseServerEnv({ ...real, BACKGROUND_JOBS: 'true', ...bad });
    assert.equal(r.success, false);
    assert.match(r.errors[0], /BACKGROUND_JOBS/);
  }
});
