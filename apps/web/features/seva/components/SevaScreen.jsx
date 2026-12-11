'use client'

import { useTranslations } from 'next-intl'
import { Road, Whatsapp, Gift, GasStation, CalendarCheck, Receipt } from '@/components/ui/icons'
import { WaGroupSheet } from './WaGroupSheet'
import { SevaGateSheet } from './SevaGateSheet'
import { useDueCount } from '@/features/papers/hooks/useVehicles'
import { useSevaActions } from '../hooks/useSevaActions'

/**
 * Driver Seva — driver services as square tiles in sections (CabsWale-style tiles); members-only like the feed strip.
 * [sectionKey, [[tileKey, Icon, action (useSevaActions key) | null, badgeKey], ...]]
 */
const SECTIONS = [
  ['services', [['borderTax', Road, 'openBorderTax', 'free'], ['waGroup', Whatsapp, 'openWaGroup', 'new'], ['refer', Gift, 'openRefer', 'new'], ['fuel', GasStation, 'openFuel', 'new'], ['papers', CalendarCheck, 'openPapers', 'new'], ['challan', Receipt, 'openChallan', 'new']]],
]

// Disha's Seva tour rings each tile (data-tour = seva-<key>, lower-case).
function Tile({ label, badge, danger, Icon, onClick, tour }) {
  const live = Boolean(onClick)
  const badgeTone = danger ? 'bg-ec-dangerBg text-ec-dangerTx' : live ? 'bg-ec-successBg text-ec-successTx' : 'bg-ec-line text-ec-ink60'
  return (
    <button
      type="button"
      disabled={!live}
      onClick={onClick}
      data-tour={tour}
      className="relative flex aspect-square flex-col items-center justify-center gap-2.5 rounded-2xl border border-ec-line bg-white p-2 shadow-ec-card transition-transform active:scale-[0.97] disabled:shadow-none"
    >
      {badge && (
        <span className={`absolute right-1.5 top-1.5 max-w-[calc(100%-12px)] truncate rounded-ec-chip px-1.5 py-[1px] text-[9.5px] font-extrabold uppercase tracking-wide ${badgeTone}`}>
          {badge}
        </span>
      )}
      <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${live ? 'bg-ec-sky text-ec-blue' : 'bg-ec-bg text-ec-ink40'}`}>
        <Icon size={26} />
      </span>
      <span className={`px-1 text-center text-[12.5px] font-bold leading-tight ${live ? 'text-ec-ink' : 'text-ec-ink40'}`}>{label}</span>
    </button>
  )
}

export function SevaScreen() {
  const t = useTranslations('seva')
  const tm = useTranslations('membership')
  const seva = useSevaActions()
  const due = useDueCount()
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-ec-bg px-4 pb-6 pt-2.5">
      <h1 className="text-[20px] font-extrabold tracking-tight text-ec-ink">{t('title')}</h1>
      <p className="mt-0.5 text-[13px] font-medium text-ec-ink60">{t('sub')}</p>
      {SECTIONS.map(([section, tiles]) => (
        <section key={section} className="mt-5">
          <h2 className="mb-2.5 text-[15px] font-extrabold tracking-tight text-ec-ink">{t(`sections.${section}`)}</h2>
          <div className="grid grid-cols-3 gap-3">
            {tiles.map(([key, Icon, href, badge], i) => {
              const hot = key === 'papers' && due > 0 // red "N DUE" replaces the NEW tag
              const tag = key === 'borderTax' ? seva.borderTaxTag : badge // members: Free; others: Open (₹25 per filing inside)
              return <Tile key={`${key}-${i}`} tour={`seva-${key.toLowerCase()}`} Icon={Icon} label={t(`tiles.${key}`)} badge={hot ? t('tiles.due', { count: due }) : tag ? t(`tiles.${tag}`) : null} danger={hot} onClick={href ? seva[href] : undefined} />
            })}
          </div>
        </section>
      ))}
      {seva.sheet === 'wa' && <WaGroupSheet onClose={seva.close} />}
      {seva.sheet === 'gate' && <SevaGateSheet onClose={seva.close} />}
      {seva.sheet === 'waGate' && <SevaGateSheet noPass title={tm('dayPass.waOnlyTitle')} body={tm('dayPass.waOnlyBody')} onClose={seva.close} />}
    </div>
  )
}
