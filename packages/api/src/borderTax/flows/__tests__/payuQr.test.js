'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { decodeQr, RECEIPT_RE } = require('../payuQr');

test('RECEIPT_RE: reads the HR receipt number off the receipt page text', () => {
  assert.strictEqual('Receipt No. : HRR2611110355752\nBank Ref'.match(RECEIPT_RE)[1], 'HRR2611110355752');
});

test('decodeQr: reads the full upi link (amount + txn ref) from a QR PNG; junk → null', () => {
  const png = require('fs').readFileSync(require('path').join(__dirname, 'fixtures/upi-qr.png'));
  assert.strictEqual(decodeQr(png), 'upi://pay?pa=test@payu&am=100.00&tr=TEST1&mode=04');
  assert.strictEqual(decodeQr(Buffer.from('not a png')), null);
});

test('openQr: blank PayU checkout (footer links only) → reload after ~8s (not 30s+) → QR', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  let browser;
  try { browser = await chromium.launch(); } catch { return t.skip('chromium not launchable (CI)'); }
  t.after(() => browser.close());
  const { openQr } = require('../payuQr');
  const png = require('fs').readFileSync(require('path').join(__dirname, 'fixtures/upi-qr.png')).toString('base64');
  let loads = 0;
  const context = await browser.newContext();
  await context.route('https://api.payu.in/**', (route) => {
    loads += 1;
    const body = loads === 1 ? '<body><a href="#">Privacy Policy</a> | <a href="#">Manage Consent</a></body>' : `<body><button>Pay</button><img width="200" height="200" src="data:image/png;base64,${png}"></body>`;
    return route.fulfill({ contentType: 'text/html', body });
  });
  const page = await context.newPage();
  const logs = [];
  const started = Date.now();
  await page.goto('https://api.payu.in/public/#/x/paymentoptions');
  const { qr } = await openQr(page, { log: (m) => logs.push(m) });
  assert.match(qr, /^data:image\/png;base64,/);
  assert.ok(logs.some((m) => /blank.*reload 1/.test(m)), logs.join('\n'));
  assert.ok(Date.now() - started < 20_000, `took ${Date.now() - started}ms`);
});

test('openQr: checkout blank again after the reload → reloaded once more, not a 25s wait (HR cf582e71)', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  let browser;
  try { browser = await chromium.launch(); } catch { return t.skip('chromium not launchable (CI)'); }
  t.after(() => browser.close());
  const { openQr } = require('../payuQr');
  const png = require('fs').readFileSync(require('path').join(__dirname, 'fixtures/upi-qr.png')).toString('base64');
  let loads = 0;
  const context = await browser.newContext();
  await context.route('https://api.payu.in/**', (route) => {
    loads += 1;
    const body = loads <= 2 ? '<body><a href="#">Privacy Policy</a></body>' : `<body><button>Pay</button><img width="200" height="200" src="data:image/png;base64,${png}"></body>`;
    return route.fulfill({ contentType: 'text/html', body });
  });
  const page = await context.newPage();
  const logs = [];
  const started = Date.now();
  await page.goto('https://api.payu.in/public/#/x/paymentoptions');
  await openQr(page, { log: (m) => logs.push(m) });
  assert.ok(logs.some((m) => /reload 2/.test(m)), logs.join(' | '));
  assert.ok(Date.now() - started < 25_000, `took ${Date.now() - started}ms`);
});

test('findQr: skips a bigger square logo, takes the QR that decodes; logo only → null', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  let browser;
  try { browser = await chromium.launch(); } catch { return t.skip('chromium not launchable (CI)'); }
  t.after(() => browser.close());
  const { findQr } = require('../payuQr');
  const png = require('fs').readFileSync(require('path').join(__dirname, 'fixtures/upi-qr.png')).toString('base64');
  const logo = '<svg width="300" height="300"><rect width="300" height="300" fill="#2a6"/></svg>';
  const page = await browser.newPage();
  await page.setContent(`<body>${logo}<img width="200" height="200" src="data:image/png;base64,${png}"></body>`);
  assert.strictEqual((await findQr(page))?.upi, 'upi://pay?pa=test@payu&am=100.00&tr=TEST1&mode=04');
  await page.setContent(`<body>${logo}</body>`);
  assert.strictEqual(await findQr(page), null);
});

test('findQr: a QR no img/canvas/svg holds (CSS background) is read off the viewport, cropped (HP 9e3f62a3)', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  let browser;
  try { browser = await chromium.launch(); } catch { return t.skip('chromium not launchable (CI)'); }
  t.after(() => browser.close());
  const { findQr } = require('../payuQr');
  const { PNG } = require('pngjs');
  const png = require('fs').readFileSync(require('path').join(__dirname, 'fixtures/upi-qr.png')).toString('base64');
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.setContent(`<body><div style="margin:200px 0 0 600px;width:220px;height:220px;background:url(data:image/png;base64,${png}) 0 0/cover"></div></body>`);
  const found = await findQr(page);
  assert.strictEqual(found?.upi, 'upi://pay?pa=test@payu&am=100.00&tr=TEST1&mode=04');
  const { width } = PNG.sync.read(found.shot);
  assert.ok(width < 400, `cropped to the QR, not the page (${width}px)`);
});

