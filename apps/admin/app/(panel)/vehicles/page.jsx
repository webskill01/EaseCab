'use client'

import { Car } from 'lucide-react'
import { useVehicles } from '@/features/vehicles/hooks/useVehicles'
import { PageHeader } from '@/features/shell/components/PageHeader'
import { QueryState } from '@/features/shell/components/QueryState'
import { Pagination } from '@/features/shell/components/Pagination'
import { ListFilters } from '@/features/shell/components/ListFilters'
import { Avatar } from '@/features/shell/components/Avatar'
import { PhoneLink } from '@/features/shell/components/PhoneLink'
import { UserLink } from '@/features/shell/components/UserLink'
import { pill } from '@/lib/ui'

const DOCS = [['ins', 'Insurance'], ['fit', 'Fitness'], ['puc', 'PUC'], ['tax', 'Road tax'], ['pmt', 'Permit']]
const DOC_TONE = Object.freeze({ red: 'red', amber: 'amber', green: 'green', unknown: 'slate' })
const LOOKUP = Object.freeze({
  ok: ['Dates found', 'green'], partial: ['Partly found', 'amber'], pending: ['Fetching', 'blue'],
  failed: ['Lookup failing', 'red'], not_found: ['Not on Vahan', 'red'],
})

const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' }) : '—')

function Stat({ label, value }) {
  return (
    <div className="rounded-ec-card border border-ec-line bg-white px-4 py-3 shadow-ec-card">
      <p className="text-xs text-ec-ink60">{label}</p>
      <p className="mt-1 text-xl font-semibold text-ec-ink">{value ?? '—'}</p>
    </div>
  )
}

function Paper({ label, doc }) {
  const left = doc?.daysLeft
  const note = left === null || left === undefined ? '' : left < 0 ? ` · expired ${-left}d ago` : ` · ${left}d left`
  return <span className={pill({ tone: DOC_TONE[doc?.tone ?? 'unknown'] })}>{label}: {day(doc?.validUpto)}{note}</span>
}

function Row({ x }) {
  const v = x.vehicle
  const [lookupLabel, lookupTone] = LOOKUP[v.lookupStatus] ?? [v.lookupStatus, 'slate']
  const byType = Object.fromEntries(v.documents.map((d) => [d.type, d]))
  return (
    <li className="flex flex-col gap-2.5 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={x.user.name} src={x.user.avatarUrl} />
          <div className="min-w-0">
            <p className="font-medium text-ec-ink"><UserLink id={x.user.id}>{x.user.name || 'No name'}</UserLink> <PhoneLink phone={x.user.phone} className="text-ec-ink60" /></p>
            <p className="mt-0.5 text-xs text-ec-ink60">{x.user.baseCity || 'No city'} · added {day(x.addedAt)} · {x.alertsOn} alert{x.alertsOn === 1 ? '' : 's'} on</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className={pill({ tone: x.user.member ? 'green' : 'slate' })}>{x.user.member ? 'Member' : 'Free'}</span>
          <span className={pill({ tone: lookupTone })}>{lookupLabel}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md border border-ec-ink bg-white px-2 py-0.5 font-mono text-sm font-bold tracking-wider text-ec-ink">{v.regnNo}</span>
        <span className="text-xs text-ec-ink60">{v.category || 'Category —'} · registered {day(v.regnDate)} · last checked {v.lastLookupAt ? day(v.lastLookupAt) : 'never'}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">{DOCS.map(([k, label]) => <Paper key={k} label={label} doc={byType[k]} />)}</div>
    </li>
  )
}

export default function VehiclesPage() {
  const r = useVehicles()
  const s = r.summary
  return (
    <div>
      <PageHeader icon={Car} title="Vehicles" description="Vehicles drivers saved under Seva → Papers: paper dates from the govt Vahan record and the account that saved each one. Free drivers can save 2, members 5." />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Saved (driver × vehicle)" value={s?.links} />
        <Stat label="Unique vehicles" value={s?.vehicles} />
        <Stat label="Drivers" value={s?.drivers} />
        <Stat label="With a paper due in 30 days" value={s?.due} />
      </div>
      <ListFilters q={r.q} onSearch={r.setQ} placeholder="Search regn no, driver or phone" rows={[]} />
      <QueryState
        isLoading={r.isLoading}
        isError={r.isError}
        isEmpty={r.items.length === 0}
        emptyMessage={r.q ? 'No vehicles match this search.' : 'No vehicles saved yet'}
        errorMessage="Failed to load vehicles."
        emptyHint="When a driver adds a vehicle under Seva → Papers, it shows up here."
      >
        <ul className="divide-y divide-ec-line overflow-hidden rounded-ec-card border border-ec-line bg-white shadow-ec-card">
          {r.items.map((x) => <Row key={x.id} x={x} />)}
        </ul>
      </QueryState>
      <Pagination page={r.page} total={r.total} limit={r.limit} onChange={r.setPage} />
    </div>
  )
}
