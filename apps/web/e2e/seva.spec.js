import { test, expect, devices } from '@playwright/test'

/**
 * Seva → Border Tax E2E (Phase 26). API network-mocked: the filing walks
 * awaiting_captcha → filling → handed_off on one preparing screen, then Payment Details, and the
 * hand-off form must POST to the (mocked) bank page in a NEW tab. Also: non-member gate, failure
 * result + Try again, and a running filing reopening when the driver comes back.
 * SHOTS=<dir> saves a screenshot per step (visual review).
 */
test.use({ ...devices['Pixel 5'] })

const ok = (data, meta) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data, meta }) })
const BANK = 'https://bank.example.test/pay'
const HOUR = 3_600_000
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) }

function filingState(step) {
  const taxFrom = new Date(Date.now() + HOUR)
  const base = { id: 'f1', vehicleNo: 'PB01C9079', stateCd: 'HR', checkpost: 'PANCHKULA', seats: '4+1', taxFrom, taxUpto: new Date(taxFrom.getTime() + 86_340_000), taxPaise: null, failureCode: null, createdAt: new Date() }
  const deadline = new Date(Date.now() + 200_000)
  if (step === 0) return { ...base, status: 'awaiting_captcha', live: { step: 'vahan', captcha: 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=', canRefresh: true, deadline, started: new Date(), handoff: null } }
  if (step === 1) return { ...base, status: 'filling', live: { step: 'filling', captcha: null, deadline: null, started: new Date(), handoff: null } }
  if (step === 3) return { ...base, status: 'failed', failureCode: filingState.failureCode, live: null }
  return { ...base, status: 'handed_off', taxPaise: 23000, live: { step: 'filling', captcha: null, deadline: null, started: new Date(), handoff: { method: 'POST', action: BANK, fields: [['encdata', 'e1']] } } }
}

async function mockSeva(page, { member = true, failed = false, running = false, failureCode = 'portal_error' } = {}) {
  filingState.failureCode = failureCode
  let step = failed ? 3 : running ? 1 : 0
  let created = failed || running
  const bankPosts = []
  const refreshes = []
  await page.route('**/api/v1/auth/refresh', (r) => r.fulfill(ok({ refreshed: true })))
  await page.route('**/api/v1/subscriptions/me', (r) => r.fulfill(ok(member
    ? { status: 'active', isActive: true, expiresAt: new Date(Date.now() + 20 * 86_400_000).toISOString() }
    : { status: 'expired', isActive: false, expiresAt: null })))
  await page.route('**/api/v1/border-tax?**', (r) => r.fulfill(ok({ filings: created ? [filingState(step)] : [] }, { nextCursor: null })))
  await page.route('**/api/v1/border-tax', (r) => { created = true; return r.fulfill({ ...ok({ filing: filingState(0) }), status: 201 }) })
  await page.route('**/api/v1/border-tax/f1', (r) => {
    const body = ok({ filing: filingState(step) })
    if (step === 1 && !running) step = 2 // one poll of 'filling', then the payment page is ready
    return r.fulfill(body)
  })
  await page.route('**/api/v1/border-tax/f1/captcha/refresh', (r) => { refreshes.push(1); return r.fulfill(ok({ id: 'f1' })) })
  await page.route('**/api/v1/border-tax/f1/captcha', (r) => { step = 1; return r.fulfill(ok({ id: 'f1' })) })
  await page.context().route(BANK, (r) => { bankPosts.push(r.request().postData()); return r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Bank page</h1>' }) })
  return { bankPosts, refreshes }
}

async function fillForm(page) {
  await page.getByLabel(/vehicle number/i).fill('pb01 c9079')
  await page.getByRole('combobox', { name: /^state/i }).selectOption('HR')
  await page.getByRole('combobox', { name: /^border/i }).selectOption('PANCHKULA')
  await page.getByLabel(/distance/i).fill('50')
  await page.getByRole('checkbox').check()
}

test('border tax tab: one preparing screen (captcha inline) → Payment Details → bank page in a new tab', async ({ page }) => {
  const { bankPosts, refreshes } = await mockSeva(page)
  await page.goto('/seva') // Seva hub → Border Tax tile
  await expect(page.getByRole('navigation').getByRole('button', { name: 'Seva' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('button', { name: /border tax/i }).first().click()
  await expect(page.getByRole('heading', { name: 'Pay Border Tax' })).toBeVisible()
  await expect(page.getByLabel(/date for apply/i)).toHaveCount(0) // step 1: RC, seats, state, border only
  await shot(page, '1-form-step1')
  await fillForm(page)
  await expect(page.getByText(/last fee in this state/i)).toHaveCount(0) // first filing for this cab: no fee to show
  await shot(page, '2-form')
  await page.getByRole('button', { name: /^pay now$/i }).click()
  await page.getByRole('dialog', { name: /confirm your tax validity/i }).getByRole('button', { name: 'Continue' }).click()

  await expect(page.getByRole('heading', { name: 'Preparing your border tax payment' })).toBeVisible()
  await expect(page.getByText('Keep this page open')).toBeVisible()
  await expect(page.getByText('Type the code', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /new code/i }).click()
  await expect.poll(() => refreshes.length).toBe(1)
  await page.getByLabel('Code', { exact: true }).fill('x7 k#2@')
  await expect(page.getByLabel('Code', { exact: true })).toHaveValue('x7k#2@') // symbols kept, spaces dropped
  await shot(page, '3-captcha')
  await page.getByRole('button', { name: /submit code/i }).click()

  await expect(page.getByRole('heading', { name: 'Payment Details' })).toBeVisible()
  await expect(page.getByRole('dialog').getByText('Amount Payable')).toBeVisible()
  await expect(page.getByRole('link', { name: /print payment receipt/i })).toHaveCount(0) // receipt link dropped
  await shot(page, '5-handoff')
  const tab = page.waitForEvent('popup')
  await page.getByRole('button', { name: /pay border tax ₹230/i }).click()
  await expect((await tab).getByRole('heading', { name: 'Bank page' })).toBeVisible()
  expect(bankPosts).toEqual(['encdata=e1'])
  await expect(page.getByRole('heading', { name: 'Payment Details' })).toHaveCount(0) // paid from → sheet closes, done
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Pay Border Tax' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Payment Details' })).toHaveCount(0) // doesn't pop up again on return
})

test('non-member sees the form but gets the members gate on submit', async ({ page }) => {
  await mockSeva(page, { member: false })
  await page.goto('/seva/border-tax')
  await fillForm(page)
  await page.getByRole('button', { name: /^pay now$/i }).click()
  await expect(page.getByText('Seva is for members')).toBeVisible()
  await shot(page, '6-gate')
})

test('just-failed filing reopens on arrival with the reason → Try again refills the form', async ({ page }) => {
  await mockSeva(page, { failed: true })
  await page.goto('/seva/border-tax')
  await expect(page.getByRole('dialog').getByText(/govt portal had a problem/i)).toBeVisible()
  await expect(page.getByRole('link', { name: /contact support/i })).toBeVisible()
  await shot(page, '7-failed')
  await page.getByRole('button', { name: /try again/i }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByLabel(/vehicle number/i)).toHaveValue('PB01C9079')
  await expect(page.getByRole('combobox', { name: /^state/i })).toHaveValue('HR')
  await expect(page.getByRole('combobox', { name: /^border/i })).toHaveValue('PANCHKULA')
})

test('expired PUC: says renew it first, no Try again (retrying cannot help)', async ({ page }) => {
  await mockSeva(page, { failed: true, failureCode: 'pucc_expired' })
  await page.goto('/seva/border-tax')
  await expect(page.getByRole('dialog').getByText(/pollution certificate \(PUC\) has expired/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /try again/i })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /contact support/i })).toBeVisible()
  await shot(page, '7b-pucc')
})

test('saved RC numbers are offered as the RC box suggestions (no chips)', async ({ page }) => {
  await mockSeva(page, { failed: true })
  await page.goto('/seva/border-tax')
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).last().click()
  const box = page.getByLabel(/vehicle number/i)
  const list = await box.getAttribute('list')
  expect(list).toBeTruthy()
  await expect(page.locator(`datalist#${list} option`)).toHaveAttribute('value', 'PB01C9079')
  await expect(page.getByRole('button', { name: 'PB01C9079', exact: true })).toHaveCount(0)
})

