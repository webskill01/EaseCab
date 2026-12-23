'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { TREASURY, passTreasury } = require('../treasury');
const { ocrReady, stopOcr } = require('../../ocr');

const HOST = TREASURY.HP.host;
const BANK = 'https://bank.example.test/payu';
// refused live as "ww68sD" (0ab93308 23 Dec): OCR reads small letters, himkosh takes only capitals
const CAPTCHA = `data:image/png;base64,${fs.readFileSync(path.join(__dirname, '../../ocr/fixtures/himkosh-WW68SD.png')).toString('base64')}`;

// Shape of the himkosh challan page the user pasted 2026-11-07: payment type, bank, code, declaration.
// Submits to the bank only when everything is filled right, else alerts (like the real page).
const HIMKOSH = (withBank = true) => `<form id="f" method="post" action="${BANK}">
  <input type="radio" name="pt" id="eb" value="eb"><label for="eb">e-banking</label>
  <input type="radio" name="pt" id="man" value="man"><label for="man">Manually</label>
  ${withBank ? '<select name="bank" id="ddlBank"><option value="">--Select--</option><option value="P1">PAYU - NetBanking /Debit /Credit Card/ UPI/QR</option></select>' : ''}
  <div><img src="${CAPTCHA}"><input type="text" name="code" placeholder="ENTER CODE"></div>
  <input type="checkbox" name="agree" id="agree"><label for="agree">I have read and understood</label>
  <input type="button" value="Cancel"><input type="submit" value="Proceed">
</form>
<script>document.getElementById('f').onsubmit = (e) => {
  const ok = document.getElementById('eb').checked && document.querySelector('select')?.value === 'P1'
    && document.getElementById('agree').checked && document.querySelector('[name=code]').value === 'WW68SD';
  if (!ok) { e.preventDefault(); alert('Invalid details'); }
};</script>`;

/** A browser context with the fake treasury page loaded; bank navigations captured. */
async function setup(chromium, html) {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  let found;
  const captured = new Promise((r) => { found = r; });
  await context.route(`${BANK}*`, (route) => { found(route.request().postData()); return route.abort(); });
  await context.route(`https://${HOST}/**`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept());
  await page.goto(`https://${HOST}/echallan`);
  return { browser, context, captured };
}

test('treasury pass-through: fills himkosh (e-banking, PAYU, OCR code, declaration) → bank captured; unknown page → null', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  t.after(stopOcr);
  if (!(await ocrReady())) return t.skip('ddddocr not installed');
  const io = { log: () => {} };

  const ok = await setup(chromium, HIMKOSH());
  t.after(() => ok.browser.close());
  const bank = await passTreasury(ok.context, TREASURY.HP, ok.captured, io);
  assert.ok(bank, 'bank page captured');
  assert.match(bank, /bank=P1/);
  assert.match(bank, /code=WW68SD/);

  const odd = await setup(chromium, HIMKOSH(false)); // no PAYU option → hand over the treasury page
  t.after(() => odd.browser.close());
  assert.strictEqual(await passTreasury(odd.context, TREASURY.HP, odd.captured, io), null);
});

test('treasury captcha OCR miss → the driver types it in the app (no hand-off); a timeout clears the lock', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  t.after(stopOcr);
  if (!(await ocrReady())) return t.skip('ddddocr not installed');
  const blank = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  const html = HIMKOSH().replace(CAPTCHA, blank); // OCR reads nothing off this

  const asked = [];
  const ok = await setup(chromium, html);
  t.after(() => ok.browser.close());
  const io = { log: () => {}, captcha: async (a) => { asked.push(a.step); return 'ww68sd'; } };
  assert.match(await passTreasury(ok.context, TREASURY.HP, ok.captured, io), /code=WW68SD/);
  assert.deepStrictEqual(asked, ['treasury']);

  const late = await setup(chromium, html);
  t.after(() => late.browser.close());
  const timeout = { log: () => {}, captcha: async () => { throw Object.assign(new Error('t'), { failureCode: 'captcha_timeout' }); } };
  await assert.rejects(passTreasury(late.context, TREASURY.HP, late.captured, timeout), (e) => e.failureCode === 'captcha_timeout' && e.atBank === true);
});

