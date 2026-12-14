'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { createBorderTaxFeeService } = require('../borderTaxFee.service');

const MEMBER = { status: 'active', expiresAt: new Date(Date.now() + 86_400_000) };

/** Fee repo + Cashfree fakes; `state` is what Cashfree answers on re-fetch. */
function setup({ sub = null, credit = null, open = null, session = null, state = { state: 'paid', amountRupees: 15, paymentId: 'p1' } , analytics } = {}) {
  const fees = {};
  if (open) fees[open.orderId] = open;
  const made = [];
  const repo = {
    async createOrder(r) { fees[r.orderId] = { ...r, paidAt: null }; return fees[r.orderId]; },
    async findByOrderId(id) { return fees[id] || null; },
    async findOpenOrder() { return open; },
    async markPaid(id, f) { if (fees[id].paidAt) return false; Object.assign(fees[id], f); return true; },
    async findCredit() { return credit; },
    async useCredit() { return true; },
    async incrAttempts() { return 1; },
  };
  const cashfree = {
    async createOrder(o) { made.push(o); return { id: o.orderId, paymentSessionId: 'sess' }; },
    async getActiveSession() { return session; },
    async getPaymentState() { return state; },
  };
  const svc = createBorderTaxFeeService({
    repo, cashfree, config: { cashfree: { env: 'sandbox' } },
    findSub: async () => sub, findPayer: async () => ({ phone: '+919999999999', name: 'A' }), analytics,
  });
  return { svc, fees, made };
}

test('quote: member 0, credit 0 + credit flag, else ₹15', async () => {
  assert.deepStrictEqual(await setup({ sub: MEMBER }).svc.quote('u1'), { feePaise: 0, credit: false });
  assert.deepStrictEqual(await setup({ credit: { id: 'f1' } }).svc.quote('u1'), { feePaise: 0, credit: true });
  assert.deepStrictEqual(await setup().svc.quote('u1'), { feePaise: 1500, credit: false });
});

test('createOrder: member 409, credit → alreadyPaid, live open order reused, else a new btf_ order', async () => {
  await assert.rejects(setup({ sub: MEMBER }).svc.createOrder('u1'), { statusCode: 409 });
  assert.deepStrictEqual(await setup({ credit: { id: 'f1' } }).svc.createOrder('u1'), { alreadyPaid: true });
  const open = { orderId: 'btf_old', amount: 1500, userId: 'u1', paidAt: null };
  assert.strictEqual((await setup({ open, session: 's-old' }).svc.createOrder('u1')).paymentSessionId, 's-old');
  const t = setup();
  const r = await t.svc.createOrder('u1');
  assert.match(r.orderId, /^btf_[a-f0-9]{32}$/);
  assert.deepStrictEqual([r.amount, t.made[0].amountRupees, t.made[0].customerPhone], [1500, 15, '9999999999']);
});

test('createOrder: an expired open order that Cashfree says is paid self-heals → alreadyPaid, no new order', async () => {
  const t = setup({ open: { orderId: 'btf_old', amount: 1500, userId: 'u1', paidAt: null } });
  assert.deepStrictEqual(await t.svc.createOrder('u1'), { alreadyPaid: true });
  assert.strictEqual(t.made.length, 0);
});

test('verify: owner only; paid once (then duplicate); pending stays unpaid; amount mismatch throws', async () => {
  const t = setup();
  const { orderId } = await t.svc.createOrder('u1');
  await assert.rejects(t.svc.verify('u2', orderId), { code: 'NOT_FOUND' });
  assert.deepStrictEqual(await t.svc.verify('u1', orderId), { paid: true, reason: null });
  assert.deepStrictEqual(await t.svc.verify('u1', orderId), { paid: true, reason: 'duplicate' });
  const p = setup({ state: { state: 'pending' } });
  assert.deepStrictEqual(await p.svc.verify('u1', (await p.svc.createOrder('u1')).orderId), { paid: false, reason: 'pending' });
  const m = setup({ state: { state: 'paid', amountRupees: 1, paymentId: 'p' } });
  await assert.rejects(m.svc.verify('u1', (await m.svc.createOrder('u1')).orderId), { statusCode: 500 });
});

test('takeCredit / useCredit: free with access, credit handed over, none → null', async () => {
  assert.deepStrictEqual(await setup({ sub: MEMBER }).svc.takeCredit('u1'), {});
  assert.deepStrictEqual(await setup({ credit: { id: 'f1', requestId: 'r0' } }).svc.takeCredit('u1'), { feeId: 'f1', from: 'r0' });
  assert.strictEqual(await setup().svc.takeCredit('u1'), null);
  assert.strictEqual(await setup().svc.useCredit({}, 'r1'), true);
});

test('a fresh fee payment sends one payment_completed (bt_fee, ₹15); the duplicate verify sends none', async () => {
  const events = [];
  const t = setup({ analytics: { capture: (...a) => events.push(a) } });
  const { orderId } = await t.svc.createOrder('u1');
  await t.svc.verify('u1', orderId);
  await t.svc.verify('u1', orderId);
  assert.deepStrictEqual(events, [['u1', 'payment_completed', { kind: 'bt_fee', amount_inr: 15 }]]);
});

test('createOrder: an open order at the old ₹25 is not reused — a new ₹15 order instead', async () => {
  const t = setup({ open: { orderId: 'btf_old', amount: 2500, userId: 'u1', paidAt: null }, session: 's-old', state: { state: 'active' } });
  const r = await t.svc.createOrder('u1');
  assert.notStrictEqual(r.orderId, 'btf_old');
  assert.deepStrictEqual([r.amount, t.made[0].amountRupees], [1500, 15]);
});
