'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { createRunner, toJob } = require('../runner');
const { createBorderTaxService } = require('../../features/borderTax/borderTax.service');
const { toHandoff } = require('../flows/bank');
const { portalError } = require('../flows/portal');

const logger = { info() {}, warn() {} };
const FROM = new Date('2026-11-07T02:30:00Z');
const HANDOFF = Object.freeze({ method: 'POST', action: 'https://merchant.sbi.bank.in/merchant/merchantprelogin.htm', fields: [['encdata', 'e'], ['merchant_code', 'm']] });

/** Fake repo: CAS rows + scripted captcha answers. */
function setup({ answers = [], slots = [] } = {}) {
  const rows = {
    b1: { id: 'b1', status: 'queued', stateCd: 'HR', vehicleNo: 'PB01E9454', checkpost: 'PANCHKULA', taxFrom: FROM, taxUpto: new Date(FROM.getTime() + 86_340_000), distanceKm: 50, createdAt: new Date() },
  };
  const jobs = [];
  const handoffs = {};
  const unlocks = {};
  const due = {};
  const repo = {
    async transition(id, from, to, fields) {
      if (!from.includes(rows[id].status)) return false;
      Object.assign(rows[id], fields, { status: to });
      return true;
    },
    async findById(id) { return rows[id]; },
    async setJob(id, f) { jobs.push({ ...f, status: rows[id].status }); },
    async clearAnswers() {},
    async popAnswer() { return answers.length ? answers.shift() : null; },
    async takeLookupSlot() { return slots.length ? slots.shift() : 0; },
    async setHandoff(id, h) { handoffs[id] = h; },
    async clearHandoff(id) { delete handoffs[id]; },
    async setUnlock(id, f) { unlocks[id] = { ...unlocks[id], ...f }; },
    async getUnlock(id) { return unlocks[id] || {}; },
    async scheduleUnlock(id, at) { due[id] = at; },
    async countByStatus(st) { return Object.values(rows).filter((r) => st.includes(r.status)).length; },
    async recentForVehicle() { return []; },
  };
  let closed = 0;
  const newPage = async () => ({ context: () => ({ close: async () => { closed += 1; } }) });
  const service = createBorderTaxService({ repo, logger });
  return { rows, jobs, handoffs, unlocks, due, repo, service, newPage, closed: () => closed };
}

const flowWithCaptcha = async (_page, _job, io) => {
  const a = await io.captcha({ step: 'vahan', image: 'data:image/png;base64,AA' });
  assert.strictEqual(a, 'x7k2');
  return { taxPaise: 10000, from: FROM, upto: new Date(FROM.getTime() + 86_340_000), handoff: HANDOFF };
};

test('filing reaches the bank → driver leaves the "site is back" waiting list; a site failure before it joins', async () => {
  for (const [flow, want] of [
    [async () => ({ ...(await flowWithCaptcha(null, null, { captcha: async () => 'x7k2' })), payPage: {} }), [['off', 'HR', 'u1']]],
    [async () => { throw Object.assign(new Error('down'), { failureCode: 'bank_down' }); }, [['on', 'HR', 'u1']]],
  ]) {
    const t = setup();
    t.rows.b1.userId = 'u1';
    const calls = [];
    t.repo.stopWaitingUp = async (st, u) => { calls.push(['off', st, u]); };
    t.repo.waitForUp = async (st, u) => { calls.push(['on', st, u]); };
    await createRunner({ service: t.service, repo: t.repo, newPage: t.newPage, logger, flows: { HR: flow } }).run('b1', {});
    assert.deepStrictEqual(calls, want);
  }
});

