import { test, expect } from '@playwright/test'

/**
 * E2E runs with NEXT_PUBLIC_E2E=true (otpClient bypasses Firebase). We network-mock
 * our own /api/v1/auth endpoints. The 201 on verify-otp drives the new-user "Done"
 * screen; refresh 401 drives the AuthGuard redirect.
 */
test('phone → OTP → welcome screen → feed (new user)', async ({ page }) => {
  await page.route('**/api/v1/auth/send-otp', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { sent: true } }) }),
  )
  await page.route('**/api/v1/auth/verify-otp', (route) =>
    route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ success: true, data: { user: { id: 'u1', phone: '+919876543210' } } }) }),
  )
  await page.route('**/api/v1/auth/refresh', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { refreshed: true } }) }),
  )

  await page.goto('/login')
  await page.getByLabel(/phone number/i).fill('9876543210')
  await page.getByRole('button', { name: /continue/i }).click()
  await page.getByLabel(/verification code/i).fill('123456')
  await page.getByRole('button', { name: /verify/i }).click()

  // new-user onboarding now includes the permissions step
  await expect(page.getByRole('heading', { name: /allow a few permissions/i })).toBeVisible()
  await page.getByRole('button', { name: /not now/i }).click()

  await expect(page.getByText(/you're all set/i)).toBeVisible()
  await expect(page.getByText(/Browse live duties free/)).toBeVisible()
  await page.getByRole('button', { name: /enter easecab/i }).click()
  await expect(page).toHaveURL(/\/feed$/)
  // the feed surface renders (sub-tabs are chrome, independent of the data fetch)
  await expect(page.getByRole('tab', { name: 'Live Rides', exact: true })).toBeVisible()
})

test('unauthed visit to /feed redirects to /login', async ({ page }) => {
  await page.route('**/api/v1/auth/refresh', (route) =>
    route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'AUTH_REQUIRED', message: 'nope' } }) }),
  )
  await page.goto('/feed')
  await expect(page).toHaveURL(/\/login$/)
})

test('Resend OTP sends a second code to the same number', async ({ page }) => {
  const phones = []
  await page.clock.install()
  await page.route('**/api/v1/auth/send-otp', (route) => {
    phones.push(JSON.parse(route.request().postData()).phone)
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { channel: 'server' } }) })
  })
  await page.goto('/login')
  await page.getByLabel(/phone number/i).fill('9876543210')
  await page.getByRole('button', { name: /continue/i }).click()
  await expect(page.getByText(/resend in/i)).toBeVisible()
  await page.clock.runFor(31_000)
  await page.getByRole('button', { name: /resend otp/i }).click()
  await expect(page.getByText(/resend in/i)).toBeVisible()
  expect(phones).toEqual(['+919876543210', '+919876543210'])
})
