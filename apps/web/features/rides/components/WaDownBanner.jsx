'use client'

import { useTranslations } from 'next-intl'
import { Warning } from '@/components/ui/icons'

// ponytail: temporary outage notice (2026-12-14). Hides itself after this time; delete the file + its mount in FeedScreen once WhatsApp is back.
const EXPIRED = Date.now() > Date.parse('2026-12-16T00:00:00+05:30') // checked once per app load

/** Feed notice: WhatsApp sessions are down, so far fewer rides are being forwarded. */
export function WaDownBanner() {
  const t = useTranslations('rides')
  if (EXPIRED) return null
  return (
    <div className="bg-ec-bg px-4 pb-1 pt-1">
      <div role="status" className="rounded-ec-card border border-ec-warning/40 bg-ec-warnBg px-3 py-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-ec-warning text-white"><Warning size={16} /></div>
          <div className="min-w-0 flex-1 text-[13.5px] font-extrabold leading-tight text-amber-900">{t('waDown.title')}</div>
        </div>
        <p className="mt-1 text-[12px] font-semibold leading-snug text-ec-amberTx">{t('waDown.sub')}</p>
      </div>
    </div>
  )
}
