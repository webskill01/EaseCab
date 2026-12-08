import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('posthog-js', () => ({ default: { init: vi.fn(), capture: vi.fn(), identify: vi.fn(), reset: vi.fn() } }))
const envMock = vi.hoisted(() => ({ env: {} }))
vi.mock('@/config/env', () => envMock)

import posthog from 'posthog-js'

/** Fresh module per test: `started` is module state. */
async function load(key) {
  vi.resetModules()
  envMock.env = { NEXT_PUBLIC_POSTHOG_KEY: key }
  return import('../analytics')
}

beforeEach(() => vi.clearAllMocks())

describe('analytics', () => {
  it('without a key: never inits, track/identify/reset are no-ops', async () => {
    const a = await load(undefined)
    a.initAnalytics()
    a.track('x')
    a.identifyUser({ id: 'u1', phone: '+919999999999' }, { locale: 'en', plan: 'none' })
    a.resetAnalytics()
    expect(posthog.init).not.toHaveBeenCalled()
    expect(posthog.capture).not.toHaveBeenCalled()
    expect(posthog.identify).not.toHaveBeenCalled()
  })

  it('with a key: inits once via the /ingest proxy, autocapture off, inputs masked', async () => {
    const a = await load('phc_test')
    a.initAnalytics()
    a.initAnalytics()
    expect(posthog.init).toHaveBeenCalledTimes(1)
    const [key, cfg] = posthog.init.mock.calls[0]
    expect(key).toBe('phc_test')
    expect(cfg).toMatchObject({ api_host: '/ingest', autocapture: false, person_profiles: 'identified_only', persistence: 'localStorage' })
    expect(cfg.session_recording).toMatchObject({ maskAllInputs: true, maskTextSelector: '*' })
  })

  it('identifies by user id with admin link + test flag, and never sends the phone', async () => {
    const a = await load('phc_test')
    a.initAnalytics()
    a.identifyUser({ id: 'u1', phone: '+919876543210' }, { locale: 'pa', plan: 'member' })
    a.identifyUser({ id: 'u2', phone: '+919999999999' }, { locale: 'en', plan: 'none' })
    expect(posthog.identify).toHaveBeenNthCalledWith(1, 'u1', { locale: 'pa', plan: 'member', is_test: true, admin_url: 'https://admin.easecab.com/users/u1' })
    expect(posthog.identify.mock.calls[1][1].is_test).toBe(false)
    expect(JSON.stringify(posthog.identify.mock.calls)).not.toContain('99999')
  })

  it('maskPhones hides 10+ digit runs, keeps dates and prices', async () => {
    const { maskPhones } = await load(undefined)
    expect(maskPhones('Call +91 98765 43210 now')).toBe('Call +•• ••••• ••••• now')
    expect(maskPhones('9876543210')).toBe('••••••••••')
    expect(maskPhones('2026-12-08 · ₹1,388 · PB01D6225')).toBe('2026-12-08 · ₹1,388 · PB01D6225')
  })

  it('planOf: member > pass > none', async () => {
    const { planOf } = await load(undefined)
    expect(planOf({ isActive: true, hasAccess: true })).toBe('member')
    expect(planOf({ isActive: false, hasAccess: true })).toBe('pass')
    expect(planOf({ isActive: false, hasAccess: false })).toBe('none')
  })
})
