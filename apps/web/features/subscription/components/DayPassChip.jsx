'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useQueryClient } from '@tanstack/react-query'
import { Timer } from '@/components/ui/icons'
import { useMembership } from '../hooks/useMembership'
import { passChip, hoursMinutes, PASS_CHIP, PASS_TONE, PASS_HOURS } from '../lib/passChip'
import { PassRing, RING_ON_BLUE } from './PassRing'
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

function ChipFace({ chip, t }) {
  if (chip.kind === PASS_CHIP.LIVE) {
    return (
      <>
        <PassRing frac={chip.frac} size={24} width={3} tone={chip.tone} className={chip.tone === PASS_TONE.LAST ? 'animate-ec-beat motion-reduce:animate-none' : ''}>
          <Timer size={11} />
        </PassRing>
        {hoursMinutes(chip.left)}
      </>
    )
  }
  // Offer and ended faces carry no words: at 360 px the bar has ~80 px left beside the full
  // "EaseCab" name, and "24 ghante ₹49" / "Khatam" overflowed it. The sheet says it in words.
  if (chip.kind === PASS_CHIP.ENDED) {
    return (
      <>
        <PassRing frac={0} size={24} width={3}><Timer size={11} /></PassRing>0:00
        <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-ec-danger ring-2 ring-white" />
      </>
    )
  }
  return (
    <>
      <PassRing frac={1} size={24} width={3} tone={RING_ON_BLUE}>
        <span className="text-[9.5px] font-black leading-none">{PASS_HOURS}</span>
      </PassRing>
      {t('price')}
    </>
  )
}

/**
 * Top-bar 24 hours pass chip (Phase 39), never-paid drivers only: the ₹49 offer, then a live
 * countdown ring, then "Ended" for a day. Tapping opens the pass sheet. Members see nothing.
 */
export function DayPassChip() {
  const t = useTranslations('membership.passChip')
  const qc = useQueryClient()
  const { data } = useMembership()
  const [open, setOpen] = useState(false)
  const now = useNow(open ? 1000 : TICK_MS)
  const chip = passChip(data, now)
  const live = chip?.kind === PASS_CHIP.LIVE

  // The pass just ran out: refetch, so contact/post gates lock again without a reload.
  const wasLive = useRef(live)
  useEffect(() => {
    if (wasLive.current && !live) qc.invalidateQueries({ queryKey: ['membership'] })
    wasLive.current = live
  }, [live, qc])

  if (!chip) return null
  const look = live ? LIVE[chip.tone]
    : chip.kind === PASS_CHIP.ENDED ? 'border-[1.5px] border-ec-line bg-ec-bg text-ec-ink60'
      : 'overflow-hidden bg-ec-blue text-white shadow-ec-blue'
  const aria = live ? t('ariaLive', { time: hoursMinutes(chip.left) }) : chip.kind === PASS_CHIP.ENDED ? t('ariaEnded') : t('ariaOffer')

  return (
    <>
      <button type="button" data-tour="pass-chip" onClick={() => setOpen(true)} aria-label={aria} className={`ec-pass-chip ${BASE} ${look}`}>
        <ChipFace chip={chip} t={t} />
        {chip.kind === PASS_CHIP.OFFER && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 animate-ec-shine bg-[linear-gradient(105deg,transparent_35%,rgba(255,255,255,0.45)_50%,transparent_65%)] bg-[length:250%_100%] motion-reduce:hidden" />
        )}
      </button>
      {open && <DayPassSheet chip={chip} until={data?.dayPassUntil} onClose={() => setOpen(false)} />}
    </>
  )
}
