'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { User, ArrowR } from '@/components/ui/icons'
import { env } from '@/config/env'
import { useProfile } from '../hooks/useProfile'

const DISMISS_KEY = 'ec_profile_nudge'
/** Screens that already are the profile form, or show the steps inline (payment success). */
const SKIP = ['/profile/edit', '/verify', '/membership']

/** Same routing as the profile tab's CompletenessBanner: Aadhaar first when verification is on. */
export function profileSetupHref(profile) {
  return env.NEXT_PUBLIC_VERIFICATION_ENABLED && !profile?.verification?.aadhaarVerified ? '/verify?intent=l1' : '/profile/edit'
}

/**
 * Asks for the details still missing, with a CTA to the profile form. Used by the app-wide popup, the WhatsApp-group sheet and payment success.
 * @param {{ profile: object, sub?: string, onLater?: () => void }} props
 */
export function ProfileAsk({ profile, sub, onLater }) {
  const t = useTranslations('profile')
  const router = useRouter()
  return (
    <div>
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ec-blue text-white"><User size={22} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="pr-8 text-[18px] font-extrabold leading-tight text-ec-ink">{t('gate.title')}</h2>
          <p className="mt-[3px] text-[13.5px] font-medium leading-snug text-ec-ink60">{sub || t('gate.sub')}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => router.push(profileSetupHref(profile))}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-ec-blue text-[15px] font-extrabold text-white active:scale-[0.98]"
      >
        {t('gate.cta')}<ArrowR size={18} />
      </button>
      {onLater && (
        <button type="button" onClick={onLater} className="mt-1.5 h-10 w-full text-[13.5px] font-bold text-ec-ink60">
          {t('gate.later')}
        </button>
      )}
    </div>
  )
}

/**
 * App-wide nudge: an incomplete profile gets this popup once per app session
 * (so after every login/app open). "Later" hides it until the next session.
 */
export function ProfileGate() {
  const t = useTranslations('profile')
  const { data } = useProfile()
  const path = usePathname() || ''
  const [dismissed, setDismissed] = useState(true)
  useEffect(() => {
    try { setDismissed(sessionStorage.getItem(DISMISS_KEY) === '1') } catch { setDismissed(false) }
  }, [])
  if (!data || data.profileComplete || dismissed || SKIP.some((p) => path.startsWith(p))) return null

  const later = () => {
    try { sessionStorage.setItem(DISMISS_KEY, '1') } catch { /* private mode: hides for this render only */ }
    setDismissed(true)
  }
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ec-ink/45 px-4">
      <div role="dialog" aria-modal="true" aria-label={t('gate.title')} className="w-full max-w-sm rounded-[22px] bg-white p-[18px] shadow-[0_20px_60px_rgba(15,23,42,0.3)]">
        <ProfileAsk profile={data} onLater={later} />
      </div>
    </div>
  )
}
