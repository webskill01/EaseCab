'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { VEHICLE_LOOKUP_STATUS } from '@easecab/shared'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/button'
import { Check, Spinner } from '@/components/ui/icons'
import { useAddVehicle, useVehicle } from '../hooks/useVehicles'
import { addErrorKey, formatPlate, formatPlateInput, isValidRegn, normalisePlate } from '../lib/papersView'

const CHASSIS_LEN = 5
const DONE_MS = 700
const INPUT = 'h-14 w-full rounded-xl border-[1.5px] border-ec-line bg-white px-3.5 text-[20px] font-extrabold uppercase tracking-[0.08em] text-ec-ink focus:border-ec-blue focus:outline-none focus:ring-4 focus:ring-ec-sky'

function Form({ onSubmit, error, busy, draft, tool }) {
  const t = useTranslations('seva.papers.addSheet')
  const [regn, setRegn] = useState(draft ? formatPlateInput(draft.regnNo) : '')
  const [chassis, setChassis] = useState(draft?.chassis5 ?? '')
  const [also, setAlso] = useState(true) // the other tool's tick, on by default (user 2026-11-30)
  const ok = isValidRegn(regn) && chassis.length === CHASSIS_LEN
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ok) onSubmit({ regnNo: normalisePlate(regn), chassis5: chassis, papers: tool === 'papers' || also, challan: tool === 'challan' || also }) }}>
      <h2 className="text-[19px] font-extrabold tracking-tight text-ec-ink">{t('title')}</h2>
      <p className="mb-3.5 mt-1 text-[13px] font-medium leading-snug text-ec-ink60">{t(tool === 'challan' ? 'subChallan' : 'sub')}</p>
      <label className="mb-3.5 grid gap-1.5 text-[13px] font-bold text-ec-ink">
        {t('plate')}
        <input className={INPUT} value={regn} maxLength={13} autoComplete="off" autoCapitalize="characters" placeholder={t('platePlaceholder')} onChange={(e) => setRegn(formatPlateInput(e.target.value))} />
      </label>
      <label className="mb-3.5 grid gap-1.5 text-[13px] font-bold text-ec-ink">
        {t('chassis')}
        <input className={INPUT} value={chassis} maxLength={CHASSIS_LEN} autoComplete="off" autoCapitalize="characters" placeholder={t('chassisPlaceholder')} onChange={(e) => setChassis(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
        <span className="rounded-xl bg-ec-bg p-2.5 text-[11.5px] font-semibold leading-snug text-ec-ink60">{t('chassisHint')}</span>
      </label>
      {error && <p role="alert" className="mb-3 text-[13px] font-semibold text-ec-danger">{t(`error.${error}`)}</p>}
      <label className="mb-3 flex items-center gap-2.5 text-[13.5px] font-bold text-ec-ink">
        <input type="checkbox" checked={also} onChange={(e) => setAlso(e.target.checked)} className="h-5 w-5 accent-ec-blue" />
        {t(tool === 'papers' ? 'alsoChallan' : 'alsoPapers')}
      </label>
      <Button type="submit" size="lg" disabled={!ok || busy} className="w-full">{t(tool === 'challan' ? 'submitChallan' : 'submit')}</Button>
      <p className="mt-2.5 text-center text-[11.5px] font-bold text-ec-successTx">{t('free')}</p>
    </form>
  )
}

function Step({ label, state }) {
  const dot = state === 'done' ? 'border-ec-success bg-ec-success text-white' : state === 'run' ? 'animate-spin border-ec-blue border-t-transparent' : 'border-ec-line'
  return (
    <div className={`flex h-11 items-center gap-3 text-[14px] font-bold ${state === 'wait' ? 'text-ec-ink40' : 'text-ec-ink'}`}>
      <span className={`flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border-2 ${dot}`}>{state === 'done' && <Check size={14} />}</span>
      {label}
    </div>
  )
}

/** Live steps: "Checking chassis" (the POST, up to ~2 min) → "Fetching papers" (poll) → "Done". */
function Steps({ regn, stage }) {
  const t = useTranslations('seva.papers.addSheet')
  const order = ['chassis', 'fetch', 'done']
  const state = (s) => (order.indexOf(s) < order.indexOf(stage) || stage === 'done' ? 'done' : s === stage ? 'run' : 'wait')
  return (
    <div>
      <h2 className="text-[19px] font-extrabold tracking-tight text-ec-ink">{t('workingTitle', { plate: formatPlate(regn) })}</h2>
      <p className="mb-2 mt-1 text-[13px] font-medium leading-snug text-ec-ink60">{t('workingSub')}</p>
      <div className="grid gap-1">
        <Step label={t('stepChassis')} state={state('chassis')} />
        <Step label={t('stepFetch')} state={state('fetch')} />
        <Step label={t('done')} state={stage === 'done' ? 'done' : 'wait'} />
      </div>
      {stage === 'chassis' && <p className="mt-2 flex items-center gap-2 text-[12px] font-semibold text-ec-ink40"><Spinner size={14} className="animate-spin" />{t('slow')}</p>}
    </div>
  )
}

/**
 * Add a vehicle: form → steps → vehicle page. Closing mid-way is fine, the server keeps going.
 * `tool` = the screen it opened from; Challan skips the papers steps (its page shows "Checking…").
 */
export function AddVehicleSheet({ onClose, onGate, tool = 'papers' }) {
  const router = useRouter()
  const add = useAddVehicle()
  const [draft, setDraft] = useState(null) // last submitted body, so a failed try keeps what was typed
  const [stage, setStage] = useState('form') // form | chassis | fetch | done
  const [error, setError] = useState(null)
  const [id, setId] = useState(null)
  const vehicle = useVehicle(id)
  const pending = !vehicle.data || vehicle.data.lookupStatus === VEHICLE_LOOKUP_STATUS.PENDING
  const submit = (body) => {
    setError(null)
    setDraft(body)
    setStage('chassis')
    add.mutate(body, {
      onSuccess: (v) => { if (tool === 'challan') return router.replace(`/seva/challan/${v.id}`); setId(v.id); return setStage('fetch') },
      onError: (e) => { if (e.code === 'SUBSCRIPTION_EXPIRED') return onGate?.(); setError(addErrorKey(e)); setStage('form') },
    })
  }
  const shown = stage === 'fetch' && !pending ? 'done' : stage // fetch finishes once the poll stops reporting pending
  useEffect(() => {
    if (shown !== 'done') return undefined
    const timer = setTimeout(() => router.replace(`/seva/papers/${id}`), DONE_MS)
    return () => clearTimeout(timer)
  }, [shown, id, router])
  return (
    <BottomSheet onClose={onClose} label={draft?.regnNo}>
      {shown === 'form' ? <Form onSubmit={submit} error={error} busy={add.isPending} draft={draft} tool={tool} /> : <Steps regn={draft.regnNo} stage={shown} />}
    </BottomSheet>
  )
}
