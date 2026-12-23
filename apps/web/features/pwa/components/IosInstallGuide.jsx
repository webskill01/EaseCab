'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { ANALYTICS_EVENT } from '@easecab/shared'
import { Overlay, OverlayHeader } from '@/components/ui/Overlay'
import { Check, Copy, DotsH, Globe, ShareIos, SquarePlus } from '@/components/ui/icons'
import { track } from '@/features/analytics/lib/analytics'
import { IOS_BROWSER, installSteps, iosBrowser } from '../lib/iosInstall'

/** Safari's own button names stay in English: that is what the phone shows. */
function Row({ label, children }) {
  return <span className="flex h-11 w-full max-w-[250px] items-center justify-between gap-3 rounded-xl border border-ec-line bg-white px-3.5 text-[14.5px] font-semibold text-ec-ink">{label}{children}</span>
}
function IconButton({ children }) {
  return <span className="flex h-11 w-14 items-center justify-center rounded-xl border border-ec-line bg-white text-ec-blue">{children}</span>
}
const MenuLines = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 6h18M3 12h18M3 18h12" /></svg>
)
const Switch = () => <span className="relative h-6 w-10 shrink-0 rounded-full bg-ec-success"><span className="absolute right-0.5 top-0.5 h-5 w-5 rounded-full bg-white" /></span>
const AppIcon = () => (
  <span className="flex w-16 flex-col items-center gap-1 text-[11px] font-semibold text-ec-ink">
    <Image src="/icons/icon-96.png" unoptimized alt="" width={48} height={48} className="rounded-[11px]" />EaseCab
  </span>
)

/** What the driver looks for on the phone at each step (decorative; the text carries the step). */
const PICTURE = {
  menuLines: <IconButton><MenuLines /></IconButton>,
  menuDots: <IconButton><DotsH size={24} /></IconButton>,
  share: <Row label="Share"><ShareIos size={20} /></Row>,
  shareButton: <IconButton><ShareIos size={24} /></IconButton>,
  shareChrome: <IconButton><ShareIos size={24} /></IconButton>,
  addToHome: <Row label="Add to Home Screen"><SquarePlus size={20} /></Row>,
  confirm: <Row label="Open as Web App"><Switch /></Row>,
  open: <AppIcon />,
  copyLink: <Row label="easecab.com"><Copy size={18} /></Row>,
  openSafari: <Row label="Safari"><Globe size={18} /></Row>,
  pasteSafari: <Row label="Safari"><Globe size={18} /></Row>,
}

function Step({ n, id, last }) {
  const t = useTranslations('common.install.steps')
  const hint = t.has(`${id}Hint`) ? t(`${id}Hint`) : null
  return (
    <li className={`flex gap-3.5 p-4 ${last ? '' : 'border-b border-ec-line'}`}>
      <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ec-blueInk text-[14.5px] font-extrabold text-white">{n}</span>
      <div className="min-w-0 flex-1 pt-1">
        <p className="text-[14.5px] font-bold leading-snug text-ec-ink">{t(id)}</p>
        <div aria-hidden="true" className="mt-2.5">{PICTURE[id]}</div>
        {hint && <p className="mt-2 text-[12.5px] font-medium leading-snug text-ec-ink60">{hint}</p>}
      </div>
    </li>
  )
}

const PRIMARY = 'flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-ec-blueInk px-4 text-[15.5px] font-extrabold text-white'

/**
 * Opens the iPhone Share menu from our button. NOT verified on a real iPhone: this menu may
 * lack "Add to Home Screen" (only the browser's own Share is documented to have it), so the
 * steps above stay complete without it and the note says what to do.
 */
function ShareShortcut() {
  const t = useTranslations('common.install')
  const open = async () => {
    track(ANALYTICS_EVENT.INSTALL_SHARE_TAPPED)
    try {
      await navigator.share({ title: 'EaseCab', url: window.location.origin })
    } catch (err) {
      if (err?.name !== 'AbortError') console.warn('share menu failed', err?.name) // AbortError = driver closed it
    }
  }
  return (
    <>
      <button type="button" onClick={open} className={PRIMARY}><ShareIos size={20} />{t('shareCta')}</button>
      <p className="mt-2 text-center text-[12.5px] font-medium leading-snug text-ec-ink60">{t('shareNote')}</p>
    </>
  )
}

function CopyLink() {
  const t = useTranslations('common.install')
  const [state, setState] = useState(null) // 'done' | 'failed'
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin)
      setState('done')
    } catch (err) {
      console.warn('copy failed', err?.name)
      setState('failed')
    }
  }
  return (
    <>
      <button type="button" onClick={copy} className={PRIMARY}>{state === 'done' ? <Check size={20} /> : <Copy size={20} />}{t(state === 'done' ? 'copied' : 'copyCta')}</button>
      <p role="status" className="mt-2 text-center text-[12.5px] font-medium text-ec-ink60 empty:hidden">{state === 'failed' ? t('copyFailed') : null}</p>
    </>
  )
}

const INTRO = { [IOS_BROWSER.OTHER]: 'introOther', [IOS_BROWSER.NOT_IOS]: 'introNotIos' }

/** Full-screen install steps for the browser in hand. `from` = where it was opened (analytics). */
export function IosInstallGuide({ onClose, from }) {
  const t = useTranslations('common.install')
  const tc = useTranslations('common')
  const [browser] = useState(() => iosBrowser())
  const steps = installSteps(browser)
  useEffect(() => { track(ANALYTICS_EVENT.INSTALL_GUIDE_OPENED, { from, browser }) }, [from, browser])
  const copyLink = browser === IOS_BROWSER.OTHER || browser === IOS_BROWSER.NOT_IOS
  const canShare = typeof navigator.share === 'function'

  return createPortal(
    <Overlay onClose={onClose} label={t('title')}>
      <OverlayHeader title={t('title')} onBack={onClose} backLabel={tc('actions.back')} />
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <p className="text-[14.5px] font-medium leading-snug text-ec-ink60">{t(INTRO[browser] ?? 'intro')}</p>
        <ol className="mt-4 rounded-ec-card border border-ec-line bg-white shadow-ec-card">
          {steps.map((id, i) => <Step key={id} n={i + 1} id={id} last={i === steps.length - 1} />)}
        </ol>
      </div>
      {(copyLink || canShare) && (
        <div className="shrink-0 border-t border-ec-line bg-white px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          {copyLink ? <CopyLink /> : <ShareShortcut />}
        </div>
      )}
    </Overlay>,
    document.body,
  )
}
