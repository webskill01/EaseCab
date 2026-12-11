'use client'

import { useRouter } from 'next/navigation'
import { useTranslations, useLocale } from 'next-intl'
import { Swap, User, Whatsapp, Phone, Flag, Forward, VehicleIcon, Check, Trash } from '@/components/ui/icons'
import { useVehicleLabel } from '../hooks/useLocalNames'
import { statusOf, ageClock, relParts, ageMinFrom, vehIconKey, pickCityName, rideSlot, RIDE_DISPLAY_STATUS } from '../lib/rideView'

/** Status pill — Fresh (green dot) / Likely-booked (blue dot) / Verified (shield). */
export function StatusBadge({ status }) {
  const t = useTranslations('rides')
  if (status === RIDE_DISPLAY_STATUS.VERIFIED) {
    return (
      <span className="inline-flex h-[23px] items-center gap-1.5 rounded-ec-chip bg-ec-sky px-2.5 text-[11.5px] font-extrabold text-ec-blueInk">
        <span className="inline-flex text-ec-blue"><User size={12} /></span>
        {t('status.driverPost')}
      </span>
    )
  }
  const booked = status === RIDE_DISPLAY_STATUS.BOOKED
  return (
    <span
      className={`inline-flex h-[23px] items-center gap-1.5 rounded-ec-chip px-2.5 text-[11.5px] font-extrabold ${
        booked ? 'bg-ec-bookedBg text-ec-bookedTx' : 'bg-ec-successBg text-ec-successTx'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${booked ? 'bg-ec-bookedTx' : 'bg-ec-success'}`} />
      {booked ? t('status.booked') : t('status.fresh')}
    </span>
  )
}

/** Pickup → Drop route row; renders "—" for an unknown drop. */
export function RouteRow({ from, to }) {
  const t = useTranslations('rides')
  return (
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1">
        <div className="mb-px text-[11.5px] font-bold text-ec-ink60">{t('card.pickup')}</div>
        <div className="truncate text-[15px] font-extrabold leading-[1.45] tracking-tight text-ec-ink">{from || t('card.unknownCity')}</div>
      </div>
      <div className="shrink-0 pb-px text-ec-blue"><Swap size={17} /></div>
      <div className="min-w-0 flex-1 text-right">
        <div className="mb-px text-[11.5px] font-bold text-ec-ink60">{t('card.drop')}</div>
        <div className={`truncate text-[15px] font-extrabold leading-[1.45] tracking-tight ${to ? 'text-ec-ink' : 'text-ec-ink40'}`}>{to || t('card.unknownCity')}</div>
      </div>
    </div>
  )
}

/** One labelled line of ride details ("Fare   ₹2500") — written text, not chips, so a
 * driver reads each fact on its own line. Label column is fixed so values align. */
function DetailRow({ label, children }) {
  return (
    <div className="flex gap-2 text-[13px] leading-snug">
      <dt className="w-[84px] shrink-0 font-semibold text-ec-ink60">{label}</dt>
      <dd className="min-w-0 flex-1 font-extrabold text-ec-ink">{children}</dd>
    </div>
  )
}

/** WhatsApp / Call / Report (Delete for moderator numbers). Disabled (dim) when a bot ride has aged to "booked". */
function CardActions({ ride, disabled, onContact, onReport, onModDelete }) {
  const t = useTranslations('rides')
  const btn = 'flex h-[40px] items-center justify-center gap-1.5 rounded-[11px] text-[13.5px] font-bold text-white'
  return (
    <div data-tour="ride-contact" className="flex gap-1.5">
      <button
        type="button"
        disabled={disabled}
        onClick={disabled ? undefined : () => onContact(ride, 'wa')}
        className={`${btn} flex-1 ${disabled ? 'cursor-default bg-ec-disabled' : 'bg-ec-wa'}`}
      >
        <Whatsapp size={17} />{t('actions.whatsapp')}
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={disabled ? undefined : () => onContact(ride, 'call')}
        className={`${btn} flex-1 ${disabled ? 'cursor-default bg-ec-disabled' : 'bg-ec-blue'}`}
      >
        <Phone size={16} />{t('actions.call')}
      </button>
      <button
        type="button"
        onClick={() => (onModDelete ? onModDelete(ride) : onReport(ride))}
        aria-label={onModDelete ? t('actions.delete') : t('actions.report')}
        className="flex h-[40px] w-[40px] items-center justify-center rounded-[11px] bg-ec-dangerBg text-ec-danger"
      >
        {onModDelete ? <Trash size={16} /> : <Flag size={17} />}
      </button>
    </div>
  )
}

