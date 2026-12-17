'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchAutoJoin, setAutoJoin } from '../services/waInvitesApi'

const KEY = ['waInvitesAutoJoin']

function statusText({ on, today, pausedUntil }, dailyMax) {
  if (pausedUntil) {
    const until = new Date(pausedUntil).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
    return `WhatsApp refused joins, paused until ${until}`
  }
  return on || today ? `${today} of ${dailyMax} tried today` : 'Off'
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
      <p className="text-xs text-ec-ink60">Each number joins about 2 new groups an hour, 8 am to 10 pm, biggest first.</p>
      {isError && <p className="mt-2 text-xs text-ec-ink60" role="alert">Could not load auto-join.</p>}
      <div className="mt-1 flex flex-wrap gap-x-6">
        {data?.sessions.map((s) => (
          <label key={s.slot} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ec-ink">
            <input type="checkbox" checked={s.on} onChange={(e) => save.mutate({ slot: s.slot, on: e.target.checked })} className="h-4 w-4 accent-ec-blue" />
            <span>{s.name}<span className="block text-xs text-ec-ink60">{statusText(s, data.dailyMax)}</span></span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
