'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ERROR_CODES } = require('@easecab/shared');
const { createReferralsService } = require('../referrals.service');

const NOW = new Date('2026-10-20T06:00:00Z').getTime();
const DAY = 86_400_000;

function fakeRepo(over = {}) {
  const calls = { granted: null, set: null, pushed: null };
  const repo = {
    calls,
    incrClaimAttempts: async () => 1,
    findClaimant: async () => ({ id: 'me', phone: '+919000000001', createdAt: new Date(NOW - DAY), referredById: null }),
    findReferrer: async () => ({ id: 'ref', name: 'SUNIL', phone: '+919877669671' }),
    setReferrer: async (a) => { calls.set = a; return true; },
    findReferrerId: async () => 'ref',
    listUnrewardedPaidReferees: async () => [],
    findSubscription: async () => null,
    grantReward: async (a) => { calls.granted = a; return true; },
    invalidateSubCache: async () => {},
    listDeviceTokens: async () => ['t1'],
    ...over,
  };
  return repo;
}
const ALL = { all: true, phones: [] };
const pushSender = (calls) => ({ async sendToTokens(a) { calls.pushed = a; return { successCount: 1, staleTokens: [] }; } });

test('rewardFor: nothing until 2 referees have paid', async () => {
  const repo = fakeRepo({ listUnrewardedPaidReferees: async () => ['a'] });
  assert.deepEqual(await createReferralsService({ access: ALL, repo }).rewardFor('a'), { months: 0 });
  assert.equal(repo.calls.granted, null);
});

test('rewardFor: 2 paid referees → +30 days, both spent, push sent', async () => {
  const repo = fakeRepo({ listUnrewardedPaidReferees: async () => ['a', 'b', 'c'] });
  const out = await createReferralsService({ access: ALL, repo, pushSender: pushSender(repo.calls) }).rewardFor('b');
  assert.deepEqual(out, { months: 1 });
  assert.deepEqual(repo.calls.granted.refereeIds, ['a', 'b']); // c waits for a partner
  const days = (repo.calls.granted.newExpiresAt - Date.now()) / DAY;
  assert.ok(days > 29.9 && days <= 30);
  assert.equal(repo.calls.pushed.data.url, '/refer');
});

test('rewardFor: 4 paid referees at once → 2 months stacked on an active plan', async () => {
  const expiresAt = new Date(Date.now() + 10 * DAY);
  const repo = fakeRepo({
    listUnrewardedPaidReferees: async () => ['a', 'b', 'c', 'd'],
    findSubscription: async () => ({ status: 'active', expiresAt, paidStartedAt: new Date(0) }),
  });
  assert.deepEqual(await createReferralsService({ access: ALL, repo }).rewardFor('d'), { months: 2 });
  assert.equal(repo.calls.granted.newExpiresAt.getTime(), expiresAt.getTime() + 60 * DAY);
});

test('rewardFor: no referrer, no work', async () => {
  const repo = fakeRepo({ findReferrerId: async () => null });
  assert.deepEqual(await createReferralsService({ access: ALL, repo }).rewardFor('x'), { months: 0 });
});

test('rewardFor: lost race grants nothing and sends no push', async () => {
  const repo = fakeRepo({ listUnrewardedPaidReferees: async () => ['a', 'b'], grantReward: async () => false });
  const svc = createReferralsService({ access: ALL, repo, pushSender: pushSender(repo.calls) });
  assert.deepEqual(await svc.rewardFor('a'), { months: 0 });
  assert.equal(repo.calls.pushed, null);
});

test('claim: sets the referrer and returns their name', async () => {
  const repo = fakeRepo();
  const out = await createReferralsService({ access: ALL, repo }).claim('me', { code: '11111111-1111-1111-1111-111111111111' }, NOW);
  assert.deepEqual(out, { referrer: { name: 'SUNIL' } });
  assert.deepEqual(repo.calls.set, { userId: 'me', referrerId: 'ref' });
});

const rejectsWith = (p, status) => assert.rejects(p, (e) => e.statusCode === status);

test('claim: refuses after the 7-day window', async () => {
  const repo = fakeRepo({ findClaimant: async () => ({ id: 'me', phone: '+919000000001', createdAt: new Date(NOW - 8 * DAY), referredById: null }) });
  await rejectsWith(createReferralsService({ access: ALL, repo }).claim('me', { code: '11111111-1111-1111-1111-111111111111' }, NOW), 422);
});

test('claim: refuses yourself, a second claim, an unknown number and the reviewer', async () => {
  await rejectsWith(createReferralsService({ access: ALL, repo: fakeRepo({ findReferrer: async () => ({ id: 'me', phone: '+919000000001' }) }) }).claim('me', { code: '11111111-1111-1111-1111-111111111111' }, NOW), 422);
  await rejectsWith(createReferralsService({ access: ALL, repo: fakeRepo({ findClaimant: async () => ({ phone: '+919000000001', createdAt: new Date(NOW), referredById: 'x' }) }) }).claim('me', { code: '11111111-1111-1111-1111-111111111111' }, NOW), 409);
  await rejectsWith(createReferralsService({ access: ALL, repo: fakeRepo({ findReferrer: async () => null }) }).claim('me', { code: '11111111-1111-1111-1111-111111111111' }, NOW), 404);
  await rejectsWith(createReferralsService({ access: ALL, repo: fakeRepo({ findReferrer: async () => ({ id: 'rv', phone: '+919876543210' }) }) }).claim('me', { code: '11111111-1111-1111-1111-111111111111' }, NOW), 404);
});