test('Vahan lockout pauses every filing for 15 min; our own allowance stops a lookup short of it without the long pause', async () => {
  const lockout = 'You have reached maximum number of attempts. Please try after 15 minutes.';
  for (const [windowMs, flow, wantPause, wantNoted] of [
    [0, async (_p, _j, io) => { await io.lookup(); throw portalError('portal_error', lockout); }, [900], 1],
    [5000, async (_p, _j, io) => { await io.lookup(); }, [], 0],
  ]) {
    const t = setup();
    const paused = [];
    let noted = 0;
    t.repo.lookupWindowMs = async () => windowMs;
    t.repo.noteLookup = async () => { noted += 1; };
    t.repo.pauseLookups = async (sec) => { paused.push(sec); assert.strictEqual(t.rows.b1.status, 'filling'); };
    await createRunner({ service: t.service, repo: t.repo, newPage: t.newPage, logger, flows: { HR: flow } }).run('b1', {});
    assert.deepStrictEqual([t.rows.b1.failureCode, paused, noted], ['lookup_limit', wantPause, wantNoted]);
  }
});

test('toJob turns the stored window back into whole days', () => {
  assert.strictEqual(toJob({ taxFrom: FROM, taxUpto: new Date(FROM.getTime() + 2 * 86_400_000 - 60_000) }).days, 2);
});

test('toJob carries state + permit so one checkpostv4 flow serves HR and HP', () => {
  const j = toJob({ stateCd: 'HP', permitType: '35', vehicleNo: 'PB01E9454', checkpost: 'GARAMORA', taxFrom: FROM, taxUpto: new Date(FROM.getTime() + 86_340_000), distanceKm: null });
  assert.deepStrictEqual([j.stateCd, j.permitType, j.days, j.distanceKm], ['HP', '35', 1, null]);
});

test('a bank-page hand-off (no in-app QR) is never given to the driver → FAILED no_qr, lock cleared', async () => {
  const t = setup({ answers: ['x7k2'] });
  await createRunner({ ...t, logger, flows: { HR: flowWithCaptcha } }).run('b1', {});
  assert.deepStrictEqual([t.rows.b1.status, t.rows.b1.failureCode], ['failed', 'no_qr']);
  assert.deepStrictEqual(t.handoffs, {});
  assert.ok(t.unlocks.b1, 'pending portal attempt scheduled for unlock');
  assert.ok(t.jobs.some((j) => j.captcha && j.status === 'awaiting_captcha'), 'captcha shown while AWAITING_CAPTCHA');
  assert.strictEqual(t.closed(), 1);
});

test('no captcha answer in time → EXPIRED captcha_timeout, browser closed', async () => {
  const t = setup();
  await createRunner({ ...t, logger, flows: { HR: flowWithCaptcha } }).run('b1', {});
  assert.deepStrictEqual([t.rows.b1.status, t.rows.b1.failureCode], ['expired', 'captcha_timeout']);
  assert.strictEqual(t.closed(), 1);
});

test('portal error (e.g. no bank page) → FAILED with its code, nothing handed off', async () => {
  const t = setup();
  const flow = async () => { throw Object.assign(new Error('x'), { failureCode: 'no_handoff' }); };
  await createRunner({ ...t, logger, flows: { HR: flow } }).run('b1', {});
  assert.deepStrictEqual([t.rows.b1.status, t.rows.b1.failureCode], ['failed', 'no_handoff']);
  assert.deepStrictEqual(t.handoffs, {});
});

test('vehicle_pending behind our own waiting clear → follows it (app shows the real free time); none → nothing scheduled', async () => {
  const pending = async () => { throw Object.assign(new Error('pending'), { failureCode: 'vehicle_pending' }); };
  const at = Date.now() + 20 * 60_000;
  const t = setup();
  t.repo.recentForVehicle = async () => ['b1', 'a0'];
  t.unlocks.a0 = { status: 'waiting', at: String(at) };
  await createRunner({ ...t, logger, flows: { HR: pending } }).run('b1', {});
  assert.deepStrictEqual([t.rows.b1.failureCode, t.due.b1, t.unlocks.b1.status], ['vehicle_pending', at + 60_000, 'waiting']);

  const n = setup();
  n.repo.recentForVehicle = async () => ['b1'];
  await createRunner({ ...n, logger, flows: { HR: pending } }).run('b1', {});
  assert.strictEqual(n.due.b1, undefined, 'no earlier attempt of ours → driver uses Clear lock');
});

