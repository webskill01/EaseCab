'use client'

import { useLocale, useTranslations } from 'next-intl'
import { Repeat, Spinner } from '@/components/ui/icons'
import { TONE, agoLabel, worstTone } from '../lib/papersView'
import { Plate } from './Plate'

/** Summary card: plate + Refresh, "N need action" in the worst tone (or green "All papers valid"). */
export function VehicleHero({ vehicle, needs, validCount, total, refreshing, onRefresh }) {
  const t = useTranslations('seva.papers')
  const locale = useLocale()
  const tone = needs.length ? worstTone(needs) : 'green'
  const updated = vehicle.lastLookupAt ? t('updated', { when: agoLabel(vehicle.lastLookupAt, locale) }) : t('checking')
  return (
    <div className="grid gap-3 rounded-[18px] border border-ec-line bg-white p-3.5 shadow-ec-card">
      <div className="flex items-center justify-between gap-2.5">
        <Plate regn={vehicle.regnNo} big />
        <button type="button" data-tour="paper-refresh" onClick={onRefresh} disabled={refreshing} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-ec-chip border border-ec-line bg-white px-3 text-[12px] font-extrabold text-ec-blueInk disabled:opacity-60">
          {refreshing ? <Spinner size={15} className="animate-spin" /> : <Repeat size={15} />}
          {t('refresh')}
        </button>
      </div>
      <div className="flex items-center justify-between gap-2.5">
        <span className={`text-[26px] font-extrabold leading-none tracking-tight tabular-nums ${TONE[tone].tx}`}>
          {needs.length ? t('needCount', { count: needs.length }) : t('allValid')}
        </span>
        <span className="text-[12px] font-semibold text-ec-ink60">{t('validOf', { ok: validCount, total })}</span>
      </div>
      <span className="text-[12px] font-semibold text-ec-ink60">{updated}</span>
    </div>
  )
}
