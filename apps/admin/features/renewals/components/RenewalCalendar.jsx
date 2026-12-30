'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useRenewalCalendar } from '../hooks/useRenewalCalendar'
import { RenewalDayList } from './RenewalDayList'
import { ListSkeleton, ErrorState } from '@/features/shell/components/QueryState'
import { button, card } from '@/lib/ui'
import { cn } from '@/lib/utils'

const FIRST_MONTH = '2026-10' // launch month
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const monthName = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const dayName = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'long' })
function shiftMonth(month, by) {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7)
}

function DayCell({ d, isToday, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(d.day)}
      aria-expanded={selected}
      aria-label={`${dayName(d.day)}${isToday ? ' (today)' : ''}: ${d.due} due, ${d.renewed} renewed`}
      className={cn(
        'flex min-h-16 min-w-0 flex-col justify-between rounded-lg border px-1 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ec-blue/50 sm:p-2',
        selected ? 'border-ec-blue bg-ec-sky' : 'border-ec-line hover:bg-ec-sky/60',
      )}
    >
      <span className={cn('text-xs', isToday ? 'font-bold text-ec-blue' : 'text-ec-ink60')}>{Number(d.day.slice(8))}</span>
      {d.due > 0 ? (
        <span>
          <span className="block text-[11px] font-semibold tabular-nums tracking-tight text-ec-ink sm:text-sm sm:tracking-normal">{d.renewed}<span className="font-normal text-ec-ink60">/{d.due}</span></span>
          <span className="mt-1 block h-1 rounded-full bg-slate-200">
            <span className="block h-1 rounded-full bg-emerald-500" style={{ width: `${(d.renewed / d.due) * 100}%` }} />
          </span>
        </span>
      ) : <span className="text-sm text-ec-ink40">–</span>}
    </button>
  )
}

/** Month calendar: renewed / due per day. A day belongs to the plan's end date, so a late payer still fills it in. */
export function RenewalCalendar() {
  const [month, setMonth] = useState(() => todayIST().slice(0, 7))
  const [selected, setSelected] = useState(null) // no list until a day is tapped
  const { data, isLoading, isError } = useRenewalCalendar(month)
  if (isLoading) return <ListSkeleton />
  if (isError || !data) return <ErrorState message="Failed to load the renewal calendar." />

  const { days, today } = data
  const due = days.reduce((a, d) => a + d.due, 0)
  const renewed = days.reduce((a, d) => a + d.renewed, 0)
  const lead = (new Date(`${days[0].day}T00:00:00Z`).getUTCDay() + 6) % 7 // blanks before the 1st, week starts Monday
  const go = (by) => {
    setMonth(shiftMonth(month, by))
    setSelected(null)
  }

  return (
    <section className={`${card} mb-6`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-ec-ink">Renewals day by day</h2>
          <p className="text-sm text-ec-ink60">Renewed / due. Each driver stays on the day their plan ends, even if they pay early or late.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => go(-1)} disabled={month <= FIRST_MONTH} aria-label="Previous month" className={button({ size: 'sm' })}><ChevronLeft size={16} /></button>
          <span className="min-w-32 text-center text-sm font-medium text-ec-ink">{monthName(month)}</span>
          <button type="button" onClick={() => go(1)} aria-label="Next month" className={button({ size: 'sm' })}><ChevronRight size={16} /></button>
        </div>
      </div>
      <p className="mt-3 text-sm text-ec-ink">
        <b className="tabular-nums">{due}</b> due this month · <b className="tabular-nums text-emerald-700">{renewed}</b> renewed · <b className="tabular-nums text-amber-700">{due - renewed}</b> not yet
      </p>

      <div className="mt-3 grid grid-cols-7 gap-1 sm:gap-2">
        {WEEKDAYS.map((w) => <span key={w} className="text-center text-xs text-ec-ink60">{w}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`blank-${i}`} />)}
        {days.map((d) => <DayCell key={d.day} d={d} isToday={d.day === today} selected={d.day === selected} onSelect={(day) => setSelected(day === selected ? null : day)} />)}
      </div>

      {selected
        ? <RenewalDayList date={selected} title={selected === today ? `Today, ${dayName(selected)}` : dayName(selected)} />
        : <p className="mt-4 text-sm text-ec-ink60">Tap a day to see its drivers, tap it again to close.</p>}
    </section>
  )
}