test('openQr: HP webcheckoutpro — dummy QR until "Generate QR" is pressed', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  let browser;
  try { browser = await chromium.launch(); } catch { return t.skip('chromium not launchable (CI)'); }
  t.after(() => browser.close());
  const { openQr } = require('../payuQr');
  const png = require('fs').readFileSync(require('path').join(__dirname, 'fixtures/upi-qr.png')).toString('base64');
  const context = await browser.newContext();
  await context.route('https://api.payu.in/**', (route) => route.fulfill({ contentType: 'text/html', body: `<body>
    <div id="q"><svg width="200" height="200"><rect width="200" height="200" fill="#999"/></svg></div>
    <button onclick="document.getElementById('q').innerHTML='<img width=200 height=200 src=data:image/png;base64,${png}>'">Generate QR</button></body>` }));
  const page = await context.newPage();
  await page.goto('https://api.payu.in/webcheckoutpro/x/y/recommended');
  const { upi } = await openQr(page, { log: () => {} });
  assert.strictEqual(upi, 'upi://pay?pa=test@payu&am=100.00&tr=TEST1&mode=04');
});

test('openQr: checkout parked on its method list (UPI / Cards / Net Banking) -> taps UPI -> QR (HR 9699a350)', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  let browser;
  try { browser = await chromium.launch(); } catch { return t.skip('chromium not launchable (CI)'); }
  t.after(() => browser.close());
  const { openQr } = require('../payuQr');
  const png = require('fs').readFileSync(require('path').join(__dirname, 'fixtures/upi-qr.png')).toString('base64');
  const context = await browser.newContext();
  await context.route('https://api.payu.in/**', (route) => route.fulfill({ contentType: 'text/html', body: `<body><h3>Payment options</h3>
    <div id="q"></div><span style="display:none">UPI</span><ul><li onclick="document.getElementById('q').innerHTML='<img width=200 height=200 src=data:image/png;base64,${png}>'">UPI</li>
    <li>Cards</li><li>Net Banking</li><li>NEFT/RTGS</li></ul></body>` }));
  const page = await context.newPage();
  await page.goto('https://api.payu.in/public/#/x/paymentoptions');
  const { upi } = await openQr(page, { log: () => {} });
  assert.strictEqual(upi, 'upi://pay?pa=test@payu&am=100.00&tr=TEST1&mode=04');
});

test('openQr: bailed as blank, then the method list drew at once -> keeps looking, taps UPI (HR e1ad0830)', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  let browser;
  try { browser = await chromium.launch(); } catch { return t.skip('chromium not launchable (CI)'); }
  t.after(() => browser.close());
  const { openQr } = require('../payuQr');
  const png = require('fs').readFileSync(require('path').join(__dirname, 'fixtures/upi-qr.png')).toString('base64');
  const context = await browser.newContext();
  await context.route('https://api.payu.in/**', (route) => route.fulfill({ contentType: 'text/html', body: `<body><div id="q"></div>
    <ul id="m" style="display:none"><li onclick="document.getElementById('q').innerHTML='<img width=200 height=200 src=data:image/png;base64,${png}>'">UPI</li>
    <li>Cards</li><li>Net Banking</li></ul></body>` }));
  const page = await context.newPage();
  await page.goto('https://api.payu.in/public/#/x/paymentoptions');
  // the list draws right after the 2nd blank look past 8 s = the bail check (the race HR e1ad0830 lost)
  const t0 = Date.now();
  const orig = page.$$eval.bind(page);
  let blanks = 0;
  page.$$eval = async (...a) => {
    const r = await orig(...a);
    if (r === '' && Date.now() - t0 >= 8000 && ++blanks === 2) await page.evaluate("document.getElementById('m').style.display = ''");
    return r;
  };
  const logs = [];
  const { upi } = await openQr(page, { log: (m) => logs.push(m) });
  assert.strictEqual(upi, 'upi://pay?pa=test@payu&am=100.00&tr=TEST1&mode=04');
  assert.ok(!logs.some((m) => /reload/.test(m)), 'no reload of a drawn checkout');
});

test('watchStatus: reads PayU status off the post-back to the treasury only, until stopped', () => {
  const { watchStatus } = require('../payuQr');
  const { EventEmitter } = require('events');
  const ctx = new EventEmitter();
  const post = (url, body) => ctx.emit('request', { method: () => 'POST', url: () => url, postData: () => body });
  const w = watchStatus(ctx, /egrashry\.nic\.in/i);
  post('https://secure.payu.in/_payment', 'status=success');
  assert.strictEqual(w.status(), null, 'other hosts ignored');
  post('https://egrashry.nic.in/WebPages/BankResponseHandling.aspx', 'mihpayid=1&status=SUCCESS');
  assert.strictEqual(w.status(), 'success');
  post('https://egrashry.nic.in/WebPages/TransactionFailure.aspx', 'status=failure&unmappedstatus=userCancelled&error=E1605&error_Message=Transaction+cancelled+by+user');
  assert.deepStrictEqual([w.status(), w.reason()], ['failure', 'userCancelled / E1605 / Transaction cancelled by user']);
  w.stop();
  assert.strictEqual(ctx.listenerCount('request'), 0);
});

test('receiptPdf: its headless browser leaves the signals to worker.js (a deploy SIGINT killed a paid filing)', async (t) => {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { return t.skip('playwright not installed'); }
  const { receiptPdf } = require('../payuQr');
  const real = chromium.launch;
  let opts;
  chromium.launch = async (o) => { opts = o; throw new Error('stop here'); };
  t.after(() => { chromium.launch = real; });
  const page = { waitForTimeout: async () => {}, evaluate: async () => {}, content: async () => '<head></head>' };
  assert.strictEqual(await receiptPdf(page, () => {}), null);
  assert.deepStrictEqual(opts, { handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
});