test('treasury page never loaded → the captured challan request is posted again, then filled', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  t.after(stopOcr);
  if (!(await ocrReady())) return t.skip('ddddocr not installed');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext();
  let found;
  const captured = new Promise((r) => { found = r; });
  await context.route(`${BANK}*`, (route) => { found(route.request().postData()); return route.abort(); });
  await context.route(`https://${HOST}/**`, (route) => route.fulfill({ contentType: 'text/html', body: HIMKOSH() }));
  await context.route('https://vahan.example.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<p>eTransPgi</p>' }));
  const page = await context.newPage(); // stuck on Vahan, as on the 2026-11-12 HR filings
  page.on('dialog', (d) => d.accept());
  await page.goto('https://vahan.example.test/eTransPgi');
  const again = { method: 'POST', action: `https://${HOST}/echallan`, fields: [['grn', '1']] };
  const bank = await passTreasury(context, { ...TREASURY.HP, findMs: 1500 }, captured, { log: () => {} }, again);
  assert.match(bank, /code=WW68SD/);
});

test('treasury dead on the first IP → re-posted on a fresh proxy session, then filled', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  t.after(stopOcr);
  if (!(await ocrReady())) return t.skip('ddddocr not installed');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const dead = await browser.newContext(); // eGRAS drops this IP (2026-11-18 ERR_CONNECTION_CLOSED)
  await dead.route(`https://${HOST}/**`, (route) => route.abort('connectionclosed'));
  await (await dead.newPage()).goto('about:blank');
  let found;
  const captured = new Promise((r) => { found = r; });
  const respawn = async () => {
    const c = await browser.newContext();
    await c.route(`${BANK}*`, (route) => { found(route.request().postData()); return route.abort(); });
    await c.route(`https://${HOST}/**`, (route) => route.fulfill({ contentType: 'text/html', body: HIMKOSH() }));
    c.on('page', (p) => p.on('dialog', (d) => d.accept()));
    return c;
  };
  const logs = [];
  const again = { method: 'POST', action: `https://${HOST}/echallan`, fields: [['grn', '1']] };
  const bank = await passTreasury(dead, { ...TREASURY.HP, findMs: 1500 }, captured, { log: (m) => logs.push(m) }, again, respawn);
  assert.match(bank, /code=WW68SD/);
  assert.ok(logs.some((m) => /fresh proxy session/.test(m)));
});

test('treasury post already failed before the wait started → re-posted at once, not after 90s (HR cf582e71)', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  t.after(stopOcr);
  if (!(await ocrReady())) return t.skip('ddddocr not installed');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const dead = await browser.newContext(); // no treasury tab: the failure landed before passTreasury listened
  await (await dead.newPage()).goto('about:blank');
  let found;
  const captured = new Promise((r) => { found = r; });
  const respawn = async () => {
    const c = await browser.newContext();
    await c.route(`${BANK}*`, (route) => { found(route.request().postData()); return route.abort(); });
    await c.route(`https://${HOST}/**`, (route) => route.fulfill({ contentType: 'text/html', body: HIMKOSH() }));
    c.on('page', (p) => p.on('dialog', (d) => d.accept()));
    return c;
  };
  const again = { method: 'POST', action: `https://${HOST}/echallan`, fields: [['grn', '1']] };
  const started = Date.now();
  const bank = await passTreasury(dead, TREASURY.HP, captured, { log: () => {} }, again, respawn, () => true); // real 90s findMs
  assert.match(bank, /code=WW68SD/);
  assert.ok(Date.now() - started < 30_000, `took ${Date.now() - started}ms`);
});

test('treasury tab hangs mid-load → treated as not loaded: re-posted on a fresh session (was a bare timeout → portal_error, lock left)', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  t.after(stopOcr);
  if (!(await ocrReady())) return t.skip('ddddocr not installed');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const hung = await browser.newContext(); // HR d354b3da 2026-11-21: eGRAS tab open, never reached domcontentloaded
  hung.setDefaultTimeout(1500);
  await hung.route(`https://${HOST}/slow.js`, () => {}); // never answered: the page sits on eGRAS before domcontentloaded
  await hung.route(`https://${HOST}/echallan`, (route) => route.fulfill({ contentType: 'text/html', body: `<script src="https://${HOST}/slow.js"></script>` }));
  const stuck = await hung.newPage();
  stuck.goto(`https://${HOST}/echallan`, { timeout: 0 }).catch(() => {});
  await new Promise((r) => setTimeout(r, 500));
  let found;
  const captured = new Promise((r) => { found = r; });
  const respawn = async () => {
    const c = await browser.newContext();
    await c.route(`${BANK}*`, (route) => { found(route.request().postData()); return route.abort(); });
    await c.route(`https://${HOST}/**`, (route) => route.fulfill({ contentType: 'text/html', body: HIMKOSH() }));
    c.on('page', (p) => p.on('dialog', (d) => d.accept()));
    return c;
  };
  const again = { method: 'POST', action: `https://${HOST}/echallan`, fields: [['grn', '1']] };
  const bank = await passTreasury(hung, { ...TREASURY.HP, findMs: 1500, loadMs: 1500 }, captured, { log: () => {} }, again, respawn);
  assert.match(bank, /code=WW68SD/);
});

