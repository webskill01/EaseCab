'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { InstallApp } from '@/components/ui/icons'
import { needsHomeScreen } from '@/features/notifications/lib/pushFlow'
import { installSnoozed, snoozeInstall } from '../lib/iosInstall'
import { IosInstallGuide } from './IosInstallGuide'

/** True on an iPhone/iPad browser tab. Set after mount so server and client markup match. */
export function useNeedsIosInstall() {
  const [needs, setNeeds] = useState(false)
  useEffect(() => setNeeds(needsHomeScreen()), [])
  return needs
}

/** Feed card: install pitch; "Not now" hides it for 7 days (Profile keeps the row). */
export function IosInstallCard() {
  const t = useTranslations('common.install')
  const needs = useNeedsIosInstall()
  const [hidden, setHidden] = useState(false)
  const [open, setOpen] = useState(false)
  if (!needs || hidden || installSnoozed()) return null
  const dismiss = () => { snoozeInstall(); setHidden(true) }
  return (
    <div className="shrink-0 rounded-2xl border border-ec-line bg-white p-4 shadow-ec-card">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ec-sky text-ec-blue"><InstallApp size={20} /></span>
        <div className="min-w-0">
          <p className="text-[15px] font-extrabold text-ec-ink">{t('title')}</p>
          <p className="mt-0.5 text-[13px] font-medium text-ec-ink60">{t('cardBody')}</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={dismiss} className="min-h-11 min-w-0 flex-1 rounded-xl border-[1.5px] border-ec-line px-3 py-2 text-[14px] font-bold leading-tight text-ec-ink60">{t('notNow')}</button>
        <button type="button" onClick={() => setOpen(true)} className="min-h-11 min-w-0 flex-[2] rounded-xl bg-ec-blueInk px-3 py-2 text-[14px] font-extrabold leading-tight text-white">{t('cta')}</button>
      </div>
      {open && <IosInstallGuide from="feed" onClose={() => setOpen(false)} />}
    </div>
  )
}

/** Alert screens: alerts can't be switched on in a browser tab, so the warning opens the guide. */
export function IosInstallAlertHint() {
  const t = useTranslations('notifications')
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="mt-2 min-h-11 w-full rounded-xl bg-ec-warnBg px-3.5 py-2.5 text-left text-[12.5px] font-semibold leading-snug text-ec-amberTx">
        {t('iosInstallHint')} <span className="font-extrabold underline">{t('iosInstallCta')}</span>
      </button>
      {open && <IosInstallGuide from="alerts" onClose={() => setOpen(false)} />}
    </>
  )
}

/** Home page button, shown to everyone; on an iPhone it moves to the top in brand blue. */
export function IosInstallCta() {
  const t = useTranslations('common.install')
  const needs = useNeedsIosInstall()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`flex h-[52px] w-full items-center justify-center gap-2.5 rounded-[14px] px-6 text-white sm:w-auto ${needs ? 'order-first bg-ec-blueInk shadow-ec-blue' : 'bg-ec-ink transition-opacity hover:opacity-90'}`}>
        <InstallApp size={26} />
        <span className="text-left leading-tight">
          <span className="block text-[10px] font-semibold uppercase tracking-wide opacity-80">{t('ctaTop')}</span>
          <span className="block text-[16px] font-extrabold">iPhone</span>
        </span>
      </button>
      {open && <IosInstallGuide from="landing" onClose={() => setOpen(false)} />}
    </>
  )
}