test('driver comes back while the filing runs → preparing screen again, not a blank form', async ({ page }) => {
  await mockSeva(page, { running: true })
  await page.goto('/seva/border-tax')
  await expect(page.getByRole('heading', { name: 'Preparing your border tax payment' })).toBeVisible()
  await expect(page.getByText('PB01C9079', { exact: true })).toBeVisible()
  await shot(page, '8-resume')
})

test('vehicle locked by an unpaid attempt → Clear the vehicle lock → shows when it clears', async ({ page }) => {
  await mockSeva(page, { failed: true, failureCode: 'vehicle_pending' })
  let unlock = null
  const unlocks = []
  await page.route('**/api/v1/border-tax/f1', (r) => r.fulfill(ok({ filing: { ...filingState(3), unlock } })))
  await page.route('**/api/v1/border-tax/f1/unlock', (r) => {
    unlocks.push(1)
    unlock = { status: 'waiting', at: new Date(Date.now() + 20 * 60_000).toISOString(), receiptNo: null }
    return r.fulfill(ok({ unlock }))
  })
  await page.goto('/seva/border-tax')
  await expect(page.getByRole('button', { name: /try again/i })).toHaveCount(0) // refiling now would just hit the lock
  await page.getByRole('button', { name: /clear the vehicle lock/i }).click()
  await expect(page.getByRole('dialog').getByText(/portal frees this vehicle at/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /clear the vehicle lock/i })).toHaveCount(0)
  expect(unlocks).toHaveLength(1)
  await shot(page, '9-unlock')
})

