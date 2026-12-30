'use client'

import { useRenewalDay } from '../hooks/useRenewalCalendar'
import { ListSkeleton, ErrorState } from '@/features/shell/components/QueryState'
import { PhoneLink } from '@/features/shell/components/PhoneLink'
import { UserLink } from '@/features/shell/components/UserLink'
import { pill } from '@/lib/ui'

const DAY_MS = 86400000
const IST = { timeZone: 'Asia/Kolkata' }
const isoDay = (iso) => new Date(iso).toLocaleDateString('en-CA', IST)
const shortDay = (iso) => new Date(iso).toLocaleDateString('en-IN', { ...IST, day: 'numeric', month: 'short' })

/** "3 days early" / "same day" / "2 days late", by IST calendar days. */
export function timing(endsAt, renewedAt) {
  const n = Math.round((Date.parse(isoDay(renewedAt)) - Date.parse(isoDay(endsAt))) / DAY_MS)
  if (n === 0) return 'same day'
  return `${Math.abs(n)} day${Math.abs(n) === 1 ? '' : 's'} ${n < 0 ? 'early' : 'late'}`
}

/** Drivers whose plan ends on `date`: the ones still to renew first. */
export function RenewalDayList({ date, title }) {
  const { data: drivers, isLoading, isError } = useRenewalDay(date)
  const renewed = drivers?.filter((d) => d.renewedAt).length ?? 0

  return (
    <div className="mt-5 border-t border-ec-line pt-4">
      <h3 className="font-semibold text-ec-ink">
        {title}
        {drivers && <span className="text-sm font-normal text-ec-ink60"> · {drivers.length} due, {renewed} renewed, {drivers.length - renewed} not yet</span>}
      </h3>
      {isLoading && <div className="mt-3"><ListSkeleton /></div>}
      {isError && <div className="mt-3"><ErrorState message="Failed to load this day." /></div>}
      {drivers?.length === 0 && <p className="mt-2 text-sm text-ec-ink60">No plans end on this day.</p>}
      {drivers?.length > 0 && (
        <ul className="mt-2 max-h-96 divide-y divide-ec-line overflow-y-auto">
          {drivers.map((d) => (
            <li key={`${d.member.id}-${d.endsAt}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium text-ec-ink"><UserLink id={d.member.id}>{d.member.name || 'Driver'}</UserLink></p>
                <PhoneLink phone={d.member.phone} className="text-xs text-ec-ink60" />
              </div>
              {d.renewedAt
                ? <span className={pill({ tone: 'green' })}>Renewed {shortDay(d.renewedAt)} · {timing(d.endsAt, d.renewedAt)}</span>
                : <span className={pill({ tone: 'amber' })}>Not yet</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
