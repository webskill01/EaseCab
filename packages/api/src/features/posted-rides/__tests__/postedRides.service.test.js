'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { createPostedRidesService, toPublicPostedRide } = require('../postedRides.service');

/** assert.rejects validator: the thrown AppError carries the expected `.code`. */
const code = (expected) => (err) => {
  assert.equal(err.code, expected);
  return true;
};

const ACTIVE_SUB = { status: 'active', expiresAt: new Date(Date.now() + 86_400_000) };

/** L1-complete posting profile (Step 21b): aadhaar verified + every profile field present. */
const L1_OK = Object.freeze({
  aadhaarVerified: true, name: 'Gur', bio: 'driver', baseCity: 'Ludhiana',
  vehicleType: 'Innova', profilePicUrl: 'https://r2/dp.jpg', languagesSpoken: ['pa'],
});

function baseRepo(over = {}) {
  return {
    async getUserKycFlags() { return over.flags ?? L1_OK; },
    async findExistingCityIds(ids) { return new Set(over.existing ?? ids); },
    async createPost(input) { return { id: 'p1', status: 'active', isClosed: false, createdAt: new Date(), ...input, phone: undefined }; },
    async listActivePosts() { return over.active ?? []; },
    async listMyPosts() { return over.mine ?? []; },
    async findContactTarget() { return over.target ?? null; },
    async findSubscriptionByUserId() { return over.sub ?? null; },
    async incrementContactCount() { return over.count ?? 1; },
    async recordContact() { return { contactedAt: new Date('2026-06-02T00:00:00.000Z') }; },
    async closePost() { return over.closeCount ?? 1; },
    async softDeletePost(id, userId) { over.delArgs = [id, userId]; return over.delCount ?? 1; },
    async findUserPhone() { return over.phone ?? '+911111111111'; },
    async findPostExists() { return over.exists === undefined ? { id: 'p1' } : over.exists; },
    async createPostReport(data) { (over.reports ??= []).push(data); return { id: 'rep1', createdAt: new Date() }; },
  };
}

test('createPost (requireKyc): throws VERIFICATION_REQUIRED when aadhaar is not verified', async () => {
  const svc = createPostedRidesService({ repo: baseRepo({ flags: { ...L1_OK, aadhaarVerified: false } }), requireKyc: true });
  await assert.rejects(() => svc.createPost('u1', { fromCityRaw: 'a', toCityRaw: 'b', phone: '+919876543210' }), code('VERIFICATION_REQUIRED'));
});

test('createPost: throws VERIFICATION_REQUIRED when aadhaar verified but profile incomplete', async () => {
  const svc = createPostedRidesService({ repo: baseRepo({ flags: { ...L1_OK, profilePicUrl: null } }) });
  await assert.rejects(() => svc.createPost('u1', { fromCityRaw: 'a', toCityRaw: 'b', phone: '+919876543210' }), code('VERIFICATION_REQUIRED'));
});

test('createPost: throws VALIDATION_ERROR when a provided cityId does not exist', async () => {
  const svc = createPostedRidesService({ repo: baseRepo({ existing: [] }) });
  await assert.rejects(
    () => svc.createPost('u1', { fromCityId: '11111111-1111-4111-8111-111111111111', toCityRaw: 'b', phone: '+919876543210' }),
    code('VALIDATION_ERROR'),
  );
});

test('createPost: sets a ~24h expiresAt and returns the masked shape (no phone)', async () => {
  const svc = createPostedRidesService({ repo: baseRepo() });
  const out = await svc.createPost('u1', { fromCityRaw: 'a', toCityRaw: 'b', phone: '+919876543210' });
  assert.equal('phone' in out, false);
  const ms = out.expiresAt.getTime() - Date.now();
  assert.ok(ms > 23 * 3600_000 && ms <= 24 * 3600_000 + 1000);
});

