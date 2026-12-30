'use client'

import { RefreshCw } from 'lucide-react'
import { useRenewals } from '@/features/renewals/hooks/useRenewals'
import { PageHeader } from '@/features/shell/components/PageHeader'
import { QueryState } from '@/features/shell/components/QueryState'
import { Pagination } from '@/features/shell/components/Pagination'
import { Avatar } from '@/features/shell/components/Avatar'
import { PhoneLink } from '@/features/shell/components/PhoneLink'
import { UserLink } from '@/features/shell/components/UserLink'
import { pill } from '@/lib/ui'
import { MonthlyTable } from '@/features/trackRecord/components/MonthlyTable'
import { RenewalSummary } from '@/features/renewals/components/RenewalSummary'
import { RenewalCalendar } from '@/features/renewals/components/RenewalCalendar'
import { ListFilters } from '@/features/shell/components/ListFilters'

const NTHS = [
  { id: 'all', label: 'All' },
  { id: '2', label: '2nd' },
  { id: '3', label: '3rd' },
  { id: '4plus', label: '4th or more' },
]
const SORTS = [
  { id: 'newest', label: 'Newest' },
  { id: 'oldest', label: 'Oldest' },
  { id: 'amount', label: 'Biggest amount' },
  { id: 'nth', label: 'Most renewals' },
]

const when = (iso) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
const inr = (paise) => `₹${(paise / 100).toLocaleString('en-IN')}`
/** 2 → "2nd", 11 → "11th", 23 → "23rd". */
function ordinal(n) {
  const teen = n % 100 >= 11 && n % 100 <= 13
  const suffix = teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th')
  return `${n}${suffix}`
}

export default function RenewalsPage() {
  const r = useRenewals()

  return (
    <div>
      <PageHeader
        icon={RefreshCw}
        title="Renewals"
        description="Who renewed, who left and who is still deciding, from app payments since launch. Test accounts and free members are left out. The list at the bottom shows every renewal payment, newest first."
        actions={<span className={pill({ tone: 'blue' })}>{r.total} renewals</span>}
      />

      <RenewalCalendar />

      <RenewalSummary />

      <MonthlyTable />

      <ListFilters
        q={r.filters.q}
        onSearch={r.set('q')}
        rows={[
          { label: 'Payment', options: NTHS, value: r.filters.nth, onChange: r.set('nth') },
          { label: 'Sort', options: SORTS, value: r.filters.sort, onChange: r.set('sort') },
        ]}
      />

      <QueryState
        isLoading={r.isLoading}
        isError={r.isError}
        isEmpty={r.items.length === 0}
        emptyMessage={r.filters.q || r.filters.nth !== 'all' ? 'No renewals match' : 'No renewals yet'}
        errorMessage="Failed to load renewals."
        emptyHint={r.filters.q || r.filters.nth !== 'all' ? 'Try another search or filter.' : 'When a driver pays a second time, it shows up here.'}
      >
        <ul className="divide-y divide-ec-line overflow-hidden rounded-ec-card border border-ec-line bg-white shadow-ec-card">
          {r.items.map((p) => (
            <li key={p.id} className="flex flex-col gap-2 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={p.member.name} />
                <div className="min-w-0">
                  <p className="truncate font-medium text-ec-ink"><UserLink id={p.member.id}>{p.member.name || 'Driver'}</UserLink></p>
                  <PhoneLink phone={p.member.phone} className="text-xs text-ec-ink60" />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <span className="font-medium tabular-nums text-ec-ink">{inr(p.amount)}</span>
                {p.months && <span className={pill({ tone: 'slate' })}>{p.months} mo</span>}
                <span className={pill({ tone: 'green' })}>{ordinal(p.nth)} payment</span>
                <span className="text-xs text-ec-ink60">{when(p.paidAt)}</span>
              </div>
            </li>
          ))}
        </ul>
      </QueryState>

      <Pagination page={r.page} total={r.total} limit={r.limit} onChange={r.setPage} />
    </div>
  )
}
