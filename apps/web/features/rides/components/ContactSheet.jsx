'use client'

import { useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { StatusSheet } from '@/components/ui/StatusSheet'
import { Button } from '@/components/ui/button'
import { Crown, Whatsapp, Phone, Swap, Ban, Shield, Warning } from '@/components/ui/icons'
import { contactRide, contactVerifiedRide, logContactRide, logContactVerifiedRide } from '../services/ridesApi'
import { MEMBERSHIP_STATE } from '@/features/subscription/lib/membership'
import { DayPassButton } from '@/features/subscription/components/DayPassButton'
import { RIDE_KIND } from '../lib/rideView'
import { useVehicleLabel } from '@/features/rides/hooks/useLocalNames'
import { ANALYTICS_EVENT } from '@easecab/shared'
import { track } from '@/features/analytics/lib/analytics'

/** wa.me wants the number without the leading +. */
function waLink(phone) {
  return `https://wa.me/${String(phone).replace(/[^\d]/g, '')}`
}

/** Map a non-subscription contact failure to a `reveal.*` i18n sub-key (subscription
 * errors short-circuit to the gate, so they never reach here). */
function contactErrorKey(err) {
  switch (err?.code) {
    case 'RATE_LIMITED':
      return 'errorRate'
    case 'NOT_FOUND':
      return 'errorGone'
    case 'NETWORK_ERROR':
      return 'errorNetwork'
    default:
      return 'error'
  }
}

/** Route summary line (sheets.jsx RouteLine) — pickup → drop · vehicle. Always renders
 * with "—" fallbacks so every ride's sheet looks consistent (missing pickup no longer
 * collapses the line to nothing). */
function RouteLine({ ride }) {
  const t = useTranslations('rides')
  const veh = useVehicleLabel()
  return (
    <div className="flex items-center gap-2 rounded-ec-card bg-ec-bg px-3.5 py-3">
      <span className={`text-[15px] font-extrabold ${ride.from ? 'text-ec-ink' : 'text-ec-ink40'}`}>{ride.from || t('card.unknownCity')}</span>
      <span className="inline-flex text-ec-blue"><Swap size={18} /></span>
      <span className={`min-w-0 flex-1 truncate text-[15px] font-extrabold ${ride.to ? 'text-ec-ink' : 'text-ec-ink40'}`}>{ride.to || t('card.unknownCity')}</span>
      <span className="shrink-0 text-[12.5px] font-bold text-ec-ink60">{veh(ride.vehicleType) || t('card.unknownCity')}</span>
    </div>
  )
}

/**
 * Contact soft-gate sheet (SCREENS §11). Expired / never-subscribed users see the subscribe gate;
 * otherwise the reveal runs the server-gated contact call and shows Call/WhatsApp
 * deep links (the server is the real gate — an expired error falls back to the gate).
 *
 * @param {object} props
 * @param {{ id: string, kind: string, from?: string, to?: string, vehicleType?: string }} props.ride
 * @param {string} props.membershipState - MEMBERSHIP_STATE value
 * @param {boolean} [props.membershipLoading] - membership query still in flight → hold the sheet
 * @param {() => void} props.onClose
 * @param {() => void} props.onUpgrade
 * @param {() => void} props.onVerify - route to L1 verification (verified-ride pick gate)
 */
export function ContactSheet({ ride, membershipState, membershipLoading = false, onClose, onUpgrade, onVerify }) {
  const t = useTranslations('rides')
  const tc = useTranslations('common')
  const qc = useQueryClient()
  const reveal = useMutation({
    // Reveal only shows the number — it no longer writes history, so the Contacted
    // tab isn't touched here. The row is logged on the actual Call/WhatsApp tap below.
    mutationFn: () => (ride.kind === RIDE_KIND.VERIFIED ? contactVerifiedRide(ride.id) : contactRide(ride.id)),
  })

  // Fire-and-forget on the Call/WhatsApp tap: record the contact, then refresh the
  // Contacted tab. The deep link navigates regardless — a failed log just means the
  // ride isn't listed, never a blocked call. Idempotent server-side (Call+WhatsApp
  // = one row), so tapping both is fine.
  const logContact = (channel) => {
    track(ANALYTICS_EVENT.CONTACT_TAPPED, { channel, kind: ride.kind })
    const log = ride.kind === RIDE_KIND.VERIFIED ? logContactVerifiedRide : logContactRide
    log(ride.id)
      .then(() => qc.invalidateQueries({ queryKey: ['contacted'] }))
      .catch(() => {})
  }

  const noMembership = membershipState === MEMBERSHIP_STATE.EXPIRED || membershipState === MEMBERSHIP_STATE.NONE
  const gatedOut = noMembership || reveal.error?.code === 'SUBSCRIPTION_EXPIRED'

  // Reveal the number immediately on open — no second "reveal" tap. The server is the
  // real gate, so members without a membership short-circuit to the subscribe sheet instead of calling.
  const fire = reveal.mutate
  // While membership is still loading, wait: firing then would open the reveal sheet and
  // flip it to the gate a round-trip later — the "lag" users saw. A failed membership
  // query doesn't block: the server stays the real gate.
  useEffect(() => {
    if (!membershipLoading && !noMembership) fire()
  }, [fire, membershipLoading, noMembership])

  // Paywall funnel step (Phase 40.1): once per sheet that lands on the gate.
  useEffect(() => {
    if (!membershipLoading && gatedOut) track(ANALYTICS_EVENT.PAYWALL_SHOWN, { source: 'contact', state: membershipState })
  }, [membershipLoading, gatedOut, membershipState])

  if (membershipLoading) return null

  if (gatedOut) {
    // A lapsed member is asked to renew, not to "subscribe" as if new
    const g = membershipState === MEMBERSHIP_STATE.EXPIRED
      ? { title: t('gate.renewTitle'), sub: t('gate.renewSub'), cta: t('gate.renew') }
      : { title: t('gate.contactTitle'), sub: t('gate.contactSub'), cta: t('gate.subscribe') }
    return (
      <StatusSheet tone="brand" icon={<Crown size={24} />} title={g.title} body={g.sub} onClose={onClose}>
        <div data-tour={membershipState === MEMBERSHIP_STATE.EXPIRED ? 'paygate-renew' : 'paygate-join'} className="flex flex-col gap-3 text-left">
          <RouteLine ride={ride} />
          {/* ₹49 day pass first; the Feed/GroupThread caller flips membershipState to ACTIVE once
              ['membership'] refreshes, which re-fires the reveal. onDone only covers a server
              SUBSCRIPTION_EXPIRED error, where that flip alone would not retry. */}
          <DayPassButton onDone={() => { if (reveal.isError) reveal.mutate() }} />
          <Button type="button" size="lg" variant="outline" onClick={onUpgrade} className="w-full">
            {g.cta}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose} className="w-full bg-ec-bg font-bold text-ec-ink60">
            {t('gate.notNow')}
          </Button>
        </div>
      </StatusSheet>
    )
  }

  // Picking a verified ride needs the same L1 KYC as posting one — the server returns
  // VERIFICATION_REQUIRED for an unverified user, so route them to verification.
  if (reveal.error?.code === 'VERIFICATION_REQUIRED') {
    return (
      <StatusSheet tone="info" icon={<Shield size={24} />} title={t('gate.verifyTitle')} body={t('gate.verifyBody')} onClose={onClose}>
        <div className="flex flex-col gap-2.5 text-left">
          <RouteLine ride={ride} />
          <Button type="button" size="lg" onClick={onVerify} className="w-full">
            {t('gate.verifyCta')}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose} className="w-full bg-ec-bg font-bold text-ec-ink60">
            {t('gate.notNow')}
          </Button>
        </div>
      </StatusSheet>
    )
  }

  // Non-subscription failure (404 / contact cap / network) — gatedOut already handled
  // the subscription case above, so a remaining error means the reveal genuinely failed.
  if (reveal.isError) {
    return (
      <StatusSheet tone="danger" icon={<Ban size={24} />} title={t('reveal.failTitle')} body={t(`reveal.${contactErrorKey(reveal.error)}`)} onClose={onClose}>
        <div className="flex flex-col gap-3 text-left">
          <RouteLine ride={ride} />
          <Button type="button" size="lg" onClick={() => reveal.mutate()} disabled={reveal.isPending} className="w-full">
            {reveal.isPending ? '…' : t('reveal.retry')}
          </Button>
        </div>
      </StatusSheet>
    )
  }

  // Group Mode taps a specific number in the text (`dialPhone`); still shown only after the gated reveal.
  const phone = reveal.data?.phoneNumber ? (ride.dialPhone || reveal.data.phoneNumber) : null
  return (
    <BottomSheet centered closeLabel={tc('actions.close')} onClose={onClose} label={t('reveal.title')}>
      <h2 className="pr-9 text-[18px] font-extrabold leading-tight tracking-tight text-ec-ink">{t('reveal.title')}</h2>
      <div className="mt-3.5 flex flex-col gap-3">
        <RouteLine ride={ride} />

        <div className="flex items-center gap-3 rounded-ec-card border border-ec-line px-3.5 py-2.5">
          <span className="inline-flex text-ec-ink40"><Phone size={18} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[11.5px] font-semibold text-ec-ink40">{t('reveal.numberLabel')}</p>
            <p className="text-[15.5px] font-bold tracking-wide text-ec-ink">{phone || '…'}</p>
          </div>
        </div>

        {/* Fraud warning — red, shown every time before Call/WhatsApp are usable, and
            ALWAYS English + Hindi together (Punjabi locale: English + Punjabi — the pa
            file carries Punjabi under advanceWarningHi, user request 2026-10-05): the
            people most at risk read one or the other, and we no longer vet anyone. */}
        <div role="alert" data-tour="contact-warning" className="rounded-ec-card border border-ec-danger/40 bg-ec-dangerBg px-3.5 py-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 shrink-0 text-ec-danger"><Warning size={20} /></span>
            <div>
              <p className="text-[13.5px] font-extrabold text-ec-danger">{t('reveal.warningTitle')}</p>
              <p className="mt-0.5 text-[12.5px] font-bold leading-snug text-ec-danger">{t('reveal.advanceWarningEn')}</p>
              <p className="mt-1 text-[12.5px] font-bold leading-snug text-ec-danger">{t('reveal.advanceWarningHi')}</p>
            </div>
          </div>
          <p className="mt-2 text-[12.5px] font-semibold leading-snug text-ec-ink60">{t('reveal.fareNote')}</p>
        </div>

        <div data-tour="contact-buttons" className="flex gap-2">
          <Button asChild size="lg" variant="wa" className={`flex-1 ${phone ? '' : 'pointer-events-none bg-ec-disabled'}`}>
            <a href={phone ? waLink(phone) : undefined} onClick={() => logContact('whatsapp')} target="_blank" rel="noopener noreferrer" aria-disabled={!phone}>
              <Whatsapp size={18} />{t('reveal.waBtn')}
            </a>
          </Button>
          <Button asChild size="lg" variant="primary" className={`flex-1 ${phone ? '' : 'pointer-events-none bg-ec-disabled shadow-none'}`}>
            <a href={phone ? `tel:${phone}` : undefined} onClick={() => logContact('call')} aria-disabled={!phone}>
              <Phone size={17} />{t('reveal.callBtn')}
            </a>
          </Button>
        </div>
      </div>
    </BottomSheet>
  )
}
