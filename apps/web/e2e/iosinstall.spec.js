import { test, expect } from '@playwright/test'

/** iPhone install guide: Chromium with an iPhone user agent. Safari's own menus can't be driven here. */
const ok = (data, meta) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data, meta }) })

test.use({
  viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, // iPhone size minus Safari's bars
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
})

test('feed card opens the steps; the shortcut calls Share; Back closes the guide, not the feed', async ({ page }) => {
  await page.addInitScript(() => { navigator.share = async (data) => { window.__shared = data } })
  await page.route('**/api/v1/**', (r) => r.abort())
  await page.route('**/api/v1/group-mode**', (r) => r.fulfill(ok({ enabled: false, groups: [], pinned: [] })))
  await page.route('**/api/v1/auth/refresh', (r) => r.fulfill(ok({ refreshed: true })))
  await page.route('**/api/v1/rides**', (r) => r.fulfill(ok({ rides: [] }, { nextCursor: null })))
  await page.route('**/api/v1/rides/stream', (r) => r.abort())
  await page.route('**/api/v1/subscriptions/me', (r) => r.fulfill(ok({ status: 'active', isActive: true, hasAccess: true, expiresAt: new Date(Date.now() + 30 * 86400000).toISOString() })))
  await page.goto('/feed')

  await page.getByRole('button', { name: 'Show me how' }).click()
  const guide = page.getByRole('dialog', { name: 'Install EaseCab on iPhone' })
  await expect(guide.getByRole('listitem')).toHaveCount(5)
  await guide.getByRole('button', { name: 'Open Share menu' }).click()
  expect(await page.evaluate(() => window.__shared)).toEqual({ title: 'EaseCab', url: 'http://localhost:3100' })

  await page.goBack()
  await expect(guide).toBeHidden()
  await expect(page).toHaveURL(/\/feed$/)
})
