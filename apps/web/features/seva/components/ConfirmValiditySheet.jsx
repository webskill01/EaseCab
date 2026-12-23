'use client'

import { useTranslations } from 'next-intl'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/button'
import { CalendarCheck, ArrowR } from '@/components/ui/icons'
import { BT_STATES, isFinal, isDaysMode, validUpto, fmtWhen, ownFee, rupees } from '../lib/borderTax'
import { useFilings, useEstimate } from '../hooks/useBorderTax'

/**
 * "Confirm your pass validity" (CabsWale): start → valid upto, plan, amount; Change date / Continue.
 * Tax = this cab's own last quote for the same days (ownFee), else our usual quote for the combo
 * (useEstimate), else "shown on the govt page". feePaise > 0 adds the ₹15 line + the 2 steps; credit = that ₹15 is already paid.
 * A fee due while another filing still runs: its ₹15 is already paid, so say how to move it (59deec paid twice, 2026-12-21).
 * @param {{ form: object, feePaise?: number, credit?: boolean, onChange: () => void, onContinue: () => void, onOpenFiling: (id: string) => void }} props
 */
export function ConfirmValiditySheet({ form, feePaise = 0, credit = false, onChange, onContinue, onOpenFiling }) {
  const t = useTranslations('seva')
  const tc = useTranslations('common')
  const daysMode = isDaysMode(form)
  const from = fmtWhen(new Date(form.startAt))
  const upto = fmtWhen(validUpto(form.startAt, form.days, BT_STATES[form.stateCd]?.calendarDays))
  const filings = useFilings().data
  const running = feePaise > 0 ? filings?.find((f) => !isFinal(f.status)) : null
  const estimate = useEstimate(form).data?.taxPaise ?? null
  const tax = (daysMode ? ownFee(filings, form) : null) ?? estimate
  const total = tax ? tax + feePaise : feePaise || null
  return (
    <BottomSheet centered closeLabel={tc('actions.close')} onClose={onChange} label={t('bt.confirm.title')}>
      <div className="flex flex-col items-center gap-4 pb-2 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-ec-successBg text-ec-success"><CalendarCheck size={28} /></span>
        <div>
          <h2 className="text-[19px] font-extrabold tracking-tight text-ec-ink">{t('bt.confirm.title')}</h2>
          <p className="mt-1 text-[13px] font-medium leading-snug text-ec-ink60">{t('bt.confirm.sub')}</p>
        </div>
        <div className="flex w-full items-center gap-2 rounded-2xl bg-ec-sky px-3 py-3.5">
          <div className="min-w-0 flex-1 text-left">
            <p className="text-[11px] font-bold uppercase tracking-wide text-ec-ink60">{t('bt.confirm.start')}</p>
            <p className="text-[15px] font-extrabold text-ec-ink">{from.date}</p>
            <p className="text-[12.5px] font-semibold text-ec-ink60">{from.time}</p>
          </div>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-ec-blueInk"><ArrowR size={16} /></span>
          <div className="min-w-0 flex-1 text-right">
            <p className="text-[11px] font-bold uppercase tracking-wide text-ec-ink60">{t('bt.confirm.upto')}</p>
            <p className="text-[15px] font-extrabold text-ec-blue">{daysMode ? upto.date : t(`bt.modes.${form.taxMode}`)}</p>
            {daysMode && <p className="text-[12.5px] font-semibold text-ec-blue">{upto.time}</p>}
          </div>
        </div>
        <div className="w-full divide-y divide-ec-line rounded-2xl bg-ec-bg px-4 text-[14px]">
          <div className="flex justify-between py-3">
            <span className="font-medium text-ec-ink60">{t('bt.confirm.plan')}</span>
            <span className="font-extrabold text-ec-ink">{daysMode ? t('bt.dayCount', { n: form.days }) : t(`bt.modes.${form.taxMode}`)}</span>
          </div>
          <div className="flex justify-between gap-3 py-3">
            <span className="font-medium text-ec-ink60">{t('bt.confirm.tax')}</span>
            <span className="text-right font-extrabold text-ec-ink">{rupees(tax) || t('bt.confirm.amountLater')}</span>
          </div>
          {feePaise > 0 && (
            <div className="flex justify-between gap-3 py-3">
              <span className="font-medium text-ec-ink60">{t('bt.confirm.service')}</span>
              <span className="font-extrabold text-ec-ink">{rupees(feePaise)}</span>
            </div>
          )}
          {credit && (
            <div className="flex justify-between gap-3 py-3">
              <span className="font-medium text-ec-ink60">{t('bt.confirm.service')}</span>
              <span className="font-extrabold text-ec-successTx">{t('bt.confirm.servicePaid')}</span>
            </div>
          )}
          {total && (
            <div className="flex items-baseline justify-between gap-3 py-3">
              <span className="font-bold text-ec-ink">{tax ? t('bt.confirm.total') : t('bt.confirm.payNow')}</span>
              <span className="text-[28px] font-extrabold leading-none text-ec-blue">{rupees(total)}</span>
            </div>
          )}
        </div>
        {feePaise > 0 && (
          <ol className="w-full space-y-2 text-left text-[13.5px] font-semibold text-ec-ink">
            {[t('bt.confirm.step1', { fee: rupees(feePaise) }), tax ? t('bt.confirm.step2', { tax: rupees(tax) }) : t('bt.confirm.step2NoTax')].map((s, i) => (
              <li key={s} className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ec-blue text-[12px] font-extrabold text-white">{i + 1}</span>
                <span className="pt-0.5">{s}</span>
              </li>
            ))}
          </ol>
        )}
        {running && (
          <div className="w-full rounded-2xl border border-amber-200 bg-ec-warnBg px-4 py-3 text-left">
            <p className="text-[14px] font-extrabold text-ec-ink">{t('bt.confirm.runningT', { vehicle: running.vehicleNo })}</p>
            <p className="mt-1 text-[13px] font-medium leading-snug text-ec-ink60">{t('bt.confirm.runningS')}</p>
            <button type="button" onClick={() => onOpenFiling(running.id)} className="min-h-11 text-[14px] font-extrabold text-ec-blueInk underline underline-offset-4">{t('bt.confirm.runningOpen', { vehicle: running.vehicleNo })}</button>
          </div>
        )}
        <div className="flex w-full gap-3">
          <Button type="button" size="lg" variant="outline" className="flex-1" onClick={onChange}>{t('bt.confirm.change')}</Button>
          <Button type="button" size="lg" className="flex-1" onClick={onContinue}>
            {feePaise > 0 ? t('bt.confirm.payFee', { fee: rupees(feePaise) }) : t('bt.confirm.continue')}
          </Button>
        </div>
      </div>
    </BottomSheet>
  )
}
