'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { BORDER_TAX } = require('@easecab/shared');
const { awaitSbiPaid, openSbiQr } = require('../sbiQr');

/** Fake SBI QR page: `status` is what SBI's "Transaction Status" line reads; no receipt anywhere. */
function fakePage(url, status) {
  const page = {
    url: () => url,
    evaluate: async () => status,
    locator: () => ({ innerText: async () => '', count: async () => 0 }),
  };
  page.context = () => ({ pages: () => [page] });
  return page;
}
const io = { log: () => {} };

test('SBI reports a failed payment → payment_failed', async () => {
  const page = fakePage('https://merchant.sbi.bank.in/merchant/merchantinterotherconfirm.htm', 'Transaction Failed');
  await assert.rejects(awaitSbiPaid(page, io, 60), { failureCode: 'payment_failed' });
});

test('"Collect Request Initiated Successfully" is not a failure; out of time → payment_timeout', async () => {
  const page = fakePage('https://merchant.sbi.bank.in/x', 'Collect Request Initiated Successfully');
  await assert.rejects(awaitSbiPaid(page, io, 1 - BORDER_TAX.PAY_GRACE_SEC), { failureCode: 'payment_timeout' });
});

test('SBI hands an expired QR back to parivahan with no receipt → payment_timeout, not payment_unknown; off the pay step once it leaves SBI', async () => {
  const page = fakePage('https://services.parivahan.gov.in/checkpostv4/', '');
  let paid = 0;
  await assert.rejects(awaitSbiPaid(page, { ...io, paid: async () => { paid += 1; } }, 1 - BORDER_TAX.PAY_GRACE_SEC), { failureCode: 'payment_timeout' });
  assert.strictEqual(paid, 1, 'no more "pay" reminders after SBI');
});

/** SBI answers the first request with `firstBody`, the next with its options page (UPI link + links). */
async function sbiPage(t, firstBody) {
  let browser;
  try { browser = await require('playwright').chromium.launch(); } catch { return null; } // CI has none
  t.after(() => browser.close());
  const context = await browser.newContext();
  const seen = [];
  await context.route('https://merchant.sbi.bank.in/**', (route) => {
    seen.push(route.request().postData());
    return route.fulfill({ contentType: 'text/html', body: seen.length === 1 ? firstBody : '<a href="#" onclick="paySubmitUPI(\'UPI\')">UPI</a><script>function paySubmitUPI() { throw new Error("upi opened"); }</script>' });
  });
  const page = await context.newPage();
  await page.goto('https://merchant.sbi.bank.in/merchant/merchantprelogin.htm');
  seen[0] = 'first';
  return { page, seen };
}
const POST = { method: 'POST', action: 'https://merchant.sbi.bank.in/merchant/merchantprelogin.htm', fields: [['encdata', 'x1']] };

test('SBI page stays blank → the same request sent once more, then UPI opened (26d9641d)', async (t) => {
  const s = await sbiPage(t, '');
  if (!s) return t.skip('no Chromium here (CI installs no browsers)');
  await assert.rejects(openSbiQr(s.page, io, POST), /upi opened/);
  assert.deepStrictEqual(s.seen, ['first', 'encdata=x1']);
});

test('SBI shows a page without UPI → not sent again, no_qr', async (t) => {
  const s = await sbiPage(t, '<button>Net Banking</button>');
  if (!s) return t.skip('no Chromium here (CI installs no browsers)');
  await assert.rejects(openSbiQr(s.page, io, POST), { failureCode: 'no_qr' });
  assert.deepStrictEqual(s.seen, ['first']);
});
