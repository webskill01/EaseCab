'use strict';
/* global document -- shrink() and shown() run in the browser */

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { CHALLAN, LOOKUP_RESULT, isPendingChallan } = require('@easecab/shared');
const { parseList, parseDetails, isNoChallan } = require('./echallanParse');

const HASHED = /^[\w-]+\.[0-9a-f]{16}\.(js|css)$/;
const TYPES = Object.freeze({ js: 'application/javascript', css: 'text/css' });
const DETAILS = '.modal-container';
const VIEWER = '.image-viewer-box';
const PHOTO_MAX = 4;
const ROWS = 'table tbody tr';
const ROW_TEXT = /Pending|Disposed|Paid|Court/i;

/** Hashed JS/CSS from disk, downloaded once on first miss (spike: form open 3.5 s → 1.3 s). */
async function serveBundles(ctx, dir) {
  await ctx.route((u) => u.href.startsWith(CHALLAN.ORIGIN) && HASHED.test(u.pathname.split('/').pop()), async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    const file = path.join(dir, name);
    const body = await fs.readFile(file).catch(() => null);
    if (body) return route.fulfill({ body, contentType: TYPES[name.split('.').pop()] });
    const res = await route.fetch();
    const buf = await res.body();
    if (res.ok()) { await fs.mkdir(dir, { recursive: true }); await fs.writeFile(`${file}.part`, buf); await fs.rename(`${file}.part`, file); }
    return route.fulfill({ response: res, body: buf });
  });
}

async function openForm(p, regnNo, regnDate) {
  await p.goto(`${CHALLAN.ORIGIN}challan/challan-services`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await p.getByText('Check Pending Challan Status', { exact: true }).first().click();
  await p.locator('label[for=RC], #RC').first().click();
  await p.locator('[formcontrolname=vehicleNumber]').fill(regnNo);
  await p.locator('input[type=date]').fill(regnDate);
}

/** One captcha try → 'table' | 'none' | 'retry'. Other portal popups throw (→ 502 portal_error). */
async function tryOnce(p, readCaptcha) {
  const code = await readCaptcha(await p.locator('img[src^="data:image"]').first().getAttribute('src'));
  if (!code) return 'retry';
  await p.locator('[formcontrolname=captcha]').fill(code);
  await p.getByRole('button', { name: 'GET DETAILS' }).click();
  const end = Date.now() + CHALLAN.STEP_MS;
  while (Date.now() < end) {
    if (await p.locator(ROWS).filter({ hasText: ROW_TEXT }).count()) return 'table';
    const swal = p.locator('.swal2-title');
    if (await swal.isVisible().catch(() => false)) {
      const text = (await swal.innerText()).trim();
      await p.locator('.swal2-confirm').click().catch(() => {});
      if (isNoChallan(text)) return 'none';
      if (/captcha/i.test(text)) return 'retry';
      throw new Error(`echallan popup: ${text.replace(/\d/g, '#').slice(0, 120)}`); // digits masked: the text may echo the regn
    }
    await p.waitForTimeout(250);
  }
  throw new Error('echallan no answer');
}

async function readTable(p) {
  const headers = await p.locator('table thead th').allInnerTexts();
  const rows = await p.locator(ROWS).filter({ hasText: ROW_TEXT }).evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.innerText.trim())));
  return parseList({ headers, rows });
}

/** Row i: VIEW DETAILS is button 1, VIEW IMAGE is button 0 (icon-only, capture 2026-11-30). The owner name is never read. */
async function readDetails(p, i) {
  await p.locator(ROWS).filter({ hasText: ROW_TEXT }).nth(i).locator('button').nth(1).click();
  const box = p.locator(DETAILS).filter({ hasText: /View Challan Details/i }).last();
  await box.locator('.offense-row-card, .location-text').first().waitFor();
  const raw = await box.evaluate((el) => ({
    location: el.querySelector('.location-text')?.innerText ?? '',
    offences: [...el.querySelectorAll('.offense-row-card')].map((c) => ({ section: c.querySelector('.act-value')?.innerText ?? '', text: c.querySelector('.offense-name-block h4')?.innerText ?? '' })),
  }));
  await box.locator('.btn-close-footer, .close-header-btn').first().click();
  await box.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  return parseDetails(raw);
}

