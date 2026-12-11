'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { HelperAvatar } from './HelperAvatar'
import { audioSrc, TOUR_STEP_EVENT } from '../lib/tours'

const PAD = 6 // glow ring breathing room around the target
const GAP = 12 // target ↔ bubble
const BUBBLE_H = 190 // rough bubble height, to pick above vs below
const SETTLE_MS = 250 // target box unchanged this long = scrolling/layout done
const AFTER_CLIP_MS = 700 // pause after Disha finishes a line before the next step
const MOUTH_MS = 110
const MOUTH_SHAPES = [0, 0.45, 0.8, 1, 0.6]
const BLINK_EVERY_MS = 3200
const BLINK_MS = 140

/** Mouth flaps while the clip plays; still smile otherwise. */
function useMouth(talking) {
  const [open, setOpen] = useState(0)
  useEffect(() => {
    if (!talking) return undefined
    const id = setInterval(() => setOpen(MOUTH_SHAPES[Math.floor(Math.random() * MOUTH_SHAPES.length)]), MOUTH_MS)
    return () => clearInterval(id)
  }, [talking])
  return talking ? open : 0
}

function useBlink() {
  const [blink, setBlink] = useState(0)
  useEffect(() => {
    let off
    const id = setInterval(() => { setBlink(1); off = setTimeout(() => setBlink(0), BLINK_MS) }, BLINK_EVERY_MS)
    return () => { clearInterval(id); clearTimeout(off) }
  }, [])
  return blink
}

/**
 * Find + scroll to the step's target and track its box every frame: smooth scroll, sheets
 * sliding and late content (fees, banners) all move it. The bubble shows once the box has
 * held still for SETTLE_MS; the ring keeps following after that. Missing target skips.
 */
function useTargetRect(step, onNext) {
  const [rect, setRect] = useState(null)
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    if (!step.target) return undefined
    const el = document.querySelector(`[data-tour="${step.target}"]`)
    if (!el) { onNext(); return undefined }
    window.dispatchEvent(new CustomEvent(TOUR_STEP_EVENT, { detail: step.target })) // lets a screen open a folded sheet first
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 8 // round button → round ring
    let last = ''
    let stillSince = performance.now()
    let frame
    const tick = (now) => {
      const box = el.getBoundingClientRect()
      const sig = [box.top, box.left, box.width, box.height].map(Math.round).join()
      if (sig !== last) { last = sig; stillSince = now; setRect({ box, radius }) }
      else if (now - stillSince > SETTLE_MS) setSettled(true)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [step]) // eslint-disable-line react-hooks/exhaustive-deps -- one lookup per step (overlay is keyed by step)
  return settled ? rect : null
}

/** Plays the step's clip once shown; auto-advances when it ends. No clip / autoplay blocked → waits for Next. */
function useVoice({ ready, src, onNext }) {
  const [talking, setTalking] = useState(false)
  useEffect(() => {
    if (!ready) return undefined
    const audio = new Audio(src)
    let advance
    audio.onplaying = () => setTalking(true)
    audio.onpause = () => setTalking(false)
    audio.onerror = () => setTalking(false)
    audio.onended = () => { setTalking(false); advance = setTimeout(onNext, AFTER_CLIP_MS) }
    audio.play().catch(() => setTalking(false))
    return () => { clearTimeout(advance); audio.onpause = null; audio.pause() }
  }, [ready]) // eslint-disable-line react-hooks/exhaustive-deps -- play once per step
  return talking
}

/** Ring box around the target: PAD all round, `padTop` overrides the top edge. */
function ringStyle({ box, radius }, padTop = PAD) {
  return { top: box.top - padTop, left: box.left - PAD, width: box.width + 2 * PAD, height: box.height + PAD + padTop, borderRadius: radius + PAD }
}

function bubblePosition(ring) {
  if (!ring) return { bottom: 96 } // intro: low on screen, thumb reach
  const bottom = ring.top + ring.height
  if (bottom + GAP + BUBBLE_H < window.innerHeight) return { top: bottom + GAP }
  return { bottom: window.innerHeight - ring.top + GAP }
}

/**
 * One tour step: dims the screen, rings the target with a pulsing glow, and shows Disha's
 * bubble (talking avatar + line + Skip / Next). Taps outside the bubble are blocked.
 */
export function TourOverlay({ screen, step, index, total, onNext, onSkip }) {
  const t = useTranslations('helper')
  const rect = useTargetRect(step, onNext)
  const ready = !step.target || rect !== null
  const ring = rect && ringStyle(rect, step.padTop)
  const talking = useVoice({ ready, src: audioSrc(screen, step.id), onNext })
  const mouth = useMouth(talking)
  const blink = useBlink()
  const last = index + 1 === total

  return (
    <div role="dialog" aria-modal="true" aria-label={t('name')} className="fixed inset-0 z-[70]">
      {ring ? (
        <>
          <div
            className="pointer-events-none fixed transition-all duration-300"
            style={{ ...ring, boxShadow: '0 0 0 9999px rgba(15,23,42,0.62)' }}
          />
          <div
            className="pointer-events-none fixed animate-ec-glow motion-reduce:animate-none"
            style={ring}
          />
        </>
      ) : (
        <div className="absolute inset-0 bg-[rgba(15,23,42,0.62)] animate-ec-fade" />
      )}

      {ready && (
        <div className="fixed inset-x-3 animate-ec-fade rounded-2xl bg-white p-3.5 shadow-[0_12px_40px_rgba(15,23,42,0.28)]" style={bubblePosition(ring)}>
          <div className="flex gap-3">
            <div className="shrink-0">
              <HelperAvatar size={56} mouthOpen={mouth} blink={blink} waveDeg={index === 0 ? -10 : undefined} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-extrabold uppercase tracking-wide text-ec-blue">{t('name')}</p>
              <p className="mt-0.5 text-[15px] font-semibold leading-snug text-ec-ink">{t(`${screen}.${step.id}`)}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span className="text-[12px] font-bold text-ec-ink40">{t('progress', { n: index + 1, total })}</span>
            <button type="button" onClick={onSkip} className="ml-auto h-10 rounded-xl px-3 text-[14px] font-bold text-ec-ink60">
              {t('skip')}
            </button>
            <button type="button" onClick={onNext} className="h-10 rounded-xl bg-ec-blue px-5 text-[14px] font-extrabold text-white active:scale-95">
              {last ? t('done') : t('next')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
