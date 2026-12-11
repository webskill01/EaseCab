'use client'

import { useTranslations } from 'next-intl'
import { useHelper } from './HelperProvider'
import { HelperAvatar } from './HelperAvatar'
import { supportHref, guardSupport } from '@/features/shell/components/SupportButton'

/**
 * Disha in the top bar (took Support's slot app-wide): replays the current screen's tour;
 * on a screen without one she opens Support instead, so help is one tap away everywhere.
 */
export function HelperButton() {
  const { hasTour, replay } = useHelper()
  const t = useTranslations('helper')
  const help = (e) => { guardSupport(e); if (!e.defaultPrevented) window.open(supportHref(), '_blank', 'noopener') } // closed hours → hours popup
  return (
    <button
      type="button"
      data-tour="helper-button"
      onClick={hasTour ? replay : help}
      aria-label={t(hasTour ? 'replay' : 'support')}
      className="shrink-0 rounded-full transition-transform active:scale-95"
    >
      <HelperAvatar size={34} />
    </button>
  )
}