/** Poster's own Driver Duties card: Done / Repost / Delete instead of contact buttons. */
function OwnerActions({ ride, done, owner }) {
  const t = useTranslations('mine')
  const btn = 'flex h-[40px] items-center justify-center gap-1.5 rounded-[11px] border-[1.5px] text-[13.5px] font-bold'
  return (
    <div className="flex gap-1.5">
      {!done && (
        <button type="button" onClick={() => owner.onMarkDone(ride)} className={`${btn} flex-1 border-ec-success/40 bg-ec-successBg/60 text-ec-successTx`}>
          <Check size={16} />{t('posted.markDone')}
        </button>
      )}
      <button type="button" onClick={() => owner.onRepost(ride)} className={`${btn} flex-1 border-ec-blue/30 bg-ec-sky text-ec-blue`}>
        <Swap size={15} />{t('posted.repost')}
      </button>
      <button type="button" onClick={() => owner.onDelete(ride)} aria-label={t('posted.delete')} className={`${btn} w-[40px] border-ec-danger/30 bg-ec-dangerBg text-ec-danger`}>
        <Trash size={16} />
      </button>
    </div>
  )
}

/** "Completed" pill for a Driver Duties post its owner marked done. */
function DoneBadge() {
  const t = useTranslations('mine')
  return (
    <span className="inline-flex h-[23px] items-center gap-1.5 rounded-ec-chip bg-ec-bg px-2.5 text-[11.5px] font-extrabold text-ec-ink60">
      <span className="h-1.5 w-1.5 rounded-full bg-ec-ink40" />{t('posted.done')}
    </span>
  )
}

/** Verified-ride poster block (dirA): profile photo (initial fallback) + name + trust line
 * (Aadhaar verified · base city · experience), with a "View profile" button → /u/[id].
 * Only rendered when the ride carries a posterId. */