test('toPublicPostedRide: surfaces joined canonical city names, null when absent, no phone', () => {
  const named = toPublicPostedRide({
    id: 'p1', postedBy: 'u1', fromCityId: 'c1', toCityId: 'c2', fromCityRaw: 'patiala', toCityRaw: 'delhi',
    fromCity: { canonicalName: 'Patiala' }, toCity: { canonicalName: 'Delhi' },
    poster: { name: 'Gurpreet', baseCity: 'Patiala', profilePicUrl: 'https://cdn/dp.jpg', experience: 6, aadhaarVerified: true, dlSubmitted: true, rcSubmitted: true },
    status: 'active', isClosed: false, createdAt: new Date(), expiresAt: new Date(), phone: '+919876543210',
  });
  assert.equal(named.fromCityName, 'Patiala');
  assert.equal(named.toCityName, 'Delhi');
  assert.equal('phone' in named, false);
  assert.equal(named.posterId, 'u1');
  assert.equal(named.posterName, 'Gurpreet');
  assert.equal(named.posterBaseCity, 'Patiala');
  assert.equal(named.posterPhotoUrl, 'https://cdn/dp.jpg');
  assert.equal(named.posterExperience, 6);
  assert.equal(named.posterAadhaarVerified, true);
  assert.equal(named.verifiedDriver, true);
  const bare = toPublicPostedRide({ id: 'p2', fromCity: null, status: 'active', isClosed: false, createdAt: new Date(), expiresAt: new Date() });
  assert.equal(bare.fromCityName, null);
  assert.equal(bare.toCityName, null);
  assert.equal(bare.posterId, null);
  assert.equal(bare.posterName, null);
  assert.equal(bare.posterPhotoUrl, null);
  assert.equal(bare.posterAadhaarVerified, false);
  assert.equal(bare.verifiedDriver, false); // no poster join → not a verified driver
});

test('listMine: surfaces each post chat count from _count (0 when absent)', async () => {
  const mine = [
    { id: 'p1', status: 'active', isClosed: false, createdAt: new Date(), expiresAt: new Date(), _count: { chats: 3 } },
    { id: 'p2', status: 'active', isClosed: false, createdAt: new Date(), expiresAt: new Date() },
  ];
  const { posts } = await createPostedRidesService({ repo: baseRepo({ mine }) }).listMine('u1');
  assert.equal(posts[0].chatCount, 3);
  assert.equal(posts[1].chatCount, 0);
});

test('listFeed: forwards the optional cityIds filter and maps city names', async () => {
  let seen;
  const repo = baseRepo();
  repo.listActivePosts = async (args) => {
    seen = args;
    return [{ id: 'p1', fromCity: { canonicalName: 'Patiala' }, toCity: { canonicalName: 'Delhi' }, status: 'active', isClosed: false, createdAt: new Date(), expiresAt: new Date() }];
  };
  const out = await createPostedRidesService({ repo }).listFeed({ limit: 10, cityIds: ['c-uuid'] });
  assert.deepEqual(seen.cityIds, ['c-uuid']);
  assert.equal(out.posts[0].fromCityName, 'Patiala');
  assert.equal(out.posts[0].toCityName, 'Delhi');
});

test('contactPost: NOT_FOUND when no active target', async () => {
  const svc = createPostedRidesService({ repo: baseRepo({ target: null }) });
  await assert.rejects(() => svc.contactPost({ userId: 'u1', postedRideId: 'p1' }), code('NOT_FOUND'));
});

test('contactPost: own post returns phone without gate/record', async () => {
  const svc = createPostedRidesService({ repo: baseRepo({ target: { id: 'p1', phone: '+919876543210', postedBy: 'u1' } }) });
  const out = await svc.contactPost({ userId: 'u1', postedRideId: 'p1' });
  assert.equal(out.phoneNumber, '+919876543210');
});

test('contactPost (requireKyc): VERIFICATION_REQUIRED when picker is not L1-verified (same gate as posting)', async () => {
  const svc = createPostedRidesService({ repo: baseRepo({ target: { id: 'p1', phone: '+91x', postedBy: 'u9' }, flags: { ...L1_OK, aadhaarVerified: false } }), requireKyc: true });
  await assert.rejects(() => svc.contactPost({ userId: 'u1', postedRideId: 'p1' }), code('VERIFICATION_REQUIRED'));
});

// --- Phase 19: v1 default (requireKyc omitted) — profile completeness is the whole gate
test('createPost (v1 default): a complete profile posts without any KYC', async () => {
  const svc = createPostedRidesService({ repo: baseRepo({ flags: { ...L1_OK, aadhaarVerified: false } }) });
  const row = await svc.createPost('u1', { fromCityRaw: 'a', toCityRaw: 'b', phone: '+919876543210' });
  assert.ok(row);
});

test('createPost (v1 default): an incomplete profile is still blocked', async () => {
  const svc = createPostedRidesService({ repo: baseRepo({ flags: { ...L1_OK, aadhaarVerified: false, profilePicUrl: null } }) });
  await assert.rejects(() => svc.createPost('u1', { fromCityRaw: 'a', toCityRaw: 'b', phone: '+919876543210' }), code('VERIFICATION_REQUIRED'));
});