test('cancelled while queued → nothing runs; unsupported state → FAILED', async () => {
  const t = setup();
  t.rows.b1.status = 'cancelled';
  let opened = false;
  await createRunner({ ...t, logger, newPage: async () => { opened = true; } }).run('b1', {});
  assert.strictEqual(opened, false);
  const u = setup();
  u.rows.b1.stateCd = 'JK';
  await createRunner({ ...u, logger }).run('b1', {});
  assert.deepStrictEqual([u.rows.b1.status, u.rows.b1.failureCode], ['failed', 'state_unsupported']);
});

test('toHandoff: urlencoded POST → fields; GET → query moved into fields; multipart → null', () => {
  const req = (method, url, type, body) => ({ method: () => method, url: () => url, headers: () => ({ 'content-type': type }), postData: () => body });
  assert.deepStrictEqual(
    toHandoff(req('POST', HANDOFF.action, 'application/x-www-form-urlencoded', 'encdata=a%2Bb%3D&merchant_code=UK1')),
    { method: 'POST', action: HANDOFF.action, fields: [['encdata', 'a+b='], ['merchant_code', 'UK1']] },
  );
  assert.deepStrictEqual(
    toHandoff(req('GET', 'https://himkosh.hp.nic.in/echallan?ref=HPP1&amt=230', undefined, null)),
    { method: 'GET', action: 'https://himkosh.hp.nic.in/echallan', fields: [['ref', 'HPP1'], ['amt', '230']] },
  );
  assert.strictEqual(toHandoff(req('POST', HANDOFF.action, 'multipart/form-data; boundary=x', '--x')), null);
});

test('UP date-only window: whole IST calendar days from the start day', () => {
  const { portalWindow, istInput } = require('../flows/checkpostv4');
  const { from, upto } = portalWindow(new Date('2026-11-07T08:00:00+05:30'), 1, true);
  assert.deepStrictEqual([istInput(from), istInput(upto)], ['2026-11-07T00:00', '2026-11-07T23:59']);
  assert.strictEqual(istInput(portalWindow(new Date('2026-11-07T08:00:00+05:30'), 1, false).upto), '2026-11-08T07:59');
});

test('tax period: toJob carries taxMode; portal end dates read back in IST', () => {
  assert.strictEqual(toJob({ taxFrom: FROM, taxUpto: FROM, taxMode: '4' }).taxMode, '4');
  const { fromPortal, istInput } = require('../flows/checkpostv4');
  assert.strictEqual(istInput(fromPortal('2026-11-30T23:59')), '2026-11-30T23:59'); // HR monthly (datetime)
  assert.strictEqual(istInput(fromPortal('2027-01-31')), '2027-01-31T23:59'); // UP quarterly (date only = through the day)
});

test('lookup slot busy → waits it out while still QUEUED, then files', async () => {
  const t = setup({ answers: ['x7k2'], slots: [90_000, 1] });
  const waits = [];
  const sleep = async (ms) => { waits.push([ms, t.rows.b1.status]); };
  await createRunner({ ...t, logger, sleep, flows: { HR: flowWithCaptcha } }).run('b1', {});
  assert.deepStrictEqual(waits, [[90_000, 'queued'], [1, 'queued']]);
  assert.strictEqual(t.rows.b1.status, 'failed'); // flowWithCaptcha returns no QR page
});

