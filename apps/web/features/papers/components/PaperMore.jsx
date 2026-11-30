'use client'

import { useLocale, useTranslations } from 'next-intl'
import { VEHICLE_REMINDER } from '@easecab/shared'
import { Check, External } from '@/components/ui/icons'
import { RENEW_URL, agoLabel } from '../lib/papersView'

const DAY_BASE = 'inline-flex h-[38px] min-w-[46px] items-center gap-1 rounded-full border-[1.5px] px-3 text-[12px] font-extrabold'
const DAY_ON = 'border-ec-blue bg-ec-sky text-ec-blueInk'
const DAY_OFF = 'border-ec-line bg-white text-ec-ink60'

function DayChips({ days, on, onToggle }) {
  const t = useTranslations('seva.papers')
  return (
    <div className="grid gap-3">
      <span className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-ec-ink60">{t('remindAt')}</span>
      <div className="flex flex-wrap gap-1.5">
        {VEHICLE_REMINDER.DAYS.map((d) => {
          const pressed = on && days.includes(d)
          return (
            <button key={d} type="button" aria-pressed={pressed} onClick={() => onToggle(d)} className={`${DAY_BASE} ${pressed ? DAY_ON : DAY_OFF}`}>
              {pressed && <Check size={13} />}
              {t('days', { count: d })}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Expanded part of a paper card: reminder-day chips (members only), Renew link, source line. */
export function PaperMore({ doc, alert, member, urgent, lastLookupAt, onToggleDay }) {
  const t = useTranslations('seva.papers')
  const locale = useLocale()
  const renew = urgent ? 'bg-ec-blueInk text-white shadow-ec-blue' : 'border-[1.5px] border-ec-skyDeep bg-white text-ec-blueInk'
  return (
    <div className="grid animate-ec-fade gap-3 border-t border-dashed border-ec-line py-3 pl-4 pr-3.5">
      {member && <DayChips days={alert.days} on={alert.on} onToggle={onToggleDay} />}
      <a href={RENEW_URL[doc.type]} target="_blank" rel="noopener noreferrer" className={`flex h-[46px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-[13.5px] font-extrabold ${renew}`}>
        {t(`renew.${doc.type}`)} <External size={16} />
      </a>
      {lastLookupAt && <span className="text-[11px] font-semibold text-ec-ink40">{t('source', { when: agoLabel(lastLookupAt, locale) })}</span>}
    </div>
  )
}
