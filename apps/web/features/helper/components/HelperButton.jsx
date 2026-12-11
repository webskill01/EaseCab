'use client'

import { useTranslations } from 'next-intl'
import { useHelper } from './HelperProvider'
import { HelperAvatar } from './HelperAvatar'

/** Disha in the top bar: replays the current screen's tour. Hidden on screens without one. */
export function HelperButton() {
  const { hasTour, replay } = useHelper()
  const t = useTranslations('helper')
  if (!hasTour) return null
  return (
    <button
      type="button"
      data-tour="helper-button"
      onClick={replay}
      aria-label={t('replay')}
      className="shrink-0 rounded-full transition-transform active:scale-95"
    >
      <HelperAvatar size={34} />
    </button>
  )
}
