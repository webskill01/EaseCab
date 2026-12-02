'use strict';
/* global localStorage -- page.evaluate callbacks run in the browser */

const test = require('node:test');
const assert = require('node:assert');
const { carryStorage, resendReturn } = require('../bank');
const { receiptOn } = require('../payuQr');

const CHECKPOST = 'https://services.parivahan.gov.in/checkpostv4/';
// null when playwright or its browser is missing
const launch = async () => { try { return await require('playwright').chromium.launch(); } catch { return null; } };
const page = (html = '<p>x</p>') => (route) => route.fulfill({ contentType: 'text/html', body: html });

test('fresh proxy session gets checkpostv4\'s payment id + amount; its own clear() is not undone', async (t) => {
  const browser = await launch();
  if (!browser) return t.skip('no Chromium here (CI installs no browsers)');
  t.after(() => browser.close());
  const first = await browser.newContext();
  await first.route('https://**/*', page());
  const p1 = await first.newPage();
  await p1.goto(`${CHECKPOST}easecab-pay.html`);
  await p1.evaluate(() => localStorage.setItem('$r*.c#p.t', 'enc-id'));
  await p1.goto('https://egrashry.nic.in/x');
  await p1.evaluate(() => localStorage.setItem('egras', '1'));

  const fresh = await browser.newContext();
  await carryStorage(first, fresh);
  await fresh.route('https://**/*', page());
  const p2 = await fresh.newPage();
  await p2.goto(`${CHECKPOST}bank/paymentProcess`);
  assert.strictEqual(await p2.evaluate(() => localStorage.getItem('$r*.c#p.t')), 'enc-id');
  await p2.evaluate(() => localStorage.clear()); // the return page's localClearData
  await p2.goto(`${CHECKPOST}public/reports/CustomerReceipt`);
  assert.strictEqual(await p2.evaluate(() => localStorage.getItem('$r*.c#p.t')), null);
  await p2.goto('https://egrashry.nic.in/x');
  assert.strictEqual(await p2.evaluate(() => localStorage.getItem('egras')), null); // parivahan only
});

test('failed bank return → the same POST sent once on a fresh session, which awaitPaid then watches', async (t) => {
  const browser = await launch();
  if (!browser) return t.skip('no Chromium here (CI installs no browsers)');
  t.after(() => browser.close());
  const fresh = await browser.newContext();
  let got;
  await fresh.route('https://egrashry.nic.in/**', (route) => { got = route.request().postData(); return route.fulfill({ contentType: 'text/html', body: 'ok' }); });
  const req = {
    url: () => 'https://egrashry.nic.in/WebPages/BankResponseHandling.aspx',
    method: () => 'POST',
    headers: () => ({ 'content-type': 'application/x-www-form-urlencoded' }),
    postData: () => 'status=success&txnid=T1',
  };
  const ref = { grn: null };
  let probes = 0;
  const reprobe = async () => { probes += 1; return fresh; };
  await resendReturn(req, ref, reprobe, { log: () => {} });
  assert.strictEqual(resendReturn(req, ref, reprobe, { log: () => {} }), null); // once only
  for (let i = 0; i < 50 && !got; i += 1) await new Promise((r) => setTimeout(r, 100));
  assert.strictEqual(got, 'status=success&txnid=T1');
  assert.strictEqual(probes, 1);
  assert.strictEqual(ref.resent, fresh);
});

test('receiptOn looks through every context it is given (the re-sent session too)', async () => {
  const fake = (text, canvases) => ({ locator: (s) => (s === 'body' ? { innerText: async () => text } : { count: async () => canvases }) });
  const ctx = (pages) => ({ pages: () => pages });
  const found = await receiptOn([ctx([fake('PayU', 0)]), ctx([fake('Receipt No : HR261202000123 ...', 1)])]);
  assert.ok(found);
  assert.strictEqual(await receiptOn(ctx([fake('PayU', 0)])), null);
});
