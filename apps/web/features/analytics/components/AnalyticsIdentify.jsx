'use client'

import { useEffect } from 'react'
import { useLocale } from 'next-intl'
import { useProfile } from '@/features/profile/hooks/useProfile'
import { useMembership } from '@/features/subscription/hooks/useMembership'
import { initAnalytics, identifyUser, planOf } from '../lib/analytics'

/** Signed-in shell only: identifies the PostHog person once profile + membership load. */
export function AnalyticsIdentify() {
  const locale = useLocale()
  const { data: profile } = useProfile()
  const { data: membership } = useMembership()
  const plan = membership ? planOf(membership) : null

  useEffect(() => {
    if (!profile?.id || !plan) return
    initAnalytics() // child effects run before the Providers one — init is idempotent
    identifyUser(profile, { locale, plan })
  }, [profile, locale, plan])

  return null
}
