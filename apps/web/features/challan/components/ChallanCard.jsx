'use client'

import { useLocale, useTranslations } from 'next-intl'
import { Calendar, Pin } from '@/components/ui/icons'
import { dateLabel, rupees } from '../lib/challanView'

const PILL = 'rounded-full px-2 py-0.5 text-[11px] font-extrabold'

/** State code badge ("HP"), shared with the list cards. */
export function StateChip({ state }) {
  const t = useTranslations('seva.challan')
  return <span className="rounded-lg border border-ec-line bg-ec-bg px-[7px] py-[3px] text-[11.5px] font-extrabold tracking-[0.03em] text-ec-ink">{state || t('stateUnknown')}</span>
}

function Photos({ photos, onPhoto }) {
  const t = useTranslations('seva.challan')
  if (!photos.length) return null
  return (
    <div className="grid grid-cols-2 gap-2 px-3.5">
      {photos.map((src, i) => (
        <button key={src} type="button" onClick={() => onPhoto(photos, i)} aria-label={t('photoAlt', { n: i + 1 })} className="aspect-video overflow-hidden rounded-xl bg-ec-ink">
          {/* eslint-disable-next-line @next/next/no-img-element -- presigned R2 URL, expires hourly; next/image would cache it */}
          <img src={src} alt="" loading="lazy" className="ph-no-capture h-full w-full object-cover" />
        </button>
      ))}
    </div>
  )
}

/** One challan (mockup `.ch`): state + Pending pill, amount (red only while due), offence, date · place · section, photos, challan no. */
export function ChallanCard({ c, onPhoto }) {
  const t = useTranslations('seva.challan')
  const locale = useLocale()
  return (
    <article data-tour="challan-item" className="overflow-hidden rounded-[18px] border border-ec-line bg-white shadow-ec-card">
      <div className="flex items-center justify-between gap-2 px-3.5 pt-3">
        <span className="flex min-w-0 items-center gap-2">
          <StateChip state={c.state} />
          <span className={`${PILL} truncate ${c.pending ? 'bg-ec-dangerBg text-ec-dangerTx' : 'bg-ec-successBg text-ec-successTx'}`}>{c.pending ? t('pending') : c.status}</span>
        </span>
        <b className={`text-[21px] font-extrabold tracking-tight tabular-nums ${c.pending ? 'text-ec-dangerTx' : 'text-ec-ink40 line-through'}`}>{rupees(c.amount)}</b>
      </div>
      <div className="grid gap-2 px-3.5 pb-3 pt-2">
        <p className="text-[14.5px] font-extrabold leading-snug text-ec-ink">{c.offence || t('offenceUnknown')}</p>
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-[12px] font-semibold text-ec-ink60">
          {c.issuedOn && <span className="inline-flex items-center gap-1"><Calendar size={14} />{dateLabel(c.issuedOn, locale)}</span>}
          {c.location && <span className="inline-flex items-center gap-1"><Pin size={14} />{c.location}</span>}
          {c.section && <span>{t('section', { section: c.section })}</span>}
        </p>
      </div>
      <Photos photos={c.photos ?? []} onPhoto={onPhoto} />
      <p className="mt-3 border-t border-ec-line bg-ec-bg px-3.5 py-2.5 text-[11px] font-semibold text-ec-ink40">{t('no', { no: c.challanNo })}</p>
    </article>
  )
}
