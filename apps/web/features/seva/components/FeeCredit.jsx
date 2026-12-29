import { useTranslations } from 'next-intl'
import { Verified } from '@/components/ui/icons'

/** Top of the Border Tax page while a paid service charge is unspent (filing refused, failed or cancelled): the money is safe. */
export function FeeCredit() {
  const t = useTranslations('seva')
  return (
    <section role="status" className="mb-3 flex items-center gap-3 rounded-ec-card border border-ec-success/30 bg-ec-successBg px-4 py-3">
      <span className="shrink-0 text-ec-successTx"><Verified /></span>
      <div className="min-w-0">
        <p className="text-[15px] font-extrabold text-ec-successTx">{t('bt.credit.t')}</p>
        <p className="text-[13px] font-medium leading-snug text-ec-ink60">{t('bt.credit.s')}</p>
      </div>
    </section>
  )
}
