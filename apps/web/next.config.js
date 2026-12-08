const createNextIntlPlugin = require('next-intl/plugin')

const withNextIntl = createNextIntlPlugin('./i18n/request.js')

/** @type {import('next').NextConfig} */
const nextConfig = {
  // PostHog via our own origin (Phase 40.1): ad blockers drop requests to *.posthog.com.
  // Keep in sync with ANALYTICS in packages/shared/constants/analytics.js.
  async rewrites() {
    return [
      { source: '/ingest/static/:path*', destination: 'https://eu-assets.i.posthog.com/static/:path*' },
      { source: '/ingest/:path*', destination: 'https://eu.i.posthog.com/:path*' },
    ]
  },
  skipTrailingSlashRedirect: true, // PostHog API paths end in '/'
}

module.exports = withNextIntl(nextConfig)