test('contactPost: own post is exempt from the verification gate', async () => {
  const svc = createPostedRidesService({ repo: baseRepo({ target: { id: 'p1', phone: '+919876543210', postedBy: 'u1' }, flags: { ...L1_OK, aadhaarVerified: false } }) });
  const out = await svc.contactPost({ userId: 'u1', postedRideId: 'p1' });
  assert.equal(out.phoneNumber, '+919876543210');
});

test('contactPost: SUBSCRIPTION_EXPIRED when not subscribed', async () => {
  const svc = createPostedRidesService({ repo: baseRepo({ target: { id: 'p1', phone: '+91...', postedBy: 'u9' }, sub: null }) });
  await assert.rejects(() => svc.contactPost({ userId: 'u1', postedRideId: 'p1' }), code('SUBSCRIPTION_EXPIRED'));
});

test('contactPost: RATE_LIMITED when over the window cap', async () => {
  const svc = createPostedRidesService({ repo: baseRepo({ target: { id: 'p1', phone: '+91x', postedBy: 'u9' }, sub: ACTIVE_SUB, count: 9999 }) });
  await assert.rejects(() => svc.contactPost({ userId: 'u1', postedRideId: 'p1' }), code('RATE_LIMITED'));
});

test('contactPost: reveals phone without recording when subscribed and under cap', async () => {
  const repo = baseRepo({ target: { id: 'p1', phone: '+919876543210', postedBy: 'u9' }, sub: ACTIVE_SUB, count: 1 });
  repo.recordContact = async () => assert.fail('reveal must not record — only logContactPost writes history');
  const out = await createPostedRidesService({ repo }).contactPost({ userId: 'u1', postedRideId: 'p1' });
  assert.equal(out.phoneNumber, '+919876543210');
  assert.equal(out.contactedAt, undefined);
});

test('logContactPost records a posted-source snapshot on the Call/WhatsApp tap', async () => {
  const recorded = [];
  const repo = baseRepo({ sub: ACTIVE_SUB });
  repo.findContactTarget = async () => ({
    id: 'p1', phone: '+919811111111', postedBy: 'owner', vehicleType: 'Innova',
    fromCityRaw: null, toCityRaw: 'manali',
    fromCity: { canonicalName: 'Mohali' }, toCity: null,
    poster: { name: 'Harman' },
  });
  repo.recordContact = async (userId, postedRideId, snapshot) => { recorded.push(snapshot); return { contactedAt: new Date() }; };
  const out = await createPostedRidesService({ repo }).logContactPost({ userId: 'u1', postedRideId: 'p1' });
  assert.ok(out.contactedAt);
  // toCityName is the raw 'manali' — no resolved name, mirrors fromCity.canonicalName ?? fromCityRaw.
  assert.deepEqual(recorded[0], {
    source: 'posted', fromCityName: 'Mohali', toCityName: 'manali',
    vehicleType: 'Innova', revealedPhone: '+919811111111',
    posterId: 'owner', posterName: 'Harman',
  });
});

test('logContactPost is gated and throttled like the reveal (the saved row exposes the phone)', async () => {
  const target = { id: 'p1', phone: '+91x', postedBy: 'u9' };
  const log = (over) => {
    const repo = baseRepo({ target, ...over });
    repo.recordContact = async () => assert.fail('must not record');
    return createPostedRidesService({ repo }).logContactPost({ userId: 'u1', postedRideId: 'p1' });
  };
  await assert.rejects(() => log({ sub: ACTIVE_SUB, flags: { ...L1_OK, profilePicUrl: null } }), code('VERIFICATION_REQUIRED'));
  await assert.rejects(() => log({ sub: null }), code('SUBSCRIPTION_EXPIRED'));
  await assert.rejects(() => log({ sub: ACTIVE_SUB, count: 9999 }), code('RATE_LIMITED'));
});

test('logContactPost: own post records nothing (you do not contact yourself)', async () => {
  const repo = baseRepo({ target: { id: 'p1', phone: '+91x', postedBy: 'u1' } });
  repo.recordContact = async () => assert.fail('must not record an own-post tap');
  const out = await createPostedRidesService({ repo }).logContactPost({ userId: 'u1', postedRideId: 'p1' });
  assert.equal(out.contactedAt, null);
});

test('logContactPost: NOT_FOUND when the post closed between peek and tap', async () => {
  const svc = createPostedRidesService({ repo: baseRepo({ target: null }) });
  await assert.rejects(() => svc.logContactPost({ userId: 'u1', postedRideId: 'p1' }), code('NOT_FOUND'));
});

