'use client'

import { useTranslations } from 'next-intl'
import { StatusSheet } from '@/components/ui/StatusSheet'
import { Button } from '@/components/ui/button'
import { Trash } from '@/components/ui/icons'

/**
 * Remove a saved vehicle from this tool only, or from both (user 2026-11-30).
 * When the other tool is already off there is one choice: remove the vehicle.
 * @param {{ tool: 'papers'|'challan', otherOn: boolean, onPick: (mode: 'tool'|'both') => void, onClose: () => void }} props
 */
export function RemoveVehicleSheet({ tool, otherOn, onPick, onClose }) {
  const t = useTranslations('seva.tools')
  const here = t(`name.${tool}`)
  return (
    <StatusSheet tone="danger" icon={<Trash size={22} />} title={t('removeTitle')} body={otherOn ? t('removeBody', { here }) : t('removeLast')} onClose={onClose}>
      <div className="grid gap-2.5">
        {otherOn && <Button type="button" variant="outline" size="lg" onClick={() => onPick('tool')}>{t('removeHere', { here })}</Button>}
        <Button type="button" variant="danger" size="lg" onClick={() => onPick('both')}>{t(otherOn ? 'removeBoth' : 'remove')}</Button>
        <Button type="button" variant="ghost" size="lg" onClick={onClose}>{t('cancel')}</Button>
      </div>
    </StatusSheet>
  )
}