function PosterRow({ ride }) {
  const t = useTranslations('rides')
  const router = useRouter()
  const initial = (ride.posterName || '?').trim().charAt(0).toUpperCase()
  const meta = [
    ride.posterBaseCity,
    ride.posterExperience != null ? t('card.yearsExp', { count: ride.posterExperience }) : null,
  ].filter(Boolean).join(' · ')
  return (
    <div data-tour="ride-poster" className="mt-2 flex items-center gap-2.5 border-t border-ec-line pt-2.5">
      {ride.posterPhotoUrl ? (
        // Public-tier R2 DP URL; raw <img> like the other avatar surfaces (no next/image remote config).
        // eslint-disable-next-line @next/next/no-img-element
        <img src={ride.posterPhotoUrl} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-full border-2 border-ec-sky object-cover" />
      ) : (
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ec-sky text-[16px] font-extrabold text-ec-blue">{initial}</span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[14px] font-extrabold text-ec-ink">{ride.posterName || '—'}</span>
        </div>
        {meta && <div className="mt-0.5 truncate text-[11.5px] font-medium text-ec-ink60">{meta}</div>}
      </div>
      <button
        type="button"
        data-tour="ride-poster-profile"
        onClick={() => router.push(`/u/${ride.posterId}`)}
        className="h-8 shrink-0 rounded-[9px] bg-ec-blueInk px-3 text-[12px] font-bold text-white"
      >
        {t('card.viewProfile')}
      </button>
    </div>
  )
}

/**
 * Ride card — CardA "Professional" (design_handoff dirA.jsx). Bot rides read "Likely booked"
 * (only Call/WhatsApp grey out — the card stays readable) past the 5-min fresh window; verified rides get a blue accent
 * + Verified badge. `now` is injected so the card ages live without re-fetching.
 *
 * @param {object} props
 * @param {object} props.ride - a normalized ride VM (see lib/normalize)
 * @param {number} props.now - epoch ms for live ageing
 * @param {(ride: object, channel: 'wa'|'call') => void} props.onContact
 * @param {(ride: object) => void} props.onReport
 * @param {{ onMarkDone: Function, onRepost: Function, onDelete: Function }} [props.owner] -
 *   set when the viewer posted this duty: owner actions replace Call/WhatsApp/Report
 */
export function RideCard({ ride, now, onContact, onReport, onModDelete, owner }) {
  const t = useTranslations('rides')
  const locale = useLocale()
  const verified = ride.kind === 'verified'
  const ageMin = ageMinFrom(ride.receivedAt, now)
  const display = statusOf({ kind: ride.kind, status: ride.status, ageMin })
  const booked = display === RIDE_DISPLAY_STATUS.BOOKED
  const rel = relParts(ageMin)
  const from = pickCityName(ride.from, ride.fromLocalized, locale)
  const to = pickCityName(ride.to, ride.toLocalized, locale)
  const slot = verified ? rideSlot(ride.date, ride.time, locale) : null
  const fresh = display === RIDE_DISPLAY_STATUS.FRESH
  const veh = useVehicleLabel()
  const done = Boolean(ride.done)

  return (
    <article
      data-tour="ride-card"
      data-status={display}
      className={`relative rounded-ec-card border px-3 py-2.5 shadow-ec-card ${
        done ? 'border-ec-line bg-ec-bg' : verified ? 'border-ec-blue/20 bg-white' : 'border-ec-line bg-white'
      }`}
    >
      {verified && !done && <div className="absolute left-3 right-3 top-0 h-[3px] rounded-b-[3px] bg-ec-blue" />}

      <div className="mb-2 flex items-center justify-between">
        <span className="text-[12px] font-semibold text-ec-ink60">
          {t('card.postedAt')} · <b className="font-bold text-ec-ink">{fresh && ageMin < 1
            ? <span className="tabular-nums">{t('time.liveAgo', { time: ageClock(ride.receivedAt, now) })}</span>
            : t(`time.${rel.key}`, { count: rel.count ?? 0 })}</b>
        </span>
        {done ? <DoneBadge /> : <StatusBadge status={display} />}
      </div>

      <div className={done ? 'opacity-[0.62]' : undefined}>
      <RouteRow from={from} to={to} />

      {verified && ride.posterId ? <PosterRow ride={ride} /> : null}

      {verified ? (
        <dl className="mt-2 space-y-1 border-t border-ec-line pt-2">
          {ride.vehicleType ? (
            <DetailRow label={t('card.vehicle')}>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex shrink-0 text-ec-ink40"><VehicleIcon vehicleKey={vehIconKey(ride.vehicleType)} size={15} /></span>
                {veh(ride.vehicleType)}
              </span>
            </DetailRow>
          ) : null}
          {ride.fare ? <DetailRow label={t('card.fare')}>₹{ride.fare}</DetailRow> : null}
          {slot ? <DetailRow label={t('card.pickupTime')}>{slot}</DetailRow> : null}
          {ride.message ? (
            <DetailRow label={t('card.details')}>
              <span className="whitespace-pre-line break-words font-medium leading-snug text-ec-ink60">{ride.message}</span>
            </DetailRow>
          ) : null}
        </dl>
      ) : (
        // Live (bot) rides keep the original compact strip — labelled lines are Driver Duties only.
        <div className="mt-2 border-t border-ec-line pt-2">
          {ride.groupName ? (
            // WhatsApp-style "↪ Forwarded" marker: the source group, above the vehicle.
            // Full name, wrapping onto more lines when long (no ellipsis).
            <p data-tour="ride-forwarded" className="mb-1.5 break-words text-[12.5px] font-semibold leading-snug text-ec-ink60">
              <span className="mr-1 inline-flex align-[-3px] text-ec-ink40"><Forward size={15} /></span>
              {t('card.forwardedGroup')}{' '}
              <span className="font-extrabold text-ec-ink">{ride.groupName}</span>
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px] font-semibold text-ec-ink60">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span className="inline-flex shrink-0 text-ec-ink40"><VehicleIcon vehicleKey={vehIconKey(ride.vehicleType)} size={15} /></span>
              <span className="truncate font-extrabold text-ec-ink">{veh(ride.vehicleType) || t('card.unknownCity')}</span>
            </span>
          </div>
          {ride.message ? (
            <p className="mt-1.5 whitespace-pre-line break-words text-[12.5px] font-medium leading-snug text-ec-ink60">{ride.message}</p>
          ) : null}
        </div>
      )}

      </div>

      <div className="mt-2">
        {owner
          ? <OwnerActions ride={ride} done={done} owner={owner} />
          : <CardActions ride={ride} disabled={booked || done} onContact={onContact} onReport={onReport} onModDelete={onModDelete} />}
      </div>
    </article>
  )
}
