'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Crown, Check, Info, Shield, Timer } from '@/components/ui/icons'
import { membershipView, passTimeLabel, MEMBERSHIP_STATE, RENEWAL_BANNER_DAYS } from '../lib/membership'
import { formatPaymentDate } from '../lib/paymentView'
import { useMembership } from '../hooks/useMembership'
import { useCheckout } from '../hooks/useCheckout'
import { PaymentHistory } from './PaymentHistory'
import { PlanPicker } from './PlanPicker'
import { PLANS, DEFAULT_PLAN_ID, RENEW_PLAN_ID, DAY_PASS_ID, DAY_PASS_PRICE, rupees } from '../lib/plans'
import { ScreenSkeleton } from '@/components/ui/Skeleton'
import { useProfile } from '@/features/profile/hooks/useProfile'
import { ProfileSteps } from '@/features/profile/components/ProfileGate'

const CTA_KEY = Object.freeze({ none: 'subscribe', active: 'renew', ending: 'renew', expired: 'renew' })

// Status-card chrome per state (membership.jsx stateMeta).
const STATUS_META = Object.freeze({
  none: { wrap: 'border-ec-line bg-white', tile: 'bg-ec-blue', Icon: Crown },
  active: { wrap: 'border-ec-success/30 bg-ec-successBg', tile: 'bg-ec-success', Icon: Check },
  ending: { wrap: 'border-ec-warning/40 bg-ec-warnBg', tile: 'bg-ec-warning', Icon: Info },
  expired: { wrap: 'border-ec-danger/30 bg-ec-dangerBg', tile: 'bg-ec-danger', Icon: Info },
})

/** Status card — state-tinted tile + "EaseCab · <plan>" + note. */
function StatusCard({ state, note, t }) {
  const meta = STATUS_META[state]
  const Icon = meta.Icon
  return (
    <section data-tour="mem-status" className={`rounded-2xl border p-[18px] ${meta.wrap}`}>
      <div className="flex items-center gap-2.5">
        <div className={`flex h-10 w-10 items-center justify-center rounded-[11px] text-white ${meta.tile}`}><Icon size={20} /></div>
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-extrabold text-ec-ink">EaseCab · {t(`${state}.badge`)}</p>
          <p className="mt-0.5 text-[12.5px] font-semibold text-ec-ink60">{note}</p>
        </div>
      </div>
    </section>
  )
}

/** A live 24 hours pass: till when + "monthly is 3 passes" upsell (the ₹49 offer is a plan row). */
function DayPassCard({ passUntil, t }) {
  return (
    <section className="rounded-2xl border border-ec-blue/30 bg-ec-sky p-[18px]">
      <div className="flex items-center gap-2.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] bg-ec-blue text-white"><Timer size={20} /></div>
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-extrabold text-ec-blueInk">{t('dayPass.activeTitle')}</p>
          <p className="mt-0.5 text-[12.5px] font-semibold text-ec-ink60">{t('dayPass.activeNote', { time: passTimeLabel(passUntil) })}</p>
        </div>
      </div>
      <p className="mt-3 text-[12.5px] font-bold text-ec-blueInk">{t('dayPass.upgradeNote')}</p>
    </section>
  )
}

/** Membership hub (SCREENS §6/§8) — status card + plan picker + Cashfree upgrade/renew + history. */
export function MembershipScreen() {
  const t = useTranslations('membership')
  const { data: sub, isLoading, isError } = useMembership()
  const checkout = useCheckout()
  const profile = useProfile().data
  const [picked, setPicked] = useState(null)

  if (isLoading) return <ScreenSkeleton />
  if (isError) return <div className="flex flex-1 items-center justify-center px-6 text-center text-[14px] font-semibold text-ec-danger">{t('error.load')}</div>

  const v = membershipView(sub)
  // New users start on the cheapest entry point; returning members on the popular 6-month plan.
  const planId = picked ?? (v.state === MEMBERSHIP_STATE.NONE ? DEFAULT_PLAN_ID : RENEW_PLAN_ID)
  const isPass = planId === DAY_PASS_ID
  const price = rupees(isPass ? DAY_PASS_PRICE : PLANS.find((p) => p.id === planId).price)
  // Same 7-day window as the feed banner, so the renew push/banner never lands on a calm green card
  const card = v.state === MEMBERSHIP_STATE.ACTIVE && v.daysLeft <= RENEWAL_BANNER_DAYS ? 'ending' : v.state
  const note =
    v.state === MEMBERSHIP_STATE.ACTIVE
      ? t(`${card}.note`, { date: formatPaymentDate(sub?.expiresAt) })
      : t(`${v.state}.note`)

  return (
    // Block + space-y, not flex-col: flex children with overflow-hidden get
    // min-height:0 and shrink, so on short screens the plan card was cut off.
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-ec-bg p-4">
      <h1 className="text-[20px] font-extrabold text-ec-ink">{t('title')}</h1>

      {checkout.succeeded ? (
        <section className="rounded-2xl border border-ec-line bg-white p-5 text-center">
          <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-ec-successBg text-ec-success"><Crown size={26} /></div>
          <p className="text-[17px] font-extrabold text-ec-ink">{t('success.title')}</p>
          <p className="mt-1 text-[13px] font-medium text-ec-ink60">{t(isPass ? 'success.passBody' : 'success.body')}</p>
        </section>
      ) : null}
      {checkout.succeeded && profile && !profile.profileComplete ? (
        <section className="rounded-2xl border border-ec-line bg-white p-4">
          <ProfileSteps profile={profile} sub={t('success.profileNext')} />
        </section>
      ) : null}
      {checkout.succeeded ? null : (
        <>
          <StatusCard state={card} note={note} t={t} />
          {v.passUntil && v.state !== MEMBERSHIP_STATE.ACTIVE ? <DayPassCard passUntil={v.passUntil} t={t} /> : null}
          <PlanPicker value={planId} onChange={setPicked} t={t} withPass={v.state !== MEMBERSHIP_STATE.ACTIVE} />

          {checkout.errorKey && <p className="text-[13px] font-semibold text-ec-danger">{t('error.checkout')}</p>}
          {checkout.pending && <p className="text-[13px] font-semibold text-ec-ink60">{t('notice.pending')}</p>}

          <div>
            <button
              type="button"
              data-tour="mem-pay"
              disabled={checkout.checkingOut}
              onClick={() => checkout.start(planId)}
              className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-ec-blue text-[15.5px] font-extrabold text-white shadow-ec-blue disabled:opacity-60"
            >
              <Crown size={18} />
              {checkout.checkingOut ? t('cta.processing') : isPass ? t('dayPass.cta') : t('cta.withPrice', { label: t(`cta.${CTA_KEY[card]}`), price })}
            </button>
            <p className="mt-2.5 flex items-center justify-center gap-1.5 text-[11.5px] font-semibold text-ec-ink40">
              <Shield size={13} />{t('securedBy')}
            </p>
          </div>
        </>
      )}

      <PaymentHistory />
    </div>
  )
}
