'use client'

import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { StatusSheet } from '@/components/ui/StatusSheet'
import { Button } from '@/components/ui/button'
import { Crown } from '@/components/ui/icons'
import { DayPassButton } from '@/features/subscription/components/DayPassButton'

/**
 * Gate for Seva services (Border Tax, Fuel, Papers/Challan limits): ₹49 day pass or ₹149 membership.
 * title/body override the default copy. `noPass` hides the day pass (WhatsApp group is members-only).
 */
export function SevaGateSheet({ onClose, title, body, noPass = false }) {
  const t = useTranslations('seva')
  const router = useRouter()
  return (
    <StatusSheet tone="brand" icon={<Crown size={24} />} title={title ?? t('bt.gate.title')} body={body ?? t('bt.gate.sub')} onClose={onClose}>
      <div className="flex flex-col gap-3">
        {!noPass && <DayPassButton onDone={onClose} />}
        <Button type="button" size="lg" variant={noPass ? 'primary' : 'outline'} className="w-full" onClick={() => router.push('/membership')}>{t('bt.gate.subscribe')}</Button>
        <Button type="button" variant="ghost" className="w-full bg-ec-bg font-bold text-ec-ink60" onClick={onClose}>{t('bt.gate.notNow')}</Button>
      </div>
    </StatusSheet>
  )
}
