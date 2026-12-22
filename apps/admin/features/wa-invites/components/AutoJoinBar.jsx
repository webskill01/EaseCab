'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchAutoJoin, setAutoJoin } from '../services/waInvitesApi'

const KEY = ['waInvitesAutoJoin']

const when = (ms) => new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })

function statusText({ on, groups, today, pausedUntil, restUntil }, { dailyMax, maxGroups }) {
  if (pausedUntil) return `WhatsApp refused, paused until ${when(pausedUntil)}`
  if (on && groups >= maxGroups) return `Full: ${groups} groups`
  if (on && restUntil) return `Day off, joins again ${when(restUntil)}`
  return on || today ? `${today} of ${dailyMax} tried today, ${groups} of ${maxGroups} groups` : 'Off'
}

/** Which sessions auto-join new group links (all off by default), and how each is doing today. */
export function AutoJoinBar() {
  const qc = useQueryClient()
  const { data, isError } = useQuery({ queryKey: KEY, queryFn: fetchAutoJoin })
  const save = useMutation({
    mutationFn: setAutoJoin,
    onSuccess: (next) => qc.setQueryData(KEY, next),
    meta: { success: ({ on }) => (on ? 'Auto-join is on' : 'Auto-join is off') },
  })

  return (
    <fieldset className="mb-4" disabled={save.isPending}>
      <legend className="text-sm font-medium text-ec-ink">Auto-join with</legend>
      <p className="text-xs text-ec-ink60">Ticked numbers join about 2 groups an hour, 8 am to 10 pm, then take 1 to 3 random days off. Northern names first, then all-India and unclear ones, biggest first. Groups clearly outside the north stay in New. Backup joining is on hold. Tick only spare numbers.</p>
      {isError && <p className="mt-2 text-xs text-ec-ink60" role="alert">Could not load auto-join.</p>}
      <div className="mt-1 flex flex-wrap gap-x-6">
        {data?.sessions.map((s) => (
          <label key={s.slot} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ec-ink">
            <input type="checkbox" checked={s.on} onChange={(e) => save.mutate({ slot: s.slot, on: e.target.checked })} className="h-4 w-4 accent-ec-blue" />
            <span>{s.name}<span className="block text-xs text-ec-ink60">{statusText(s, data)}</span></span>
          </label>
        ))}
      </div>
      {data?.coverage && (
        <p className="text-xs text-ec-ink60">
          <span className="font-medium text-ec-ink">{data.coverage.safe} of {data.coverage.total} groups have a ticked number in them.</span>{' '}
          {data.coverage.waiting} with a link to join by, {data.coverage.noLink} with no link yet.
        </p>
      )}
    </fieldset>
  )
}
