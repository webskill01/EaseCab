'use client'

import { useEffect } from 'react'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClientProvider } from '@tanstack/react-query'
import { getQueryClient } from '@/lib/queryClient'
import { initAnalytics } from '@/features/analytics/lib/analytics'

/**
 * Client-side provider stack: i18n messages + TanStack Query cache. Starts PostHog
 * here so pre-login pages (landing, login) get page views too.
 * locale + messages are resolved on the server and passed down.
 */
export default function Providers({ locale, messages, children }) {
  const queryClient = getQueryClient()
  useEffect(() => { initAnalytics() }, [])
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </NextIntlClientProvider>
  )
}