test('treasury never loads, even re-posted → treasury_down (driver told the govt site is down)', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  let browser;
  try { browser = await chromium.launch(); } catch { return t.skip('chromium not installed'); } // CI has none
  t.after(() => browser.close());
  const dead = async () => {
    const c = await browser.newContext();
    await c.route(`https://${HOST}/**`, (route) => route.abort('connectionclosed'));
    return c;
  };
  const context = await dead();
  await (await context.newPage()).goto('about:blank');
  const again = { method: 'POST', action: `https://${HOST}/echallan`, fields: [['grn', '1']] };
  await assert.rejects(passTreasury(context, { ...TREASURY.HP, findMs: 1000 }, new Promise(() => {}), { log: () => {} }, again, dead),
    (e) => e.failureCode === 'treasury_down');
});

test('HP PayU result: status is read off PayU\'s own post, not the himkosh encdata hop (2026-11-20 log)', () => {
  assert.ok(TREASURY.HP.back.test('https://securepayments.payu.in/Himkosh/response'));
  assert.ok(!TREASURY.HP.back.test('https://himkosh.hp.nic.in/echallan/WebPages/wrfSuccessAfterBankTransaction.aspx'));
  assert.ok(!TREASURY.HP.back.test('https://securepayments.payu.in/Himkosh/request'));
});

test('treasuryUp: server answers TLS → true; open port that never answers (himkosh 2026-12-20) or closed → false', async () => {
  const { treasuryUp } = require('../treasury');
  const listen = async (srv) => { srv.listen(0, 'localhost'); await new Promise((r) => srv.once('listening', r)); return srv.address().port; };
  const talks = require('node:tls').createServer({}); // no cert: refuses with a TLS alert, i.e. it is alive
  assert.strictEqual(await treasuryUp('localhost', await listen(talks), 2000), true);
  talks.close();
  const open = [];
  const mute = require('node:net').createServer((s) => { s.on('error', () => {}); open.push(s); });
  const port = await listen(mute);
  assert.strictEqual(await treasuryUp('localhost', port, 500), false);
  open.forEach((s) => s.destroy());
  await new Promise((r) => mute.close(r));
  assert.strictEqual(await treasuryUp('localhost', port, 2000), false);
});

test('eGRAS-style Go covered by an overlay → DOM click still submits (once)', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  const html = `<form method="post" action="${BANK}"><input type="hidden" name="grn" value="1">
    <input type="submit" value="Continue" onclick="return confirm('continue?')"></form>
    <div style="position:fixed;inset:0;background:rgba(0,0,0,.3)">Charges for Online transaction!</div>`;
  let ok;
  try { ok = await setup(chromium, html); } catch { return t.skip('chromium not launchable (CI)'); }
  t.after(() => ok.browser.close());
  const logs = [];
  const bank = await passTreasury(ok.context, { host: HOST }, ok.captured, { log: (m) => logs.push(m) });
  assert.match(bank, /grn=1/);
  assert.ok(logs.some((m) => /covered by <div>.*DOM click/.test(m)), logs.join('\n')); // at once, not after GO_CLICK_MS
  await new Promise((r) => setTimeout(r, 50)); // the traffic line is logged after the return
  assert.ok(logs.some((m) => /^treasury page loaded in \d+ms$/.test(m)) && logs.some((m) => /^treasury traffic \(\d+ms on .+\): /.test(m)), logs.join('\n'));
});

test('eGRAS drops the challan to its home page after Go → treasury_down at once, lock cleared (867fb762)', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  const html = `<form method="post" action="https://${HOST}/default.aspx"><input type="submit" value="Continue"></form>`;
  let ok;
  try { ok = await setup(chromium, html); } catch { return t.skip('chromium not launchable (CI)'); }
  t.after(() => ok.browser.close());
  const t0 = Date.now();
  await assert.rejects(passTreasury(ok.context, { host: HOST }, ok.captured, { log: () => {} }), (e) => e.failureCode === 'treasury_down' && e.atBank === true);
  assert.ok(Date.now() - t0 < 10_000, 'not after the 20s verdict wait');
});