test('browser gone (newPage throws) → FAILED portal_error, not stuck in FILLING', async () => {
  const t = setup();
  const alerts = [];
  await createRunner({ ...t, logger, alert: (m) => alerts.push(m), newPage: async () => { throw new Error('browser.newContext: Target page, context or browser has been closed'); }, flows: { HR: async () => assert.fail('flow ran') } }).run('b1', {});
  assert.deepStrictEqual([t.rows.b1.status, t.rows.b1.failureCode], ['failed', 'portal_error']);
  assert.match(alerts.join(), /HR filing b1 failed: portal_error \(browser\.newContext/);
});

test('driver/vehicle outcomes (expired PUC) → no operator alert', async () => {
  const t = setup();
  const alerts = [];
  await createRunner({ ...t, logger, alert: (m) => alerts.push(m), flows: { HR: async () => { throw portalError('pucc_expired', 'PUC expired'); } } }).run('b1', {});
  assert.deepStrictEqual([t.rows.b1.failureCode, alerts], ['pucc_expired', []]);
});

test('an attempt that reached the bank step and went unpaid schedules its lock clear; a papers refusal does not', async () => {
  const t = setup();
  await createRunner({ ...t, logger, flows: { HR: async () => { throw portalError('no_qr'); } } }).run('b1', {});
  assert.strictEqual(t.unlocks.b1.status, 'waiting');
  assert.ok(t.due.b1 > Date.now() + 30 * 60_000);
  const t2 = setup();
  await createRunner({ ...t2, logger, flows: { HR: async () => { throw portalError('pucc_expired'); } } }).run('b1', {});
  assert.deepStrictEqual(t2.unlocks, {});
});

test('an ended filing leaves the step the nudge waits on (no "pay" push after PayU failed, a9e09ff3)', async () => {
  const t = setup();
  await createRunner({ ...t, logger, flows: { HR: async () => { throw portalError('payment_failed'); } } }).run('b1', {});
  assert.strictEqual(t.jobs.at(-1).step, 'ended');
});

/** unlock() harness: filing b1 failed, clearPending scripted. */
function unlockSetup(rowFields, verdict, lookup = async () => null) {
  const t = setup();
  Object.assign(t.rows.b1, { status: 'expired', failureCode: 'payment_timeout', taxPaise: 10000 }, rowFields);
  const puts = [];
  const alerts = [];
  const r2 = { async putObject(o) { puts.push(o.key); } };
  const clearLocks = async () => { if (verdict instanceof Error) throw verdict; return verdict; };
  const pushed = [];
  const freed = [];
  const runner = createRunner({ ...t, logger, r2, alert: (m) => alerts.push(m), clearLocks, lookup, onLatePaid: async (req) => { pushed.push(req.id); }, onFreed: async (req) => { freed.push(req.id); } });
  return { ...t, puts, alerts, pushed, freed, unlock: () => runner.unlock('b1') };
}

test('unlock: a filing is queued or the slot is busy → put off, no portal visit (filings go first)', async () => {
  const u = unlockSetup({}, { rows: [], retryAt: null });
  u.rows.q1 = { id: 'q1', status: 'queued' };
  await u.unlock();
  assert.ok(u.due.b1 > Date.now(), 'rescheduled');
  assert.strictEqual(u.closed(), 0);
  delete u.rows.q1;
  delete u.due.b1;
  u.repo.takeLookupSlot = async () => 5000;
  await u.unlock();
  assert.ok(u.due.b1 > Date.now());
  assert.deepStrictEqual([u.closed(), u.unlocks.b1], [0, undefined]);
});

test('unlock: cancelled at the QR but paid with its receipt → no portal visit, no "vehicle free" push', async () => {
  const u = unlockSetup({ status: 'paid', failureCode: null, receiptNo: 'HRR1', receiptKey: 'k' }, { rows: [], retryAt: null });
  await u.unlock();
  assert.deepStrictEqual([u.closed(), u.freed, u.unlocks.b1], [0, [], undefined]);
});

test('unlock: rows cleared → cleared, context closed', async () => {
  const u = unlockSetup({}, { rows: [{ paymentId: 'HRP1', amount: '100', result: 'cleared' }], retryAt: null });
  await u.unlock();
  assert.deepStrictEqual([u.unlocks.b1.status, u.closed(), u.alerts, u.freed], ['cleared', 1, [], ['b1']], 'driver told the vehicle is free');
});

test('unlock: a too-young attempt → waiting until retryAt', async () => {
  const at = new Date(Date.now() + 900_000);
  const u = unlockSetup({}, { rows: [], retryAt: at });
  await u.unlock();
  assert.deepStrictEqual([u.unlocks.b1.status, u.due.b1, u.freed], ['waiting', at.getTime(), []]);
});

test('unlock: our own attempt was paid after all → filing PAID with the receipt stored; operator told', async () => {
  const u = unlockSetup({}, { rows: [{ paymentId: 'HRP1', amount: '100', result: 'paid', receiptNo: 'HRR7', pdf: Buffer.from('%PDF') }], retryAt: null });
  await u.unlock();
  assert.deepStrictEqual([u.rows.b1.status, u.rows.b1.receiptNo, u.unlocks.b1.status, u.puts.length], ['paid', 'HRR7', 'paid', 1]);
  assert.match(u.alerts.join(), /PAID \(HRR7, this filing → marked paid\)/);
  assert.deepStrictEqual([u.pushed, u.freed], [['b1'], []], 'driver pushed paid, not "free"');
});

test('unlock: QR timed out and nothing pending → receipt looked up by vehicle → PAID, driver pushed (HP 513710ed)', async () => {
  let asked;
  const lookup = async (_ctx, want) => { asked = want; return { receiptNo: 'HPR9', pdf: Buffer.from('%PDF') }; };
  const u = unlockSetup({}, { rows: [], retryAt: null }, lookup);
  await u.unlock();
  assert.deepStrictEqual([u.rows.b1.status, u.rows.b1.receiptNo, u.unlocks.b1.status, u.puts.length, u.pushed], ['paid', 'HPR9', 'paid', 1, ['b1']]);
  assert.deepStrictEqual([asked.amountPaise, asked.taxFrom], [10000, FROM]);
});

test('unlock: nothing pending but a young attempt still waits (retryAt) → no receipt lookup', async () => {
  let called = false;
  const u = unlockSetup({}, { rows: [], retryAt: new Date(Date.now() + 900_000) }, async () => { called = true; return null; });
  await u.unlock();
  assert.deepStrictEqual([called, u.unlocks.b1.status], [false, 'waiting']);
});

test('unlock: a paid attempt of a different amount is not this filing (vehicle_pending case) — receipt shown only', async () => {
  const u = unlockSetup({ status: 'failed', failureCode: 'vehicle_pending', taxPaise: null }, { rows: [{ paymentId: 'HRP1', amount: '230', result: 'paid', receiptNo: 'HRR8', pdf: null }], retryAt: null });
  await u.unlock();
  assert.deepStrictEqual([u.rows.b1.status, u.unlocks.b1.receiptNo, u.puts.length, u.pushed], ['failed', 'HRR8', 0, []]);
});

test('unlock: unexpected portal answer → failed (never re-tapped) + alert', async () => {
  const u = unlockSetup({}, { rows: [{ paymentId: 'HRP1', amount: '100', result: 'unknown', note: 'x' }], retryAt: null });
  await u.unlock();
  assert.deepStrictEqual([u.unlocks.b1.status, u.due.b1], ['failed', undefined]);
  assert.strictEqual(u.alerts.length, 1);
});

test('unlock: "Problem in saving data" (HR f2d95a07) → receipt list searched, then asked again later; 3rd time gives up', async () => {
  const saveFailed = { rows: [{ paymentId: 'HRP1', amount: '100', result: 'save_failed' }], retryAt: null };
  const timedOut = { status: 'expired', failureCode: 'payment_timeout', taxPaise: 10000 };
  let looked = 0;
  const u = unlockSetup(timedOut, saveFailed, async () => { looked += 1; return null; });
  await u.unlock();
  assert.deepStrictEqual([u.unlocks.b1.status, u.alerts.length, u.freed, looked], ['waiting', 0, [], 1]);
  await u.unlock();
  await u.unlock();
  assert.deepStrictEqual([u.unlocks.b1.status, u.alerts.length, looked], ['failed', 1, 3]);
  const late = unlockSetup(timedOut, saveFailed, async () => ({ receiptNo: 'HRR9', pdf: Buffer.from('%PDF') }));
  await late.unlock(); // it had been paid: the receipt list has it
  assert.deepStrictEqual([late.rows.b1.status, late.rows.b1.receiptNo, late.unlocks.b1.status], ['paid', 'HRR9', 'paid']);
  const paid = unlockSetup(PAID_NO_RECEIPT, saveFailed); // a paid filing is never re-tapped: a person looks
  await paid.unlock();
  assert.deepStrictEqual([paid.unlocks.b1.status, paid.due.b1], ['failed', undefined]);
  assert.match(paid.alerts.join(), /PAID but no receipt/);
});

test('unlock: errors retry, then give up with an alert', async () => {
  const u = unlockSetup({}, new Error('check pending: captcha not accepted'));
  await u.unlock();
  await u.unlock();
  assert.deepStrictEqual([u.unlocks.b1.status, u.alerts.length], ['waiting', 0]);
  await u.unlock();
  assert.deepStrictEqual([u.unlocks.b1.status, u.alerts.length, u.closed()], ['failed', 1, 3]);
});

test('worker shutting down: the filing the closed browser broke is left for the boot sweep, not failed', async () => {
  const t = setup();
  const flow = async () => { throw new Error('elementHandle.screenshot: Element is not attached to the DOM'); }; // live 2026-11-17 deploy restart
  await createRunner({ ...t, logger, flows: { HR: flow }, isStopping: () => true }).run('b1', {});
  assert.strictEqual(t.rows.b1.status, 'filling');
  assert.deepStrictEqual(t.due, {});
});

test('fare step: "yes" goes on to Pay Online; "no" or no answer stops before it (fare_declined, no lock to clear)', async () => {
  const quote = { taxPaise: 54500, from: FROM, upto: new Date(FROM.getTime() + 86_340_000) };
  let paidOnline = 0;
  const flow = async (_page, _job, io) => { await io.confirmFare(quote); paidOnline += 1; throw portalError('no_qr'); };
  const yes = setup({ answers: ['yes'] });
  await createRunner({ ...yes, logger, flows: { HR: flow } }).run('b1', {});
  assert.strictEqual(paidOnline, 1);
  assert.ok(yes.jobs.some((j) => j.step === 'fare' && JSON.parse(j.fare).taxPaise === 54500));
  for (const answers of [['no'], []]) {
    const t = setup({ answers });
    await createRunner({ ...t, logger, flows: { HR: flow } }).run('b1', {});
    assert.strictEqual(t.rows.b1.failureCode, 'fare_declined');
    assert.deepStrictEqual(t.unlocks, {});
  }
  assert.strictEqual(paidOnline, 1);
});

test('fare step: cancelled just before the amount → no fare shown, no push, no wait (560bb110)', async () => {
  const quote = { taxPaise: 10000, from: FROM, upto: new Date(FROM.getTime() + 86_340_000) };
  const t = setup({ answers: ['yes'] });
  const flow = async (_page, _job, io) => { await t.service.cancel('u1', 'b1'); await io.confirmFare(quote); throw new Error('went on to Pay Online'); };
  t.repo.findForUser = async () => t.rows.b1;
  t.repo.pushAnswer = async () => {};
  await createRunner({ ...t, logger, flows: { HR: flow } }).run('b1', {});
  assert.strictEqual(t.rows.b1.status, 'cancelled');
  assert.ok(!t.jobs.some((j) => j.step === 'fare'), 'fare never shown');
});

test('unlock: vehicle_pending filing whose lock another clear already removed → done + pushed, no portal visit', async () => {
  const u = unlockSetup({ failureCode: 'vehicle_pending', createdAt: new Date(Date.now() - 600_000) }, new Error('portal must not be visited'));
  u.repo.recentForVehicle = async () => ['b1', 'a0'];
  u.unlocks.a0 = { status: 'cleared', at: String(Date.now() - 60_000) };
  await u.unlock();
  assert.deepStrictEqual([u.unlocks.b1.status, u.closed(), u.freed], ['cleared', 0, ['b1']]);
});

test('unlock: lock cleared → vehicle_pending filings waiting behind it run now (push not 9 min late)', async () => {
  const u = unlockSetup({ createdAt: new Date(Date.now() - 1_900_000) }, { rows: [{ paymentId: 'HRP1', amount: '100', result: 'cleared' }], retryAt: null });
  u.rows.f1 = { id: 'f1', failureCode: 'vehicle_pending' };
  u.rows.f2 = { id: 'f2', failureCode: 'payment_failed' };
  u.unlocks.f1 = { status: 'waiting', at: String(Date.now() + 300_000) };
  u.unlocks.f2 = { status: 'waiting', at: String(Date.now() + 300_000) };
  u.repo.recentForVehicle = async () => ['f2', 'f1', 'b1'];
  await u.unlock();
  assert.ok(u.due.f1 <= Date.now(), 'follower woken');
  assert.strictEqual(u.due.f2, undefined, 'a bank-step attempt keeps its own time');
});

const PAID_NO_RECEIPT = { status: 'paid', failureCode: null, receiptNo: null, paidAt: new Date() };

test('unlock: paid in-app, no receipt (PB01D0397) → the paid pending row gives it; driver pushed, never "free"', async () => {
  const u = unlockSetup(PAID_NO_RECEIPT, { rows: [{ paymentId: 'HRP1', amount: '100', result: 'paid', receiptNo: 'HRR8', pdf: Buffer.from('%PDF') }], retryAt: null });
  await u.unlock();
  assert.deepStrictEqual([u.rows.b1.status, u.rows.b1.receiptNo, u.puts.length, u.pushed, u.freed], ['paid', 'HRR8', 1, ['b1'], []]);
  assert.match(u.alerts.join(), /receipt attached to this paid filing/);
});

test('unlock: paid, no receipt, nothing pending → receipt list looked up and attached', async () => {
  const u = unlockSetup(PAID_NO_RECEIPT, { rows: [], retryAt: null }, async () => ({ receiptNo: 'HRR9', pdf: Buffer.from('%PDF') }));
  await u.unlock();
  assert.deepStrictEqual([u.rows.b1.status, u.rows.b1.receiptNo, u.pushed], ['paid', 'HRR9', ['b1']]);
});

test('unlock: Check Status opened a blank receipt (HP 65794409) → receipt list searched before giving up', async () => {
  const blank = { rows: [{ paymentId: 'HPP1', amount: '100', result: 'unknown', note: '/public/reports/CustomerReceipt' }], retryAt: null };
  const u = unlockSetup(PAID_NO_RECEIPT, blank, async () => ({ receiptNo: 'HPR9', pdf: Buffer.from('%PDF') }));
  await u.unlock();
  assert.deepStrictEqual([u.rows.b1.receiptNo, u.unlocks.b1.status, u.puts.length, u.pushed], ['HPR9', 'paid', 1, ['b1']]);
  assert.doesNotMatch(u.alerts.join(), /unexpected portal answer/);
  const none = unlockSetup(PAID_NO_RECEIPT, blank); // not on the list either → still failed + both alerts, never re-tapped
  await none.unlock();
  assert.deepStrictEqual([none.unlocks.b1.status, none.due.b1, none.pushed], ['failed', undefined, []]);
  assert.match(none.alerts.join(), /unexpected portal answer.*PAID but no receipt/);
});

test('unlock: paid, no receipt anywhere → operator alerted to find it by hand, no "free" push', async () => {
  const u = unlockSetup(PAID_NO_RECEIPT, { rows: [], retryAt: null });
  await u.unlock();
  assert.deepStrictEqual([u.rows.b1.receiptNo, u.freed], [null, []]);
  assert.match(u.alerts.join(), /PAID but no receipt/);
});

test('captcha waiting and the app not polling the filing → one action push; app on it → none', async (ctx) => {
  ctx.mock.timers.enable({ apis: ['setTimeout'] });
  for (const [seen, want] of [['0', ['CAPTCHA']], [null, []]]) {
    const t = setup({ answers: ['x7k2'] });
    t.repo.getJob = async () => ({ step: 'vahan', seen: seen ?? String(Date.now()) });
    const pushed = [];
    await createRunner({ ...t, logger, onAction: async (_req, kind) => { pushed.push(kind); }, flows: { HR: flowWithCaptcha } }).run('b1', {});
    ctx.mock.timers.tick(10_000);
    await new Promise((r) => setImmediate(r));
    assert.deepStrictEqual(pushed, want);
  }
});
