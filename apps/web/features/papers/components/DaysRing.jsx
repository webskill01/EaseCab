'use client'

import { useTranslations } from 'next-intl'
import { ringLabel, TONE } from '../lib/papersView'

const NO_DATE = '—'
const LEFT_UNITS = new Set(['day', 'days', 'months', 'years']) // '7 din baaki'; today/expired read whole

/** Circle = days left (big number + unit); the date itself lives in the card's expiry chip. */
export function DaysRing({ daysLeft, tone, known }) {
  const t = useTranslations('seva.papers.ring')
  const s = TONE[tone] ?? TONE.unknown
  const { big, unit } = known ? ringLabel(daysLeft) : { big: NO_DATE, unit: null }
  return (
    <span data-tour="paper-card" className={`relative grid h-[54px] w-[54px] shrink-0 place-items-center rounded-full ${s.tx}`}>
      <svg viewBox="0 0 54 54" aria-hidden="true" className="absolute inset-0 -rotate-90">
        <circle cx="27" cy="27" r="23" strokeWidth="3.5" className={`${s.fill} ${s.stroke}`} />
      </svg>
      <b className="relative text-center text-[17px] font-extrabold leading-none tabular-nums">
        {big}
        {unit && <small className="mt-0.5 block text-[7.5px] font-extrabold uppercase leading-[1.15] tracking-[0.05em]">{t(unit)}{LEFT_UNITS.has(unit) && <span className="block">{t('left')}</span>}</small>}
      </b>
    </span>
  )
}
