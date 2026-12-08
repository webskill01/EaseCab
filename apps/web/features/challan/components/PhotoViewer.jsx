'use client'

import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { X } from '@/components/ui/icons'

/** Full-screen photos, swipe between them (CSS scroll-snap), opens at `start`. */
export function PhotoViewer({ photos, start, onClose }) {
  const t = useTranslations('seva.challan')
  const strip = useRef(null)
  useEffect(() => { strip.current?.scrollTo({ left: start * strip.current.clientWidth }) }, [start])
  return (
    <div role="dialog" aria-modal="true" aria-label={t('photos')} className="fixed inset-0 z-50 bg-black">
      <div ref={strip} className="flex h-full snap-x snap-mandatory overflow-x-auto">
        {photos.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- presigned R2 URL
          <img key={src} src={src} alt={t('photoAlt', { n: i + 1 })} className="ph-no-capture h-full w-full shrink-0 snap-center object-contain" />
        ))}
      </div>
      <button type="button" onClick={onClose} aria-label={t('close')} className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white"><X size={22} /></button>
    </div>
  )
}
