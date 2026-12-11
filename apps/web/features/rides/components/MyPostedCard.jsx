'use client'

import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Check, Trash, Swap } from '@/components/ui/icons'
import { RouteRow } from './RideCard'
import { historyStamp, rideSlot } from '../lib/rideView'
import { repostDraftFromPost } from '../lib/postForm'
import { saveRepostDraft } from '../lib/repostDraft'
import { useLocalCityName, useVehicleLabel } from '../hooks/useLocalNames'

/** Active (green dot) / Completed (grey dot) status pill — myrides.jsx StatusPill. */
function StatusPill({ active, label }) {
  return (
    <span
      className={`inline-flex h-6 items-center gap-1.5 rounded-ec-chip px-2.5 text-[11.5px] font-extrabold ${
        active ? 'bg-ec-successBg text-ec-successTx' : 'bg-ec-bg text-ec-ink60'
      }`}
    >
      <span className={`h-[7px] w-[7px] rounded-full ${active ? 'bg-ec-success' : 'bg-ec-ink40'}`} />
      {label}
    </span>
  )
}

/**
 * My Rides → Posted card (myrides.jsx PostedCard). Active posts get a green left accent +
 * lifecycle actions; completed posts are greyed and read-only.
 * @param {{ post: object, onMarkDone: (p)=>void, onDelete: (p)=>void }} props
 */
export function MyPostedCard({ post, onMarkDone, onDelete }) {
  const t = useTranslations('mine')
  const router = useRouter()
  const active = post.status === 'active'
  const locale = useLocale()
  const city = useLocalCityName()
  const veh = useVehicleLabel()
  // Exact posted date + time (IST), same as the Contacted tab — not a relative "ago".
  const stamp = historyStamp(post.createdAt, locale)
  // Exact travel date + time the poster picked ("18 Sept 2026, 2:30 pm").
  const slot = rideSlot(post.date, post.time, locale)
  const onRepost = () => {
    // sourceId rides along so the Post screen can delete this stale original once the
    // repost is published — keeps the verified feed to one fresh listing, not a dupe.
    saveRepostDraft({ ...repostDraftFromPost(post), sourceId: post.id })
    router.push('/post')
  }
  return (
    <article
      className={`rounded-ec-card border border-l-4 p-3.5 ${
        active
          ? 'border-ec-line border-l-ec-success bg-white shadow-ec-card'
          : 'border-ec-line border-l-ec-ink40 bg-ec-bg'
      }`}
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <span className="min-w-0 text-[12px] font-semibold text-ec-ink60">
          {t('posted.postedAt')} · <b className="font-bold text-ec-ink">{stamp || '—'}</b>
        </span>
        <div className="flex items-center gap-2">
          {active && (
            <button
              type="button"
              onClick={onRepost}
              className="inline-flex h-6 items-center gap-1 rounded-ec-chip border-[1.5px] border-ec-blue/30 bg-ec-sky px-2.5 text-[11.5px] font-extrabold text-ec-blue"
            >
              <Swap size={13} />{t('posted.repost')}
            </button>
          )}
          <StatusPill active={active} label={active ? t('posted.active') : t('posted.done')} />
        </div>
      </div>

      <div className={active ? '' : 'opacity-[0.62]'}>
        <RouteRow from={city(post.from)} to={city(post.to)} />
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-ec-line pt-2.5 text-[13px] font-semibold text-ec-ink60">
          <span className="min-w-0">{t('posted.vehicle')} : <span className="font-extrabold text-ec-ink">{veh(post.vehicleType) || t('posted.any')}</span></span>
          {post.fare ? <span className="shrink-0 rounded-full bg-ec-sky px-2 py-0.5 text-[12.5px] font-extrabold text-ec-blueInk">₹{post.fare}</span> : null}
          {slot ? <span className="shrink-0 text-[12.5px]">{t('posted.rideAt')} : <b className="font-extrabold text-ec-ink">{slot}</b></span> : null}
        </div>
      </div>

      {active && (
        <div data-tour="mine-actions" className="mt-3 flex gap-2">
          <button type="button" onClick={() => onMarkDone(post)} className="flex h-[42px] flex-1 items-center justify-center gap-1.5 rounded-[11px] border-[1.5px] border-ec-success/40 bg-ec-successBg/60 text-[13.5px] font-bold text-ec-successTx">
            <Check size={16} />{t('posted.markDone')}
          </button>
          <button type="button" onClick={() => onDelete(post)} aria-label={t('posted.delete')} className="flex h-[42px] w-[42px] items-center justify-center rounded-[11px] border-[1.5px] border-ec-danger/30 bg-ec-dangerBg text-ec-danger">
            <Trash size={16} />
          </button>
        </div>
      )}
    </article>
  )
}
