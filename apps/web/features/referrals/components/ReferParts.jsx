'use client'

import { useEffect, useState } from 'react'
import { Whatsapp, Check, Crown, User, Gift } from '@/components/ui/icons'
import { formatPaymentDate } from '@/features/subscription/lib/paymentView'

const SEEN_KEY = 'ec.refer.seenMonths'
const CELEBRATE_MS = 2600
const CONFETTI = ['#4D8DF6', '#F59E0B', '#10B981', '#F43F5E', '#FFFFFF', '#2C5BD8']

/** "How it works" as 3 cards: share → friend joins → you get 30 days. */
export function StepCards({ perReward, t }) {
  const steps = [
    { k: 'step1', Icon: Whatsapp, tint: 'bg-ec-successBg text-ec-successTx' },
    { k: 'step2', Icon: User, tint: 'bg-ec-sky text-ec-blueInk' },
    { k: 'step3', Icon: Gift, tint: 'bg-ec-warnBg text-ec-amberTx' },
  ]
  return (
    <section>
      <h2 className="mb-2 px-1 text-[14px] font-extrabold text-ec-ink">{t('how.title')}</h2>
      <div className="grid grid-cols-3 gap-2">
        {steps.map(({ k, Icon, tint }, i) => (
          <div key={k} className="rounded-ec-card border border-ec-line bg-white p-3">
            <span className={`flex h-9 w-9 items-center justify-center rounded-full ${tint}`}><Icon size={18} /></span>
            <p className="mt-2 text-[12.5px] font-extrabold leading-tight text-ec-ink">{i + 1}. {t(`how.${k}Title`)}</p>
            <p className="mt-1 text-[11.5px] font-semibold leading-snug text-ec-ink60">{t(`how.${k}`, { count: perReward })}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

/** Paid / counted / waiting pill for one referee. */
function StatusPill({ r, t }) {
  if (r.rewarded) return <span className="shrink-0 rounded-ec-chip bg-ec-successBg px-2.5 py-1 text-[11px] font-extrabold text-ec-successTx">{t('status.counted')}</span>
  if (r.paid) return <span className="shrink-0 rounded-ec-chip bg-ec-sky px-2.5 py-1 text-[11px] font-extrabold text-ec-blueInk">{t('status.paid')}</span>
  return <span className="shrink-0 rounded-ec-chip bg-ec-bg px-2.5 py-1 text-[11px] font-extrabold text-ec-ink60">{t('status.waiting')}</span>
}

/** 3-part bar: joined → paid → counted. */
function StageBar({ r }) {
  const filled = r.rewarded ? 3 : r.paid ? 2 : 1
  const color = r.rewarded ? 'bg-ec-success' : 'bg-ec-blue'
  return (
    <div className="mt-2 flex gap-1" aria-hidden="true">
      {[1, 2, 3].map((n) => <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= filled ? color : 'bg-ec-line'}`} />)}
    </div>
  )
}

/** Friends I invited, each with its stage bar and a one-line "what's next". */
export function FriendList({ data, t }) {
  const missing = data.perReward - data.towardNext
  const subLine = (r) => {
    if (r.rewarded) return t('list.countedSub')
    if (r.paid) return t('list.needMore', { count: missing })
    return t('list.joined', { date: formatPaymentDate(r.joinedAt) })
  }
  return (
    <section className="rounded-ec-card border border-ec-line bg-white">
      <h2 className="border-b border-ec-line px-4 py-3 text-[14px] font-extrabold text-ec-ink">{t('list.title', { count: data.referrals.length })}</h2>
      {data.referrals.length === 0 ? (
        <p className="px-4 py-5 text-center text-[13px] font-semibold text-ec-ink60">{t('list.empty')}</p>
      ) : (
        <ul>
          {data.referrals.map((r) => (
            <li key={r.id} className="border-b border-ec-line px-4 py-3 last:border-0">
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 truncate text-[14px] font-bold text-ec-ink">{r.name || t('driver')}</p>
                <StatusPill r={r} t={t} />
              </div>
              <StageBar r={r} />
              <p className="mt-1.5 text-[11.5px] font-semibold text-ec-ink60">{subLine(r)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Free months already added, newest first: "+30 days · 12 Nov · from A, B". */
export function RewardHistory({ history, t }) {
  if (!history?.length) return null
  return (
    <section className="rounded-ec-card border border-ec-line bg-white">
      <h2 className="border-b border-ec-line px-4 py-3 text-[14px] font-extrabold text-ec-ink">{t('history.title')}</h2>
      <ul>
        {history.map((h) => (
          <li key={h.at} className="flex items-center gap-3 border-b border-ec-line px-4 py-3 last:border-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ec-warnBg text-ec-amberTx"><Crown size={16} /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-extrabold text-ec-ink">{t('history.days', { days: h.days })}</p>
              <p className="truncate text-[11.5px] font-semibold text-ec-ink60">{t('history.from', { names: h.names.map((n) => n || t('driver')).join(', ') })}</p>
            </div>
            <span className="shrink-0 text-[11.5px] font-bold text-ec-ink60">{formatPaymentDate(h.at)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** True once each time monthsEarned goes up since this device last looked (client-only: renders after data loads). */
function useNewReward(monthsEarned) {
  const [show, setShow] = useState(() => monthsEarned > (Number(localStorage.getItem(SEEN_KEY)) || 0))
  useEffect(() => { localStorage.setItem(SEEN_KEY, String(monthsEarned)) }, [monthsEarned])
  useEffect(() => {
    if (!show) return undefined
    const id = setTimeout(() => setShow(false), CELEBRATE_MS)
    return () => clearTimeout(id)
  }, [show])
  return [show, () => setShow(false)]
}

/** Confetti + "+30 days" coin pop when a new free month lands. Confetti off under reduced motion. */
export function Celebration({ monthsEarned, days, t }) {
  const [show, close] = useNewReward(monthsEarned)
  if (!show) return null
  return (
    <div role="status" onClick={close} className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-ec-ink/40 animate-ec-fade">
      {Array.from({ length: 24 }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className="absolute top-0 h-2.5 w-1.5 rounded-sm animate-ec-confetti motion-reduce:hidden"
          style={{ left: `${(i * 37) % 100}%`, background: CONFETTI[i % CONFETTI.length], animationDelay: `${(i % 6) * 90}ms` }}
        />
      ))}
      <div className="flex flex-col items-center rounded-ec-card bg-white px-8 py-6 shadow-ec-float animate-ec-pop">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-b from-amber-300 to-amber-500 text-[17px] font-black text-white shadow-ec-float">+{days}</span>
        <p className="mt-3 text-[16px] font-extrabold text-ec-ink">{t('celebrate', { days })}</p>
        <p className="mt-0.5 flex items-center gap-1 text-[12.5px] font-semibold text-ec-ink60"><Check size={14} />{t('celebrateSub')}</p>
      </div>
    </div>
  )
}
