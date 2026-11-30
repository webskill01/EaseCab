'use client'

import { useLocale, useTranslations } from 'next-intl'
import { VEHICLE_REMINDER } from '@easecab/shared'
import { Check } from '@/components/ui/icons'
import { agoLabel } from '../lib/papersView'

const DAY_BASE = 'inline-flex h-8 items-center gap-1 rounded-full border-[1.5px] px-2.5 text-[12px] font-extrabold'
const DAY_ON = 'border-ec-blue bg-ec-sky text-ec-blueInk'
const DAY_OFF = 'border-ec-line bg-white text-ec-ink60'

function DayChips({ days, on, onToggle }) {
  const t = useTranslations('seva.papers')
  return (
    <div className="grid gap-2">
      <span className="text-[12.5px] font-bold text-ec-ink60">{t('remindAt')}</span>
      <div className="flex flex-wrap gap-1.5">
        {VEHICLE_REMINDER.DAYS.map((d) => {
          const pressed = on && days.includes(d)
          return (
            <button key={d} type="button" aria-pressed={pressed} onClick={() => onToggle(d)} className={`${DAY_BASE} ${pressed ? DAY_ON : DAY_OFF}`}>
              {pressed && <Check size={12} />}
              {t('days', { count: d })}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Expanded part of a paper card: reminder-day chips (members only) + source line. */
export function PaperMore({ alert, member, lastLookupAt, onToggleDay }) {
  const t = useTranslations('seva.papers')
  const locale = useLocale()
  if (!member && !lastLookupAt) return null
  return (
    <div className="grid animate-ec-fade gap-2.5 border-t border-dashed border-ec-line py-3 pl-4 pr-3.5">
      {member && <DayChips days={alert.days} on={alert.on} onToggle={onToggleDay} />}
      {lastLookupAt && <span className="text-[11px] font-semibold text-ec-ink40">{t('source', { when: agoLabel(lastLookupAt, locale) })}</span>}
    </div>
  )
}
