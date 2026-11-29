'use client'

import { useRenewalSummary } from '../hooks/useRenewalSummary'
import { ListSkeleton, ErrorState } from '@/features/shell/components/QueryState'
import { cn } from '@/lib/utils'

const num = (n) => n.toLocaleString('en-IN')
const pctText = (v) => (v === null ? '—' : `${v}%`)

function Stat({ label, value, note, tone }) {
  return (
    <div className="rounded-ec-card border border-ec-line bg-white p-4 shadow-ec-card">
      <div className="text-xs font-medium text-ec-ink60">{label}</div>
      <div className={cn('mt-1 text-2xl font-semibold tabular-nums', tone ?? 'text-ec-ink')}>{value}</div>
      <div className="mt-1 text-xs text-ec-ink60">{note}</div>
    </div>
  )
}

/** Renewal rate, churn and where every paid driver stands, in plain words. */
export function RenewalSummary() {
  const { data: s, isLoading, isError } = useRenewalSummary()
  if (isLoading) return <ListSkeleton />
  if (isError || !s) return <ErrorState message="Failed to load the renewal summary." />

  const { drivers, plans, graceDays } = s
  const renewals = s.timing.reduce((a, t) => a + t.count, 0)
  const maxTiming = Math.max(1, ...s.timing.map((t) => t.count))

  return (
    <section className="mb-6 space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Renewal rate" value={pctText(s.renewalRate)} tone="text-emerald-700"
          note={`${num(plans.renewed)} of ${num(plans.settled)} plans that ended ${graceDays}+ days ago were paid again`} />
        <Stat label="Churn" value={pctText(s.churnRate)} tone="text-rose-700"
          note={`${num(plans.left)} of ${num(plans.settled)} never paid again`} />
        <Stat label="Still deciding" value={num(drivers.deciding)} tone="text-amber-700"
          note={`Ran out in the last ${graceDays} days, may still renew (not counted as churn yet)`} />
        <Stat label="Renewals so far" value={num(renewals)} note="Payments after a driver's first one" />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-ec-card border border-ec-line bg-white p-4 shadow-ec-card">
          <h2 className="font-semibold text-ec-ink">Where every paid driver is now</h2>
          <p className="text-sm text-ec-ink60">{num(drivers.paid)} drivers have paid at least once</p>
          <dl className="mt-3 divide-y divide-ec-line text-sm">
            {[
              ['Running', drivers.running, 'Paid plan has time left', 'text-emerald-700'],
              ['Still deciding', drivers.deciding, `Ran out in the last ${graceDays} days`, 'text-amber-700'],
              ['Left', drivers.left, `Ran out over ${graceDays} days ago, didn't pay again`, 'text-rose-700'],
            ].map(([label, n, hint, tone]) => (
              <div key={label} className="flex items-baseline justify-between gap-3 py-2">
                <dt><span className="font-medium text-ec-ink">{label}</span> <span className="text-xs text-ec-ink60">· {hint}</span></dt>
                <dd className={cn('font-semibold tabular-nums', tone)}>{num(n)}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="rounded-ec-card border border-ec-line bg-white p-4 shadow-ec-card">
          <h2 className="font-semibold text-ec-ink">When drivers renew</h2>
          <p className="text-sm text-ec-ink60">How long after the plan ran out the {num(renewals)} renewals were paid</p>
          <ul className="mt-3 space-y-2 text-sm">
            {s.timing.map((t) => (
              <li key={t.key} className="grid grid-cols-[9.5rem_1fr_2.5rem] items-center gap-2">
                <span className="text-ec-ink60">{t.label}</span>
                <span className="h-2 rounded-full bg-slate-100">
                  <span className="block h-2 rounded-full bg-sky-500" style={{ width: `${(t.count / maxTiming) * 100}%` }} />
                </span>
                <span className="text-right font-medium tabular-nums text-ec-ink">{num(t.count)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