test('bank hand-off comes after the 20s verdict wait (eGRAS -> PayU in 21s) -> still taken, not no_qr (d79aac04)', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  const MID = 'https://mid.example.test/view';
  const html = `<form method="post" action="${MID}"><input type="submit" value="Continue"></form>`;
  let ok;
  try { ok = await setup(chromium, html); } catch { return t.skip('chromium not launchable (CI)'); }
  t.after(() => ok.browser.close());
  await ok.context.route(`${MID}*`, (route) => route.fulfill({ contentType: 'text/html', body: `<form id="g" method="post" action="${BANK}"><input type="hidden" name="grn" value="7"></form>
    <script>setTimeout(() => document.getElementById('g').submit(), 21000)</script>` }));
  assert.match(await passTreasury(ok.context, { host: HOST }, ok.captured, { log: () => {} }), /grn=7/);
});

test('eGRAS sits on its own GRN page 25s before PayU -> still taken, not no_qr (5f7eb000)', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  const html = `<form method="post" action="https://${HOST}/grnview"><input type="submit" value="Continue"></form>`;
  let ok;
  try { ok = await setup(chromium, html); } catch { return t.skip('chromium not launchable (CI)'); }
  t.after(() => ok.browser.close());
  await ok.context.route(`https://${HOST}/grnview*`, (route) => route.fulfill({ contentType: 'text/html', body: `<p>GRN 163348930</p>
    <form id="g" method="post" action="${BANK}"><input type="hidden" name="grn" value="9"></form>
    <script>setTimeout(() => document.getElementById('g').submit(), 25000)</script>` }));
  assert.match(await passTreasury(ok.context, { host: HOST }, ok.captured, { log: () => {} }), /grn=9/);
});

test('himkosh "Wrong Verification Code" → next captcha at once, not after the 20s verdict wait', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  t.after(stopOcr);
  if (!(await ocrReady())) return t.skip('ddddocr not installed');
  // 1st submit: the server says wrong (alert, then a fresh page), 2nd goes through
  const html = HIMKOSH().replace('if (!ok) {', "if (ok && !sessionStorage.tried) { sessionStorage.tried = 1; e.preventDefault(); alert('Wrong Verification Code'); return location.reload(); }\n  if (!ok) {");
  const ok = await setup(chromium, html);
  t.after(() => ok.browser.close());
  const logs = [];
  const t0 = Date.now();
  assert.match(await passTreasury(ok.context, TREASURY.HP, ok.captured, { log: (m) => logs.push(m) }), /code=WW68SD/);
  assert.ok(Date.now() - t0 < 15_000, `took ${Date.now() - t0}ms`);
  assert.ok(logs.some((m) => /wrong code/.test(m)), logs.join('\n'));
});

test('pickSession: bad proxy session → fresh ones (up to 8), then bank_down before Submit (no lock)', async () => {
  const { pickSession } = require('../treasury');
  // a page load, not a Node request: ProxyEmpire mobile IPs pass Node's GET yet time Chromium out (2 Dec)
  const ctx = (ok) => ({ newPage: async () => ({ close: async () => {}, goto: async () => { if (!ok) throw new Error('page.goto: net::ERR_TIMED_OUT'); return { status: () => 200 }; } }) });
  const cfg = { host: 'egras.test', probe: 'https://egras.test/' };
  const logs = [];
  const io = { log: (m) => logs.push(m) };
  const first = ctx(true);
  assert.strictEqual(await pickSession(first, cfg, null, io), first); // good IP: stays
  const good = ctx(true);
  let spawned = 0;
  assert.strictEqual(await pickSession(ctx(false), cfg, async () => { spawned += 1; return spawned === 2 ? good : ctx(false); }, io), good);
  assert.strictEqual(spawned, 2);
  await assert.rejects(pickSession(ctx(false), cfg, async () => ctx(false), io), (e) => e.failureCode === 'bank_down' && /8 proxy sessions/.test(e.message));
  assert.ok(logs.some((m) => /treasury probe 2: page.goto: net::ERR_TIMED_OUT/.test(m)));
});

test('pickSession: proxy 407 (quota/auth gone) is a failed probe, not ok (HR 4acbd1b9)', async () => {
  const { pickSession } = require('../treasury');
  const ctx = { newPage: async () => ({ close: async () => {}, goto: async () => ({ status: () => 407 }) }) };
  await assert.rejects(pickSession(ctx, { host: 'egras.test', probe: 'https://egras.test/' }, null, { log: () => {} }), (e) => e.failureCode === 'bank_down');
});

