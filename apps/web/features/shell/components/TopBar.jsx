import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { SupportButton } from './SupportButton'
import { LanguageMenu } from './LanguageMenu'
import { HelperButton } from '@/features/helper/components/HelperButton'
import { DayPassChip } from '@/features/subscription/components/DayPassChip'

/**
 * App chrome (chrome.jsx TopBar): brand name + tagline · 24 h pass chip (never-paid drivers) · language pill · Support.
 * The name never truncates; when the chip is there the tagline gives way to it (`:has`).
 * Per the locked design there is NO logout here — logout lives on the Profile
 * screen (Step 21; the profile placeholder carries it for now). `locale` comes
 * from the server layout.
 */
export function TopBar({ locale }) {
  const t = useTranslations('common')
  return (
    <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-ec-line [&:has(.ec-pass-chip)_.ec-tagline]:hidden bg-white px-3.5 py-1.5">
      {/* Logo + two-line wordmark (~36px). No leading-none here: with truncate's overflow-hidden it
          clips the Hindi/Punjabi vowel signs that sit above the line. */}
      <Image src="/icons/icon-96.png" unoptimized alt="" width={36} height={36} priority className="h-9 w-9 shrink-0 rounded-[9px]" />
      {/* shrink-0: the row may squeeze the tagline (w-0 min-w-full = no say in the width), never the name */}
      <div className="flex min-h-9 shrink-0 flex-1 flex-col justify-center">
        <p className="whitespace-nowrap text-[18px] font-extrabold leading-[1.3] tracking-tight text-ec-ink">{t('appName')}</p>
        <p className="ec-tagline w-0 min-w-full truncate text-[11px] font-semibold leading-[1.4] text-ec-ink40">{t('tagline')}</p>
      </div>
      <DayPassChip />
      <LanguageMenu current={locale} />
      <SupportButton />
      <HelperButton />
    </header>
  )
}
