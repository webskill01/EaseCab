import Image from 'next/image'
import { pill } from '@/lib/ui'
import { fmtDate } from '@/features/users/lib/plan'

const CHECK = Object.freeze({
  never: ['Not checked', 'slate'], queued: ['Checking', 'blue'], failed: ['Check failing', 'red'], ok: ['Checked', 'green'],
})
const rupees = (n) => (n === null || n === undefined ? '₹—' : `₹${Number(n).toLocaleString('en-IN')}`)

/** Clickable image thumbnail; opens the full picture in a new tab. */
export function Thumb({ src, label }) {
  return (
    <a href={src} target="_blank" rel="noopener noreferrer" title={label} className="relative block h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-ec-line bg-ec-bg">
      <Image src={src} alt={label} fill sizes="80px" unoptimized className="object-cover" />
    </a>
  )
}

function ChallanRow({ c }) {
  return (
    <li className="flex flex-col gap-2 px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-mono text-xs text-ec-ink60">{c.challanNo} · {fmtDate(c.issuedOn)}</span>
        <span className="flex items-center gap-2">
          <span className="font-semibold text-ec-ink">{rupees(c.amount)}</span>
          <span className={pill({ tone: c.pending ? 'red' : 'green' })}>{c.status}</span>
        </span>
      </div>
      {(c.offence || c.location) && <p className="text-xs text-ec-ink60">{[c.offence, c.location].filter(Boolean).join(' · ')}</p>}
      {c.photos.length > 0 && (
        <div className="flex flex-wrap gap-2">{c.photos.map((src, i) => <Thumb key={src} src={src} label={`Challan ${c.challanNo} photo ${i + 1}`} />)}</div>
      )}
    </li>
  )
}

/** Each saved vehicle with its challans (newest first) and the challan photos. */
export function UserVehicles({ vehicles }) {
  if (!vehicles.length) return <p className="text-sm text-ec-ink60">No saved vehicles.</p>
  return (
    <div className="space-y-3">
      {vehicles.map((v) => {
        const [label, tone] = CHECK[v.checkStatus] ?? [v.checkStatus, 'slate']
        const pending = v.challans.filter((c) => c.pending)
        return (
          <div key={v.regnNo} className="rounded-lg border border-ec-line">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="rounded-md border border-ec-ink px-2 py-0.5 font-mono text-sm font-bold tracking-wider text-ec-ink">{v.regnNo}</span>
              {v.challanOn ? <span className={pill({ tone })}>{label}{v.checkedAt ? ` ${fmtDate(v.checkedAt)}` : ''}</span> : <span className={pill({ tone: 'slate' })}>Challan off</span>}
              {pending.length > 0 && <span className={pill({ tone: 'red' })}>{pending.length} pending · {rupees(pending.reduce((s, c) => s + (c.amount || 0), 0))}</span>}
            </div>
            {v.challans.length > 0
              ? <ul className="divide-y divide-ec-line border-t border-ec-line">{v.challans.map((c) => <ChallanRow key={c.challanNo} c={c} />)}</ul>
              : <p className="border-t border-ec-line px-3 py-2 text-xs text-ec-ink60">No challans found.</p>}
          </div>
        )
      })}
    </div>
  )
}
