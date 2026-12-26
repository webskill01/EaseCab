'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useQueryClient } from '@tanstack/react-query'
import { Timer } from '@/components/ui/icons'
import { useMembership } from '../hooks/useMembership'
import { passChip, hoursMinutes, PASS_TONE } from '../lib/passChip'
import { PassRing } from './PassRing'
import { DayPassSheet } from './DayPassSheet'

const TICK_MS = 15000 // chip shows h:mm; the open sheet ticks every second

/** Re-render every `ms` with the current time. */
function useNow(ms) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

const BASE = 'relative flex h-[34px] shrink-0 items-center gap-1 rounded-[10px] pl-1 pr-2 text-[12.5px] font-extrabold tabular-nums transition-colors active:scale-[0.97] motion-reduce:active:scale-100'
const LIVE = Object.freeze({
  [PASS_TONE.CALM]: 'border-[1.5px] border-ec-blue/35 bg-ec-sky text-ec-blueInk',
  [PASS_TONE.LOW]: 'border-[1.5px] border-ec-warning/50 bg-ec-warnBg text-ec-amberTx',
  [PASS_TONE.LAST]: 'border-[1.5px] border-ec-danger/40 bg-ec-dangerBg text-ec-dangerTx',
})

/**
 * Top-bar 24 hours pass countdown (Phase 39): only while a pass runs. Tapping opens the pass sheet.
 */
export function DayPassChip() {
  const t = useTranslations('membership.passChip')
  const qc = useQueryClient()
  const { data } = useMembership()
  const [open, setOpen] = useState(false)
  const now = useNow(open ? 1000 : TICK_MS)
  const chip = passChip(data, now)
  const live = Boolean(chip)

  // The pass just ran out: refetch, so contact/post gates lock again without a reload.
  const wasLive = useRef(live)
  useEffect(() => {
    if (wasLive.current && !live) qc.invalidateQueries({ queryKey: ['membership'] })
    wasLive.current = live
  }, [live, qc])

  if (!chip) return null
  return (
    <>
      <button type="button" data-tour="pass-chip" onClick={() => setOpen(true)} aria-label={t('ariaLive', { time: hoursMinutes(chip.left) })} className={`ec-pass-chip ${BASE} ${LIVE[chip.tone]}`}>
        <PassRing frac={chip.frac} size={24} width={3} tone={chip.tone} className={chip.tone === PASS_TONE.LAST ? 'animate-ec-beat motion-reduce:animate-none' : ''}>
          <Timer size={11} />
        </PassRing>
        {hoursMinutes(chip.left)}
      </button>
      {open && <DayPassSheet chip={chip} until={data?.dayPassUntil} onClose={() => setOpen(false)} />}
    </>
  )
}
