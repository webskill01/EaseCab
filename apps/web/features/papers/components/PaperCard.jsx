'use client'

import { useTranslations } from 'next-intl'
import { Bell, BellOff, Calendar } from '@/components/ui/icons'
import { TONE, expiryDate } from '../lib/papersView'
import { DaysRing } from './DaysRing'
import { PaperMore } from './PaperMore'

/** Highlighted expiry chip: tone bg + 1.5px outline + calendar, "Expires 28 Dec 2026" / "Expired 25 Nov 2026". */
function ExpiryChip({ doc }) {
  const t = useTranslations('seva.papers')
  const s = TONE[doc.tone] ?? TONE.unknown
  return (
    <span className={`mt-[7px] inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-ec-chip py-1 pl-2 pr-2.5 text-[12.5px] font-extrabold tabular-nums ring-[1.5px] ring-inset ring-current ${s.chip}`}>
      <Calendar size={14} className="shrink-0" />
      {/* one text run so label + date stay on the icon's line */}
      <span className="truncate">
        {doc.validUpto ? (
          <><em className="font-semibold not-italic opacity-85">{t(doc.daysLeft < 0 ? 'expired' : 'expires')}</em> {expiryDate(doc.validUpto)}</>
        ) : (
          <em className="font-semibold not-italic">{t('noDate')}</em>
        )}
      </span>
    </span>
  )
}

function Bell44({ on, label, onClick }) {
  const tone = on ? 'bg-ec-sky text-ec-blue' : 'bg-ec-bg text-ec-ink40'
  return (
    <button type="button" aria-label={label} aria-pressed={on} onClick={onClick} className={`mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}>
      {on ? <Bell size={20} /> : <BellOff size={20} />}
    </button>
  )
}

/**
 * One paper: tone stripe, days ring, name + expiry chip, bell. Tap expands reminder days (members) + Renew.
 * Bell: non-member → gate, member → toggles `on`.
 */
export function PaperCard({ doc, alert, member, open, lastLookupAt, onOpen, onBell, onToggleDay }) {
  const t = useTranslations('seva.papers')
  const name = t(`doc.${doc.type}`)
  const known = Boolean(doc.validUpto)
  return (
    <div className="relative overflow-hidden rounded-2xl border border-ec-line bg-white shadow-ec-card">
      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${(TONE[doc.tone] ?? TONE.unknown).stripe}`} />
      <div className="flex items-center">
        <button type="button" aria-expanded={open} onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 pr-1.5 text-left">
          <DaysRing daysLeft={doc.daysLeft} tone={doc.tone} known={known} />
          <span className="min-w-0 flex-1">
            <strong className="block text-[14.5px] font-extrabold text-ec-ink">{name}</strong>
            <ExpiryChip doc={doc} />
          </span>
        </button>
        <Bell44 on={member && alert.on} label={t('bell.label', { doc: name })} onClick={onBell} />
      </div>
      {open && <PaperMore doc={doc} alert={alert} member={member} urgent={doc.tone === 'red' || doc.tone === 'amber'} lastLookupAt={lastLookupAt} onToggleDay={onToggleDay} />}
    </div>
  )
}
