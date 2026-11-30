'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Dots, Lock, Trash } from '@/components/ui/icons'

/** Header overflow menu (one item: remove this vehicle; locked for free users → onRemove opens the gate). Backdrop closes it. */
export function VehicleMenu({ onRemove, locked }) {
  const t = useTranslations('seva.papers')
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <button type="button" aria-label={t('menu')} aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex h-9 w-9 items-center justify-center rounded-lg text-ec-ink active:bg-ec-bg">
        <Dots size={20} />
      </button>
      {open && (
        <>
          <button type="button" tabIndex={-1} aria-hidden="true" className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute right-0 top-10 z-40 min-w-[180px] animate-ec-fade rounded-xl border border-ec-line bg-white p-1 shadow-ec-float">
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onRemove() }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[14px] font-bold text-ec-danger active:bg-ec-dangerBg">
              <Trash size={18} />
              {t('remove')}
              {locked && <span className="ml-auto text-ec-ink40" aria-label={t('membersOnly')}><Lock size={16} /></span>}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
