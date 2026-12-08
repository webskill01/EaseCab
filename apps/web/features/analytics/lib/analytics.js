import posthog from 'posthog-js'
import { ANALYTICS, ANALYTICS_PLAN, ADMIN_STATISTICS } from '@easecab/shared'
import { env } from '@/config/env'

/**
 * PostHog in the web app (Phase 40.1). Off unless NEXT_PUBLIC_POSTHOG_KEY is set, so
 * dev and tests send nothing. No PII: the person is the internal user id; phone and
 * name are never sent. Replays mask every input and any phone-length number on screen.
 */

let started = false

/** Phone-length digit runs (10+ digits) in rendered text → bullets. Dates/prices stay readable. */
export function maskPhones(text) {
  return String(text).replace(/\+?\d[\d\s-]{8,}\d/g, (run) => (run.replace(/\D/g, '').length >= 10 ? run.replace(/\d/g, '•') : run))
}

/** Start PostHog once, in the browser, only with a key. */
export function initAnalytics() {
  if (started || typeof window === 'undefined' || !env.NEXT_PUBLIC_POSTHOG_KEY) return
  started = true
  posthog.init(env.NEXT_PUBLIC_POSTHOG_KEY, {
    api_host: ANALYTICS.PROXY_PATH, // same-origin rewrite in next.config.js (ad blockers)
    ui_host: ANALYTICS.UI_HOST,
    person_profiles: 'identified_only',
    autocapture: false, // hand-picked events only (free-tier event budget)
    capture_pageview: 'history_change', // App Router client navigations
    capture_pageleave: true,
    persistence: 'localStorage', // no cookie: privacy policy §8 promises session cookie only
    session_recording: { maskAllInputs: true, maskTextSelector: '*', maskTextFn: maskPhones },
  })
}

/** Send an event; a no-op before init or without a key. */
export function track(event, properties) {
  if (started) posthog.capture(event, properties)
}

/** Plan person property from /subscriptions/me. */
export function planOf(membership) {
  if (membership?.isActive) return ANALYTICS_PLAN.MEMBER
  if (membership?.hasAccess) return ANALYTICS_PLAN.PASS
  return ANALYTICS_PLAN.NONE
}

/**
 * Tie this device to the signed-in user. Test accounts are tagged, not dropped, so
 * PostHog's "filter out internal and test users" (is_test = true) hides them in every
 * report, server events included.
 *
 * @param {{ id: string, phone?: string }} profile - phone is only compared, never sent
 * @param {{ locale: string, plan: string }} props
 */
export function identifyUser(profile, { locale, plan }) {
  if (!started || !profile?.id) return
  posthog.identify(profile.id, {
    locale,
    plan,
    is_test: ADMIN_STATISTICS.EXCLUDED_PHONES.includes(profile.phone),
    admin_url: `${ANALYTICS.ADMIN_USER_URL}${profile.id}`,
  })
}

/** Forget the user on logout / account delete so the next login is a fresh person. */
export function resetAnalytics() {
  if (started) posthog.reset()
}