test('history shows 20 at a time; Show older filings loads the next page', async ({ page }) => {
  await mockSeva(page)
  const row = (i) => ({ ...filingState(3), id: `h${i}`, status: 'cancelled', createdAt: new Date(Date.now() - i * HOUR) })
  await page.route('**/api/v1/border-tax?**', (r) => {
    const older = r.request().url().includes('cursor=')
    return r.fulfill(ok({ filings: older ? [row(21)] : Array.from({ length: 20 }, (_, i) => row(i + 1)) }, { nextCursor: older ? null : 'c1' }))
  })
  await page.goto('/seva/border-tax')
  await expect(page.getByRole('button', { name: /view status/i })).toHaveCount(20)
  await page.getByRole('button', { name: /show older filings/i }).click()
  await expect(page.getByRole('button', { name: /view status/i })).toHaveCount(21)
  await expect(page.getByRole('button', { name: /show older filings/i })).toHaveCount(0)
})

test('in-app QR: amount → QR → pay button; once the QR time is over it is hidden while the bot checks', async ({ page }) => {
  await mockSeva(page, { running: true })
  const QR = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs='
  let deadline = new Date(Date.now() + 240_000)
  const paying = () => ({ ...filingState(1), stateCd: 'HP', status: 'awaiting_payment', taxPaise: 23000, live: { step: 'pay', qr: QR, upi: 'upi://pay?pa=x@payu&am=230.00', deadline } })
  await page.route('**/api/v1/border-tax?**', (r) => r.fulfill(ok({ filings: [paying()] }, { nextCursor: null })))
  await page.route('**/api/v1/border-tax/f1', (r) => r.fulfill(ok({ filing: paying() })))
  await page.goto('/seva/border-tax')
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByText('₹230', { exact: true })).toBeVisible()
  const qr = sheet.getByRole('img', { name: /upi payment qr/i })
  const pay = sheet.getByRole('link', { name: /^pay ₹230/i })
  await expect(qr).toBeVisible()
  expect((await qr.boundingBox()).y).toBeLessThan((await pay.boundingBox()).y) // QR above the button
  await shot(page, '10-qr')
  deadline = new Date(Date.now() - 1000)
  await expect(sheet.getByText(/QR time is over/i)).toBeVisible({ timeout: 8000 })
  await expect(qr).toHaveCount(0)
  await expect(pay).toHaveCount(0)
  await shot(page, '11-qr-expired')
})

test('non-member: busy site → countdown and no ₹25 checkout; a saved ₹25 shows on the page and the confirm sheet', async ({ page }) => {
  await mockSeva(page, { member: false })
  let credit = false
  let orders = 0
  await page.route('**/api/v1/border-tax/fee', (r) => {
    if (r.request().method() === 'POST') orders += 1
    return r.fulfill(ok(credit ? { feePaise: 0, credit: true } : { feePaise: 2500, credit: false }))
  })
  await page.route('**/api/v1/border-tax', (r) => r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'RATE_LIMITED', message: 'busy' }, meta: { retryAfter: 95 } }) }))
  await page.goto('/seva/border-tax')
  await fillForm(page)
  await expect(page.getByText('Your money is safe')).toHaveCount(0)
  await page.locator('[data-tour=bt-pay]').click()
  await page.getByRole('button', { name: 'Pay ₹25' }).click()
  await expect(page.getByText(/Govt site is busy\. Try again in 1:/)).toBeVisible()
  expect(orders).toBe(0)
  await shot(page, 'fee-1-busy')

  credit = true
  await page.reload()
  await expect(page.getByText('Your money is safe').first()).toBeVisible()
  await shot(page, 'fee-2-credit')
  await fillForm(page)
  await page.locator('[data-tour=bt-pay]').click()
  await expect(page.getByText('Already paid', { exact: true })).toBeVisible()
  await page.waitForTimeout(400) // sheet slide-in, for the screenshot
  await shot(page, 'fee-3-confirm')
})

test('insurance not confirmed: countdown with the renew advice, no ₹25; another vehicle can file at once', async ({ page }) => {
  await mockSeva(page, { member: false })
  let orders = 0
  await page.route('**/api/v1/border-tax/fee', (r) => {
    if (r.request().method() === 'POST') orders += 1
    return r.fulfill(ok({ feePaise: 2500, credit: false }))
  })
  await page.route('**/api/v1/border-tax', (r) => r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'RATE_LIMITED', message: 'hold' }, meta: { retryAfter: 570, insuranceHold: true } }) }))
  await page.goto('/seva/border-tax')
  await fillForm(page)
  const pay = page.locator('[data-tour=bt-pay]')
  await pay.click()
  await page.getByRole('button', { name: 'Pay ₹25' }).click()
  const note = page.getByText(/isn't showing this vehicle's insurance right now\. Try again in 9:\d\d\. If it has expired, renew it first/)
  await expect(note).toBeVisible()
  await expect(pay).toBeDisabled()
  expect(orders).toBe(0)
  await note.scrollIntoViewIfNeeded()
  await shot(page, '14-insurance-hold')
  await page.getByLabel(/vehicle number/i).fill('PB01E7801')
  await expect(note).toHaveCount(0)
  await expect(pay).toBeEnabled()
})