test('claim: founder number is blocked unless it is a listed tester', async () => {
  const founder = '+916283380110';
  const findReferrer = async () => ({ id: 'f', name: 'Founder', phone: founder });
  await rejectsWith(createReferralsService({ access: ALL, repo: fakeRepo({ findReferrer }) }).claim('me', { code: '11111111-1111-1111-1111-111111111111' }, NOW), 404);
  const access = { all: false, phones: ['+919000000001', founder] };
  const repo = fakeRepo({ findReferrer, findClaimant: async () => ({ phone: '+919000000001', createdAt: new Date(NOW), referredById: null }) });
  assert.ok((await createReferralsService({ access, repo }).claim('me', { code: '11111111-1111-1111-1111-111111111111' }, NOW)).referrer);
});

test('claim: rate limited after 5 tries an hour', async () => {
  const repo = fakeRepo({ incrClaimAttempts: async () => 6 });
  await assert.rejects(createReferralsService({ access: ALL, repo }).claim('me', { code: '11111111-1111-1111-1111-111111111111' }, NOW), (e) => e.code === ERROR_CODES.RATE_LIMITED);
});

test('overview: progress, months earned and claim window', async () => {
  const at = new Date(NOW - DAY);
  const row = (id, paid, rewarded) => ({ id, name: id, createdAt: at, referralRewardedAt: rewarded ? at : null, _count: { payments: paid ? 1 : 0, paymentsOnBehalf: 0 } });
  const repo = fakeRepo({
    listReferrals: async () => ({
      rows: [{ ...row('a', true, true), profilePicUrl: 'https://cdn/a.jpg' }, row('b', true, true), row('c', true, false), row('d', false, false)],
      me: { phone: '+919000000001', createdAt: at, referredBy: null },
    }),
  });
  const out = await createReferralsService({ access: ALL, repo }).overview('me', NOW);
  assert.equal(out.monthsEarned, 1);
  assert.equal(out.towardNext, 1);
  assert.equal(out.perReward, 2);
  assert.equal(out.canClaim, true);
  assert.equal(out.referrals[3].paid, false);
  assert.equal(out.referrals[0].profilePicUrl, 'https://cdn/a.jpg');
  assert.equal(out.referrals[1].profilePicUrl, null);
});

test('overview: reward history grouped per reward, newest first, + valid-till only while active', async () => {
  const r1 = new Date(NOW - 20 * DAY), r2 = new Date(NOW - 2 * DAY);
  const row = (id, rewardedAt) => ({ id, name: id === 'x' ? null : id, createdAt: new Date(NOW - 30 * DAY), referralRewardedAt: rewardedAt, _count: { payments: 1, paymentsOnBehalf: 0 } });
  const until = new Date(NOW + 40 * DAY);
  const repo = fakeRepo({
    listReferrals: async () => ({
      rows: [row('a', r1), row('b', r1), row('c', r2), row('x', r2), row('e', r2), row('f', r2), row('g', null)],
      me: { phone: '+919000000001', createdAt: new Date(NOW - 30 * DAY), referredBy: null, subscription: { expiresAt: until } },
    }),
  });
  const out = await createReferralsService({ access: ALL, repo }).overview('me', NOW);
  assert.deepEqual(out.history, [
    { at: r2, days: 60, names: ['c', null, 'e', 'f'] },
    { at: r1, days: 30, names: ['a', 'b'] },
  ]);
  assert.equal(out.validUntil, until);
  assert.equal(out.monthsEarned, 3);

  const lapsed = fakeRepo({ listReferrals: async () => ({ rows: [], me: { phone: '+919000000001', createdAt: new Date(NOW), referredBy: null, subscription: { expiresAt: new Date(NOW - DAY) } } }) });
  const out2 = await createReferralsService({ access: ALL, repo: lapsed }).overview('me', NOW);
  assert.equal(out2.validUntil, null);
  assert.deepEqual(out2.history, []);
});

test('rollout gate: outsiders get enabled:false and cannot claim; listed testers can', async () => {
  const testers = { all: false, phones: ['+919000000001'] };
  const listed = fakeRepo({ listReferrals: async () => ({ rows: [], me: { phone: '+919000000001', createdAt: new Date(NOW), referredBy: null } }) });
  assert.equal((await createReferralsService({ repo: listed, access: testers }).overview('me', NOW)).enabled, true);
  const outsider = fakeRepo({
    listReferrals: async () => ({ rows: [], me: { phone: '+919111111111', createdAt: new Date(NOW), referredBy: null } }),
    findClaimant: async () => ({ id: 'me', phone: '+919111111111', createdAt: new Date(NOW), referredById: null }),
  });
  const svc = createReferralsService({ repo: outsider, access: testers });
  assert.deepEqual(await svc.overview('me', NOW), { enabled: false });
  await rejectsWith(svc.claim('me', { code: '11111111-1111-1111-1111-111111111111' }, NOW), 404);
  assert.equal(outsider.calls.set, null);
});