test('stopProbe: a filing that ended first (already_paid, 161c90ff) closes the open probe tab and spawns no more', async () => {
  const { pickSession, stopProbe } = require('../treasury');
  let closed = 0;
  let spawned = 0;
  // goto hangs until its tab is closed, as a slow proxy load would
  const ctx = { newPage: async () => { let fail; const hung = new Promise((_, r) => { fail = r; }); return { close: async () => { closed += 1; fail(new Error('Target page closed')); }, goto: () => hung }; } };
  const halt = {};
  const run = pickSession(ctx, { host: 'egras.test', probe: 'https://egras.test/' }, async () => { spawned += 1; return ctx; }, { log: () => {} }, halt);
  await new Promise((r) => setImmediate(r));
  stopProbe(halt);
  await assert.rejects(run, (e) => e.failureCode === 'bank_down');
  assert.strictEqual(spawned, 0);
  assert.ok(closed >= 1);
});

test('slow treasury load is waited out, not re-posted (238a9491: the 2nd post bounced back to Vahan)', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  let browser;
  try { browser = await chromium.launch(); } catch { return t.skip('chromium not installed'); }
  t.after(() => browser.close());
  const context = await browser.newContext();
  let found;
  const captured = new Promise((r) => { found = r; });
  await context.route(`${BANK}*`, (route) => { found(route.request().postData()); return route.abort(); });
  const form = `<form method="post" action="${BANK}"><input type="hidden" name="grn" value="1"><input type="submit" value="Continue"></form>`;
  await context.route(`https://${HOST}/**`, async (route) => { await new Promise((r) => setTimeout(r, 3000)); return route.fulfill({ contentType: 'text/html', body: form }); });
  (await context.newPage()).goto(`https://${HOST}/echallan`).catch(() => {});
  const logs = [];
  const again = { method: 'POST', action: `https://${HOST}/echallan`, fields: [['grn', '1']] };
  const bank = await passTreasury(context, { host: HOST, findMs: 10_000, loadMs: 10_000 }, captured, { log: (m) => logs.push(m) }, again);
  assert.match(bank, /grn=1/);
  assert.ok(!logs.some((m) => /posting the challan request again/.test(m)), logs.join('\n'));
});

/** eGRAS Go: the GRN alert, then its own page (still with a Continue button on it) at /grnview, posts counted. */
async function grnSetup(chromium, grnView) {
  const html = `<form method="post" action="https://${HOST}/grnview"><input type="submit" value="Continue"
    onclick="alert('Please note down GRN/TransactionID for your future reference: 163934497')"></form>`;
  const ok = await setup(chromium, html);
  ok.posts = 0;
  await ok.context.route(`https://${HOST}/grnview*`, (route) => { ok.posts += 1; return grnView(route); });
  return ok;
}

test('GRN given but PayU only after 45s → waited for, Go not pressed again (12701a5d, 7e466c36)', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  let ok;
  try {
    ok = await grnSetup(chromium, (route) => route.fulfill({ contentType: 'text/html', body: `<form method="post" action="https://${HOST}/grnview"><input type="submit" value="Continue"></form>
      <form id="g" method="post" action="${BANK}"><input type="hidden" name="grn" value="11"></form>
      <script>setTimeout(() => document.getElementById('g').submit(), 45000)</script>` }));
  } catch { return t.skip('chromium not launchable (CI)'); }
  t.after(() => ok.browser.close());
  assert.match(await passTreasury(ok.context, { host: HOST }, ok.captured, { log: () => {} }), /grn=11/);
  assert.strictEqual(ok.posts, 1);
});

test('GRN given, PayU never comes → treasury_down with the lock cleared, Go pressed once', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  let ok;
  try {
    ok = await grnSetup(chromium, (route) => route.fulfill({ contentType: 'text/html', body: `<form method="post" action="https://${HOST}/grnview"><input type="submit" value="Continue"></form>` }));
  } catch { return t.skip('chromium not launchable (CI)'); }
  t.after(() => ok.browser.close());
  await assert.rejects(passTreasury(ok.context, { host: HOST, grnMs: 22_000 }, ok.captured, { log: () => {} }),
    (e) => e.failureCode === 'treasury_down' && e.atBank === true);
  assert.strictEqual(ok.posts, 1);
});

test('connection lost after the GRN → treasury_down at once, not after the long wait', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  let ok;
  try { ok = await grnSetup(chromium, (route) => route.abort('connectionclosed')); } catch { return t.skip('chromium not launchable (CI)'); }
  t.after(() => ok.browser.close());
  const t0 = Date.now();
  await assert.rejects(passTreasury(ok.context, { host: HOST }, ok.captured, { log: () => {} }), (e) => e.failureCode === 'treasury_down' && e.atBank === true);
  assert.ok(Date.now() - t0 < 10_000, `took ${Date.now() - t0}ms`);
});