/** Shrink the shown photo in the page (no image library on the node) → base64 JPEG. */
const shrink = (img, { max, q }) => {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q).split(',')[1];
};

/** Photo → base64 JPEG. eChallan serves some photos from another host (no CORS), which taints the canvas: screenshot the shown image instead. */
async function grab(img) {
  try {
    return await img.evaluate(shrink, { max: CHALLAN.PHOTO_MAX_PX, q: CHALLAN.PHOTO_QUALITY });
  } catch (err) {
    if (!/tainted/i.test(err.message)) throw err;
    return (await img.screenshot({ type: 'jpeg', quality: Math.round(CHALLAN.PHOTO_QUALITY * 100) })).toString('base64');
  }
}

/** Wait until the viewer shows a loaded photo different from `prev` (last 64 chars of its src). */
const shown = (p, prev) => p.waitForFunction(({ sel, pv }) => {
  const im = document.querySelector(sel);
  return Boolean(im && im.naturalWidth > 300 && im.src.slice(-64) !== pv);
}, { sel: `${VIEWER} img.viewer-img`, pv: prev }, { timeout: CHALLAN.IMAGE_MS }).then(() => true, () => false);

/** Row i's camera photos: the viewer shows one at a time, "(1 / 2)" + next button. [] when none arrive in time. */
async function readPhotos(p, i) {
  await p.locator(ROWS).filter({ hasText: ROW_TEXT }).nth(i).locator('button').nth(0).click();
  const viewer = p.locator(VIEWER).last();
  const img = viewer.locator('img.viewer-img');
  const photos = [];
  if (await shown(p, '')) {
    const counter = await viewer.locator('.viewer-counter').innerText().catch(() => '');
    const total = Math.min(PHOTO_MAX, Number((counter.match(/\/\s*(\d+)/) || [])[1] || 1));
    for (let k = 0; k < total; k++) {
      photos.push(await grab(img));
      if (k + 1 === total) break;
      const prev = await img.evaluate((im) => im.src.slice(-64)); // before Next, so a fast swap isn't missed
      await viewer.locator('.next-btn').click();
      if (!(await shown(p, prev))) break;
    }
  }
  await viewer.locator('.viewer-close-btn').click().catch(() => p.keyboard.press('Escape'));
  await viewer.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  return photos;
}

/**
 * @param {{ chromium: object, readCaptcha: (src: string) => Promise<string>, dir?: string }} deps
 */
function createEchallan({ chromium, readCaptcha, dir = path.join(os.homedir(), '.cache', 'easecab-echallan') }) {
  async function fill(p, list, skipPhotos) {
    let photoBudget = CHALLAN.PHOTO_MAX_CHALLANS;
    for (let i = 0; i < list.length; i++) {
      Object.assign(list[i], await readDetails(p, i), { photos: [] });
      if (isPendingChallan(list[i].status) && !skipPhotos.includes(list[i].challanNo) && photoBudget > 0) {
        photoBudget -= 1;
        list[i].photos = await readPhotos(p, i);
      }
    }
    return list;
  }

  /** @returns {Promise<{ status: string, challans?: object[] }>} */
  async function check({ regnNo, regnDate, skipPhotos = [] }) {
    const browser = await chromium.launch({ headless: true });
    try {
      const ctx = await browser.newContext({ locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
      await serveBundles(ctx, dir);
      const p = await ctx.newPage();
      p.setDefaultTimeout(CHALLAN.STEP_MS);
      await openForm(p, regnNo, regnDate);
      for (let t = 0; t < CHALLAN.CAPTCHA_TRIES; t++) {
        const r = await tryOnce(p, readCaptcha);
        if (r === 'none') return { status: LOOKUP_RESULT.OK, challans: [] };
        if (r === 'table') return { status: LOOKUP_RESULT.OK, challans: await fill(p, await readTable(p), skipPhotos) };
      }
      return { status: LOOKUP_RESULT.CAPTCHA_FAILED };
    } finally {
      await browser.close();
    }
  }
  return { check };
}

module.exports = { createEchallan, grab };
