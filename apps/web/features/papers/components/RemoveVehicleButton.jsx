'use client'

import { useTranslations } from 'next-intl'
import { Lock, Trash } from '@/components/ui/icons'

/** Header trash button: opens the remove confirm (members) or the membership gate (free, small lock badge). */
export function RemoveVehicleButton({ onRemove, locked }) {
  const t = useTranslations('seva.papers')
  return (
    <button type="button" aria-label={t('remove')} onClick={onRemove} className="relative flex h-9 w-9 items-center justify-center rounded-lg text-ec-danger transition-transform active:scale-90 active:bg-ec-dangerBg">
      <Trash size={20} />
      {locked && <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-white text-ec-ink40 shadow-ec-card"><Lock size={11} /></span>}
    </button>
  )
}
