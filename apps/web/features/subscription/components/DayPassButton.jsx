'use client'

import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Timer } from '@/components/ui/icons'
import { useCheckout } from '../hooks/useCheckout'
import { DAY_PASS_ID } from '../lib/plans'

/**
 * ₹49 / 24-hour day pass checkout (non-members only; the API answers 409 for a member).
 * useCheckout refreshes ['membership'] on success, so gates watching it unlock by themselves;
 * `onDone` is for callers that must act right away (e.g. re-fire the contact reveal).
 * @param {{ onDone?: () => void, className?: string, label?: string, variant?: string }} props label/variant: the pass sheet's quieter "+24 hours more".
 */
export function DayPassButton({ onDone, className = '', label, variant = 'primary' }) {
  const t = useTranslations('membership')
  const checkout = useCheckout()
  const buy = async () => {
    if ((await checkout.start(DAY_PASS_ID)) && onDone) onDone()
  }

  return (
    <div className={className}>
      <Button type="button" size="lg" variant={variant} className="w-full" disabled={checkout.checkingOut} onClick={buy}>
        {!label && <Timer size={18} />}
        {checkout.checkingOut ? t('cta.processing') : label || t('dayPass.cta')}
      </Button>
      {checkout.errorKey && <p className="mt-1.5 text-center text-[12.5px] font-semibold text-ec-danger">{t('error.checkout')}</p>}
      {checkout.pending && <p className="mt-1.5 text-center text-[12.5px] font-semibold text-ec-ink60">{t('dayPass.pending')}</p>}
    </div>
  )
}
