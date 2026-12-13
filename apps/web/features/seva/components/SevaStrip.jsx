'use client'

import { useTranslations } from 'next-intl'
import { Road, Whatsapp, Gift, GasStation, CalendarCheck, Receipt } from '@/components/ui/icons'
import { useDueCount } from '@/features/papers/hooks/useVehicles'
import { WaGroupSheet } from './WaGroupSheet'
import { SevaGateSheet } from './SevaGateSheet'
import { useSevaActions } from '../hooks/useSevaActions'

// [tileKey, Icon, useSevaActions key, gradient, badgeKey | null]
const ACTIONS = Object.freeze([
  ['borderTax', Road, 'openBorderTax', 'from-ec-blue to-ec-blueInk', 'free'],
  ['fuel', GasStation, 'openFuel', 'from-[#F59E0B] to-[#EA580C]', null],
  ['papers', CalendarCheck, 'openPapers', 'from-[#0EA5E9] to-[#0369A1]', null],
  ['challan', Receipt, 'openChallan', 'from-[#EF4444] to-[#B91C1C]', null],
  ['waGroup', Whatsapp, 'openWaGroup', 'from-ec-wa to-[#128C7E]', null],
  ['refer', Gift, 'openRefer', 'from-[#8B5CF6] to-[#6D28D9]', null],
])
// Strip-only labels with a line break (RC / Details), so each word gets the full 1/6 width
const STRIP_LABEL = Object.freeze({ waGroup: 'waShort', papers: 'papersShort' })
const BADGE_TONE = Object.freeze({ fee: 'bg-ec-successBg text-ec-successTx', free: 'bg-ec-successBg text-ec-successTx', due: 'bg-ec-danger text-white' })

/** Launcher-style action: coloured icon tile with an optional corner tag, 2-line label under it (WhatsApp alone bleeds into the 4px gap so it fits at 360px). */
function Action({ onClick, Icon, label, tone, badge, badgeKey, wide }) {
  return (
    <button type="button" onClick={onClick}
      className="group flex min-w-0 flex-col items-center gap-1.5 rounded-xl pb-0.5 pt-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ec-blue">
      <span className={`relative flex h-11 w-11 items-center justify-center rounded-[15px] bg-gradient-to-br text-white shadow-ec-card transition-transform duration-150 group-active:scale-[0.92] motion-reduce:transition-none ${tone}`}>
        <Icon size={22} />
        {badge && (
          <span className={`absolute -right-2.5 -top-1.5 rounded-full px-1.5 text-[9px] font-extrabold uppercase leading-4 tracking-wide ring-2 ring-ec-bg ${BADGE_TONE[badgeKey]}`}>{badge}</span>
        )}
      </span>
      <span className={`${wide ? '-mx-1 w-[calc(100%+0.5rem)]' : 'w-full'} whitespace-pre-line text-center text-[10.5px] font-bold leading-[1.2] tracking-[-0.02em] text-ec-ink`}>{label}</span>
    </button>
  )
}

/**
 * Feed's Seva row (between the filter row and the Rides tabs): a "Seva" heading over all
 * six live services in one 6-column grid, so every one is on screen without swiping.
 * Papers shows a red "N DUE" tag when papers need action.
 * The same services are tiles on the Seva tab.
 */
export function SevaStrip() {
  const t = useTranslations('seva')
  const tm = useTranslations('membership')
  const seva = useSevaActions()
  const due = useDueCount()
  return (
    <div data-tour="feed-seva" className="bg-ec-bg px-4 pt-1.5">
      <h2 className="text-[13px] font-extrabold tracking-tight text-ec-ink">{t('title')}</h2>
      <div className="mt-1.5 grid grid-cols-6 gap-1">
        {ACTIONS.map(([key, Icon, action, tone, tag]) => {
          const badgeKey = key === 'papers' && due > 0 ? 'due' : key === 'borderTax' ? seva.borderTaxTag : tag
          const badge = badgeKey === 'due' ? t('tiles.due', { count: due }) : badgeKey ? t(`tiles.${badgeKey}`) : null
          return <Action key={key} onClick={seva[action]} Icon={Icon} label={t(`tiles.${STRIP_LABEL[key] ?? key}`)} tone={tone} badgeKey={badgeKey} badge={badge} wide={key === 'waGroup'} />
        })}
      </div>
      {seva.sheet === 'wa' && <WaGroupSheet onClose={seva.close} />}
      {seva.sheet === 'gate' && <SevaGateSheet onClose={seva.close} />}
      {seva.sheet === 'waGate' && <SevaGateSheet noPass title={tm('dayPass.waOnlyTitle')} body={tm('dayPass.waOnlyBody')} onClose={seva.close} />}
    </div>
  )
}
