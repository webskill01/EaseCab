'use client'

import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Phone, Plus, Road, Check, Crown, ChevR } from '@/components/ui/icons'
import { passTimeLabel } from '../lib/membership'
import { PASS_HOURS, hoursMinutes, secondsPart, hoursLeft } from '../lib/passChip'
import { PassRing } from './PassRing'

const HOUR_MS = 3600000

// [icon, tile classes, title key]
const PERKS = [
  [Phone, 'bg-ec-sky text-ec-blue', 'perkCall'],
  [Plus, 'bg-ec-successBg text-ec-successTx', 'perkPost'],
  [Road, 'bg-ec-warnBg text-ec-amberTx', 'perkTax'],
]

function Perks({ t }) {
  return (
    <ul className="mt-4 overflow-hidden rounded-ec-card border-[1.5px] border-ec-line">
      {PERKS.map(([Icon, tile, title]) => (
        <li key={title} className="flex items-center gap-3 border-b border-ec-line px-3 py-2.5 last:border-0">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${tile}`}><Icon size={16} /></span>
          <p className="min-w-0 flex-1 text-[13.5px] font-bold leading-tight text-ec-ink">{t(title)}</p>
          <span className="shrink-0 text-ec-success"><Check size={18} /></span>
        </li>
      ))}
    </ul>
  )
}

/** Green "go monthly" card → Membership screen. */
function Monthly({ title, sub, cta, onClick }) {
  return (
    <button type="button" onClick={onClick} className="mt-3 flex w-full items-center gap-3 rounded-ec-card border-[1.5px] border-ec-success/30 bg-ec-successBg/60 px-3 py-2.5 text-left">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-ec-success text-white"><Crown size={16} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-extrabold leading-tight text-ec-successTx">{title}</span>
        <span className="mt-0.5 block text-[11.5px] font-semibold leading-snug text-ec-successTx/80">{sub}</span>
      </span>
      <span className="flex shrink-0 items-center gap-0.5 rounded-[10px] bg-ec-success px-2.5 py-1.5 text-[12px] font-extrabold text-white">{cta}<ChevR size={12} /></span>
    </button>
  )
}

/** Pass running: big ring with seconds, end time, hours bar, go monthly. */
function LiveView({ chip, until, t, goMonthly }) {
  const left = hoursLeft(chip.left)
  const stacked = chip.left > PASS_HOURS * HOUR_MS
  return (
    <>
      <div className="flex items-center gap-3">
        <PassRing frac={chip.frac} size={76} width={6} tone={chip.tone}>
          <span className="text-[17px] font-black leading-none tabular-nums text-ec-ink">{hoursMinutes(chip.left)}</span>
          <span className="mt-0.5 text-[9.5px] font-extrabold uppercase tabular-nums text-ec-ink60">:{secondsPart(chip.left)} {t('left')}</span>
        </PassRing>
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-[19px] font-black leading-tight tracking-tight text-ec-ink">{t('liveTitle')}<span className="text-ec-success"><Check size={18} /></span></h2>
          <p className="mt-1 text-[12.5px] font-semibold leading-snug text-ec-ink60">{t('liveSub', { time: passTimeLabel(until) })}</p>
        </div>
      </div>
      <div className="mt-4 flex gap-[3px]" aria-hidden="true">
        {Array.from({ length: PASS_HOURS }, (_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i >= PASS_HOURS - left ? 'bg-ec-blue' : 'bg-ec-line'}`} />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10.5px] font-bold text-ec-ink60">
        <span>{stacked ? '' : t('started', { time: passTimeLabel(new Date(Date.parse(until) - PASS_HOURS * HOUR_MS)) })}</span>
        <span>{t('ends', { time: passTimeLabel(until) })}</span>
      </div>
      <Perks t={t} />
      <Monthly title={t('keepTitle')} sub={t('keepSub')} cta={t('keepCta')} onClick={goMonthly} />
    </>
  )
}

/**
 * The chip's sheet: the running pass's countdown and the monthly plan.
 * @param {{ chip: { left: number, tone: string, frac: number }, until: ?string, onClose: () => void }} props
 */
export function DayPassSheet({ chip, until, onClose }) {
  const t = useTranslations('membership.passChip')
  const router = useRouter()
  const goMonthly = () => { onClose(); router.push('/membership') }
  return (
    <BottomSheet onClose={onClose} label={t('title')} closeLabel={t('close')}>
      <LiveView chip={chip} until={until} t={t} goMonthly={goMonthly} />
    </BottomSheet>
  )
}
