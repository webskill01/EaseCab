'use client'

import { useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { buttonVariants, Button } from '@/components/ui/button'
import { supportHref, guardSupport } from '@/features/shell/components/SupportButton'
import { Receipt, Warning, Repeat, Bell, Headset } from '@/components/ui/icons'
import { useSecondsLeft } from '../hooks/useBorderTax'
import { BT_STATES, receiptDueAt, markLateSeen, daysOf, isDaysMode, fmtWhen, fmtClock, rupees } from '../lib/borderTax'

/**
 * Paid, govt receipt not in yet (the in-session lookup, then the ~31-min pending check): payment is safe, we're
 * fetching it, a push comes when it's here. Polling (useFiling) swaps this for the result once receiptNo lands.
 * @param {{ f: object, onClose: () => void }} props
 */
export function ReceiptPending({ f, onClose }) {
  const t = useTranslations('seva')
  const tc = useTranslations('common')
  const left = useSecondsLeft(receiptDueAt(f))
  useEffect(() => { markLateSeen(f.id) }, [f.id]) // seen here → no feed popup for it
  const [from, upto] = [fmtWhen(f.taxFrom), fmtWhen(f.taxUpto)]
  return (
    <BottomSheet centered closeLabel={tc('actions.close')} onClose={onClose} label={t('bt.qr.fetchTitle')}>
      <div className="flex flex-col items-center pb-4 pt-2 text-center animate-in fade-in-0 zoom-in-95 duration-300 motion-reduce:animate-none">
        <span className="relative flex h-20 w-20 items-center justify-center rounded-full bg-ec-warnBg text-ec-amberTx ring-8 ring-ec-warnBg/60">
          <Receipt size={32} />
          <span className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-white text-ec-amberTx shadow-sm"><Warning size={16} /></span>
        </span>
        <h2 className="mt-5 text-[20px] font-extrabold leading-tight tracking-tight text-ec-ink">{t('bt.qr.fetchTitle')}</h2>
        <p className="mt-1.5 max-w-[34ch] text-[14px] font-medium leading-snug text-ec-ink60">{t('bt.qr.fetchSub')}</p>
      </div>

      <div className="flex flex-col gap-3 pb-2">
        <div className="rounded-ec-card border border-ec-line px-4 py-4 text-center" role="timer" aria-live="off">
          <p className="text-[12px] font-bold uppercase tracking-wide text-ec-ink60">{t('bt.qr.fetchIn')}</p>
          <p className="mt-1 text-[34px] font-extrabold tabular-nums tracking-tight text-ec-blueInk">{left > 0 ? fmtClock(left) : t('bt.qr.fetchSoon')}</p>
          <p className="mt-1 flex items-center justify-center gap-1.5 text-[13px] font-semibold text-ec-ink60">
            <span className="animate-spin [animation-duration:2.5s] motion-reduce:animate-none"><Repeat size={15} /></span> {t('bt.qr.fetchBg')}
          </p>
        </div>

        <p className="flex items-start gap-2.5 rounded-xl bg-ec-sky px-3.5 py-3 text-left text-[13.5px] font-semibold leading-snug text-ec-blueInk">
          <span className="mt-0.5 shrink-0"><Bell size={17} /></span> {t('bt.qr.fetchNotify')}
        </p>

        <div className="rounded-ec-card border border-ec-line px-4 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[20px] font-extrabold text-ec-ink">{rupees(f.taxPaise)}</span>
            <span className="rounded-lg bg-ec-bg px-2.5 py-1 text-[13.5px] font-extrabold text-ec-ink">{f.vehicleNo}</span>
          </div>
          <p className="mt-1 text-[14px] font-medium text-ec-ink60">
            {BT_STATES[f.stateCd]?.name || f.stateCd} • {isDaysMode(f) ? t('bt.dayCount', { n: daysOf(f) }) : t(`bt.modes.${f.taxMode}`)}
          </p>
          <p className="text-[12.5px] font-bold text-ec-blueInk">{t('bt.prep.validity', { from: `${from.date}, ${from.time}`, to: `${upto.date}, ${upto.time}` })}</p>
        </div>

        <p className="mt-1 text-center text-[13px] font-bold text-ec-ink">{t('bt.qr.fetchIssue')}</p>
        <a href={supportHref()} onClick={guardSupport} target="_blank" rel="noopener noreferrer" className={`${buttonVariants({ variant: 'outline', size: 'lg' })} w-full gap-2`}>
          <Headset size={18} /> {t('bt.live.support')}
        </a>
        <Button type="button" variant="ghost" size="lg" className="w-full bg-white font-bold text-ec-danger hover:bg-ec-dangerBg" onClick={onClose}>{tc('actions.close')}</Button>
      </div>
    </BottomSheet>
  )
}
