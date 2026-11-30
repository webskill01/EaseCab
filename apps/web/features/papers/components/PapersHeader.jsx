'use client'

import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { OverlayHeader } from '@/components/ui/Overlay'

/** White top bar with back chevron (mockup `.topbar`); `back` is the route it returns to. */
export function PapersHeader({ title, back, right }) {
  const t = useTranslations('seva')
  const router = useRouter()
  return <OverlayHeader title={title} onBack={() => router.push(back)} backLabel={t('back')} right={right} />
}

/** Section title with count pill ("NEEDS ACTION 2"). */
export function SectionTitle({ title, count }) {
  return (
    <div className="mx-0.5 mb-2 mt-[18px] flex items-center justify-between text-[11.5px] font-extrabold uppercase tracking-[0.07em] text-ec-ink60">
      {title}
      <span className="rounded-ec-chip border border-ec-line bg-white px-2 py-px text-[11px] text-ec-ink">{count}</span>
    </div>
  )
}