test('closePost / removePost: NOT_FOUND when nothing was updated (non-owner)', async () => {
  const close0 = createPostedRidesService({ repo: baseRepo({ closeCount: 0 }) });
  await assert.rejects(() => close0.closePost({ userId: 'u1', postedRideId: 'p1' }), code('NOT_FOUND'));
  const del0 = createPostedRidesService({ repo: baseRepo({ delCount: 0 }) });
  await assert.rejects(() => del0.removePost({ userId: 'u1', postedRideId: 'p1' }), code('NOT_FOUND'));
});

test('reportPost writes a report when the post exists', async () => {
  const reports = [];
  const svc = createPostedRidesService({ repo: baseRepo({ reports }) });
  const out = await svc.reportPost({ userId: 'u1', postedRideId: 'p1', reason: 'inappropriate', remarks: 'rude' });
  assert.equal(out.id, 'rep1');
  assert.deepEqual(reports[0], { reporterId: 'u1', postedRideId: 'p1', reason: 'inappropriate', remarks: 'rude', screenshotKey: null });
});

test('reportPost verifies + stores a screenshot key when supplied', async () => {
  const reports = [];
  let verified = null;
  const uploads = { verifyUpload: async (a) => { verified = a; return { key: a.key, publicUrl: null }; } };
  const svc = createPostedRidesService({ repo: baseRepo({ reports }), uploads });
  await svc.reportPost({ userId: 'u1', postedRideId: 'p1', reason: 'fake', screenshotKey: 'reports/u1/x.png' });
  assert.deepEqual(verified, { userId: 'u1', purpose: 'report_screenshot', key: 'reports/u1/x.png' });
  assert.equal(reports[0].screenshotKey, 'reports/u1/x.png');
});

test('reportPost throws NOT_FOUND for a missing post', async () => {
  const svc = createPostedRidesService({ repo: baseRepo({ exists: null }) });
  await assert.rejects(() => svc.reportPost({ userId: 'u1', postedRideId: 'gone', reason: 'fake' }), code('NOT_FOUND'));
});

test('reportPost rejects reporting your own post with VALIDATION_ERROR', async () => {
  const svc = createPostedRidesService({ repo: baseRepo({ exists: { id: 'p1', postedBy: 'u1' } }) });
  await assert.rejects(() => svc.reportPost({ userId: 'u1', postedRideId: 'p1', reason: 'fake' }), code('VALIDATION_ERROR'));
});

test('removePost: a moderator number deletes any post (no owner filter)', async () => {
  const over = { phone: '+916284992669' };
  const svc = createPostedRidesService({ repo: baseRepo(over) });
  await svc.removePost({ userId: 'u9', postedRideId: 'p1' });
  assert.deepEqual(over.delArgs, ['p1', undefined]);
  const own = { };
  await createPostedRidesService({ repo: baseRepo(own) }).removePost({ userId: 'u1', postedRideId: 'p1' });
  assert.deepEqual(own.delArgs, ['p1', 'u1']);
});

test('listFeed: a number typed into the details is hidden, except from its author', async () => {
  const typed = ['9876543210', '98765 43210', '+91-98765-43210', '09876543210', '98765.43210', '9876 543 210', '98 76 54 32 10', 'https://wa.me/919876543210'];
  const active = typed.map((n, i) => ({ id: `p${i}`, postedBy: 'author', notes: `AC chahiye call ${n} jaldi`, createdAt: new Date() }));
  const svc = createPostedRidesService({ repo: baseRepo({ active }) });
  const seen = await svc.listFeed({ viewerId: 'other', limit: 50 });
  for (const [i, p] of seen.posts.entries()) {
    assert.doesNotMatch(p.notes, /\d/, typed[i]);
    assert.match(p.notes, /^AC chahiye call .*•{10} jaldi$/, typed[i]);
  }
  const own = await svc.listFeed({ viewerId: 'author', limit: 50 });
  assert.deepEqual(own.posts.map((p) => p.notes), active.map((p) => p.notes));
});

test('listFeed: fares, dates, times and long ids in the details stay readable', async () => {
  const notes = 'Fare 6500, 25-12-2026 at 8:30, 7 seater, 65000 total\n9000 advance\nbooking 987654321012';
  const svc = createPostedRidesService({ repo: baseRepo({ active: [{ id: 'p', postedBy: 'a', notes, createdAt: new Date() }] }) });
  assert.equal((await svc.listFeed({ viewerId: 'b', limit: 5 })).posts[0].notes, notes);
});
