'use client'

import { useTranslations } from 'next-intl'
import { Whatsapp, Crown, Copy } from '@/components/ui/icons'
import { formatPaymentDate } from '@/features/subscription/lib/paymentView'
import { useToast } from '@/features/papers/hooks/useToast'
import { PapersToast } from '@/features/papers/components/PapersToast'
import { SUBSCRIPTION_PLAN } from '@easecab/shared'
import { useReferrals } from '../hooks/useReferrals'
import { INVITE_BASE } from '../lib/invite'
import { ScreenSkeleton } from '@/components/ui/Skeleton'
import { StepCards, FriendList, RewardHistory, Celebration } from './ReferParts'

const RING_R = 48
const RING_C = 2 * Math.PI * RING_R

/**
 * Share the invite through the OS share sheet (Android lists WhatsApp and WhatsApp Business
 * side by side); wa.me where Web Share isn't available (desktop).
 */
export async function shareInvite(text) {
  if (navigator.share) {
    try { await navigator.share({ text }) } catch { /* user closed the sheet */ }
    return
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
}

/** Progress ring toward the next free month: towardNext of perReward. */
function Ring({ done, total }) {
  const off = RING_C * (1 - done / total)
  return (
    <div className="relative h-[112px] w-[112px] shrink-0">
      <svg viewBox="0 0 112 112" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="56" cy="56" r={RING_R} fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="10" />
        <circle cx="56" cy="56" r={RING_R} fill="none" stroke="#FCD34D" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={RING_C} strokeDashoffset={off} className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700" />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[26px] font-black">{done}/{total}</span>
    </div>
  )
}

/** Blue hero: ring + progress line, then the "bank" strip of free months earned + valid-till. */
function Hero({ data, t }) {
  return (
    <section data-tour="refer-ring" className="rounded-ec-card bg-gradient-to-br from-[#2450C4] to-ec-blueInk p-[18px] text-white">
      <div className="flex items-center gap-4">
        <Ring done={data.towardNext} total={data.perReward} />
        <div className="min-w-0">
          <p className="text-[17px] font-extrabold leading-snug">{t('hero.title', { count: data.perReward })}</p>
          <p className="mt-1 text-[12.5px] font-semibold text-white/85">{t('progress', { done: data.towardNext, total: data.perReward })}</p>
        </div>
      </div>
      <div className="mt-4 flex items-center gap-3 rounded-xl bg-[rgba(15,23,42,.18)] px-3 py-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-amber-300 to-amber-500"><Crown size={17} /></span>
        <div className="min-w-0">
          <p className="text-[13.5px] font-extrabold">{data.monthsEarned > 0 ? t('earned', { count: data.monthsEarned }) : t('noneYet')}</p>
          <p className="text-[11.5px] font-semibold text-white/80">{data.validUntil ? t('validTill', { date: formatPaymentDate(data.validUntil) }) : t('hero.sub')}</p>
        </div>
      </div>
    </section>
  )
}

/** WhatsApp share (OS sheet) + plain "Copy invite link". */
function ShareButtons({ link, text, t, toast }) {
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast(t('copied')) } catch { toast(link) }
  }
  return (
    <div data-tour="refer-share" className="space-y-2">
      <button type="button" onClick={() => shareInvite(text)} className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#15803D] text-[15.5px] font-extrabold text-white">
        <Whatsapp size={20} />{t('share')}
      </button>
      <button type="button" onClick={copy} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-ec-line bg-white text-[14px] font-bold text-ec-ink">
        <Copy size={17} />{t('copy')}
      </button>
    </div>
  )
}

/**
 * Refer & Earn (Phase 22, redesign C): every 2 referred drivers who buy membership = 30 days
 * free. Ring + earned months, share/copy invite, 3-card how-it-works, friends, reward history.
 */
export function ReferScreen() {
  const t = useTranslations('membership.refer')
  const { data, isLoading, isError } = useReferrals()
  const [toastMsg, toast] = useToast()

  if (isLoading) return <ScreenSkeleton />
  if (isError) return <div className="flex flex-1 items-center justify-center px-6 text-center text-[14px] font-semibold text-ec-danger">{t('error')}</div>

  if (!data.enabled) return null // outside the rollout (REFERRAL_TESTERS) — entry points are hidden too

  const link = INVITE_BASE + data.code
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-ec-bg p-4">
      <h1 className="text-[20px] font-extrabold text-ec-ink">{t('title')}</h1>
      <Hero data={data} t={t} />
      <ShareButtons link={link} text={t('shareText', { link })} t={t} toast={toast} />
      <StepCards perReward={data.perReward} t={t} />
      <FriendList data={data} t={t} />
      <RewardHistory history={data.history} t={t} />
      {data.referredBy && (
        <p className="text-center text-[12.5px] font-semibold text-ec-ink60">{t('referredBy', { name: data.referredBy.name || t('driver') })}</p>
      )}
      <Celebration monthsEarned={data.monthsEarned} days={SUBSCRIPTION_PLAN.PERIOD_DAYS} t={t} />
      <PapersToast msg={toastMsg} />
    </div>
  )
}
