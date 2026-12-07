import { PASS_TONE } from '../lib/passChip'

/** White ring for the solid blue offer chip. */
export const RING_ON_BLUE = 'onBlue'

// Literal classes so Tailwind keeps them. Track = the empty part, arc = time still left.
const TRACK = Object.freeze({ [PASS_TONE.CALM]: 'stroke-ec-skyDeep', [PASS_TONE.LOW]: 'stroke-amber-200', [PASS_TONE.LAST]: 'stroke-red-200', [RING_ON_BLUE]: 'stroke-white/30' })
const ARC = Object.freeze({ [PASS_TONE.CALM]: 'stroke-ec-blue', [PASS_TONE.LOW]: 'stroke-ec-warning', [PASS_TONE.LAST]: 'stroke-ec-danger', [RING_ON_BLUE]: 'stroke-white' })

/**
 * Countdown ring: the arc drains clockwise as the 24 hours run out.
 * @param {{ frac: number, size: number, width: number, tone?: string, className?: string, children?: React.ReactNode }} props
 */
export function PassRing({ frac, size, width, tone = PASS_TONE.CALM, className = '', children }) {
  const r = (size - width) / 2
  const c = 2 * Math.PI * r
  const mid = size / 2
  return (
    <span className={`relative inline-flex shrink-0 ${className}`} style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx={mid} cy={mid} r={r} fill="none" strokeWidth={width} className={TRACK[tone]} />
        <circle
          cx={mid} cy={mid} r={r} fill="none" strokeWidth={width} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - frac)}
          className={`${ARC[tone]} transition-[stroke-dashoffset] duration-700 motion-reduce:transition-none`}
        />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center">{children}</span>
    </span>
  )
}
