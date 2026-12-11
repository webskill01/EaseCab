'use client'

import { useTranslations } from 'next-intl'
import { Plus } from '@/components/ui/icons'
import { useSetTools } from '../hooks/useVehicles'
import { formatPlate } from '../lib/papersView'

/** Saved vehicles that are off in this tool: one tap switches them on (no chassis again). */
export function OtherVehicles({ vehicles, tool }) {
  const t = useTranslations('seva.tools')
  const setTools = useSetTools()
  const off = vehicles.filter((v) => !v[tool === 'papers' ? 'papersOn' : 'challanOn'])
  if (!off.length) return null
  return (
    <div data-tour={`${tool}-others`} className="mt-4">
      <p className="mb-2 text-[12.5px] font-bold text-ec-ink60">{t('otherTitle')}</p>
      <div className="flex flex-wrap gap-2">
        {off.map((v) => (
          <button key={v.id} type="button" onClick={() => setTools.mutate({ id: v.id, [tool]: true })}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-ec-line bg-white px-3.5 text-[13.5px] font-extrabold text-ec-ink active:scale-95">
            <Plus size={16} className="text-ec-blue" />{formatPlate(v.regnNo)}
          </button>
        ))}
      </div>
    </div>
  )
}
