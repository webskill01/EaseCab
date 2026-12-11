'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { VEHICLE_DOC, VEHICLE_REMINDER, VEHICLE_LOOKUP_STATUS } from '@easecab/shared'
import { Bar, SkeletonCard } from '@/components/ui/Skeleton'
import { SevaGateSheet } from '@/features/seva/components/SevaGateSheet'
import { useVehicle, useRefreshVehicle, useRemoveVehicle, useSetAlerts, useSetTools } from '../hooks/useVehicles'
import { useIsMember } from '../hooks/useIsMember'
import { useToast } from '../hooks/useToast'
import { alertOf, groupDocs, formatPlate } from '../lib/papersView'
import { PaperCard } from './PaperCard'
import { PapersHeader, SectionTitle } from './PapersHeader'
import { PapersToast } from './PapersToast'
import { VehicleHero } from './VehicleHero'
import { RemoveVehicleButton } from './RemoveVehicleButton'
import { RemoveVehicleSheet } from './RemoveVehicleSheet'

const LIST_PATH = '/seva/papers'

/** Bell + day-chip handlers for one vehicle: non-members hit the gate, members save via PATCH. */
function useAlertActions(vehicle, member, { onGate, toast, t }) {
  const setAlerts = useSetAlerts()
  const save = (doc, on, days) => setAlerts.mutate({ id: vehicle.id, doc: doc.type, on, days }, {
    onError: (e) => (e.code === 'SUBSCRIPTION_EXPIRED' ? onGate() : toast(t('error'))),
  })
  const cur = (doc) => alertOf(vehicle.alerts, doc.type, VEHICLE_REMINDER.DAYS)
  return {
    bell: (doc) => {
      if (!member) return onGate()
      const a = cur(doc)
      toast(t(a.on ? 'bell.off' : 'bell.on', { doc: t(`doc.${doc.type}`) }))
      return save(doc, !a.on, a.days)
    },
    day: (doc, d) => {
      if (!member) return onGate()
      const a = cur(doc)
      return save(doc, true, a.days.includes(d) ? a.days.filter((x) => x !== d) : [...a.days, d])
    },
    cur,
  }
}

function Papers({ vehicle, member, actions }) {
  const [open, setOpen] = useState(null)
  const t = useTranslations('seva.papers')
  const { needs, valid } = groupDocs(vehicle.documents)
  const card = (doc) => (
    <PaperCard key={doc.type} doc={doc} alert={actions.cur(doc)} member={member} open={open === doc.type} lastLookupAt={vehicle.lastLookupAt}
      onOpen={() => setOpen(open === doc.type ? null : doc.type)} onBell={() => actions.bell(doc)} onToggleDay={(d) => actions.day(doc, d)} />
  )
  return (
    <>
      {needs.length > 0 && <div data-tour="paper-attention"><SectionTitle title={t('needs')} count={needs.length} /><div className="space-y-2.5">{needs.map(card)}</div></div>}
      {valid.length > 0 && <><SectionTitle title={t('valid')} count={valid.length} /><div className="space-y-2.5">{valid.map(card)}</div></>}
    </>
  )
}

function PortalNote({ status, empty }) {
  const t = useTranslations('seva.papers')
  const shaky = status === VEHICLE_LOOKUP_STATUS.FAILED || status === VEHICLE_LOOKUP_STATUS.PARTIAL
  if (!shaky && !empty) return null
  // partial = the record came back without insurance (the only paper that decides partial), so name it
  const text = status === VEHICLE_LOOKUP_STATUS.PARTIAL ? t('portalMissing', { paper: t(`doc.${VEHICLE_DOC.INSURANCE}`) }) : t('portalBusy')
  return <p className="mt-3 rounded-xl bg-ec-line/60 px-3 py-2.5 text-[12.5px] font-semibold leading-snug text-ec-ink60">{text}</p>
}

function Body({ vehicle, member, onGate, toast, onRefresh, refreshing }) {
  const t = useTranslations('seva.papers')
  const actions = useAlertActions(vehicle, member, { onGate, toast, t })
  const { needs, valid } = groupDocs(vehicle.documents)
  const validCount = valid.filter((d) => d.tone === 'green').length
  return (
    <>
      <VehicleHero vehicle={vehicle} needs={needs} validCount={validCount} total={vehicle.documents.length} refreshing={refreshing} onRefresh={onRefresh} />
      <PortalNote status={vehicle.lookupStatus} empty={vehicle.documents.length === 0} />
      <Papers vehicle={vehicle} member={member} actions={actions} />
    </>
  )
}

/** /seva/papers/[id]: one vehicle's papers, grouped by urgency. */
export function VehiclePapersScreen({ id }) {
  const t = useTranslations('seva.papers')
  const router = useRouter()
  const q = useVehicle(id)
  const member = useIsMember()
  const refresh = useRefreshVehicle()
  const remove = useRemoveVehicle()
  const tools = useSetTools()
  const [toastMsg, toast] = useToast()
  const [gate, setGate] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const onRefresh = () => refresh.mutate(id, {
    onSuccess: () => toast(t('refreshQueued')),
    onError: (e) => toast(t(e.status === 429 ? 'refreshLimited' : 'error')),
  })
  const v = q.data
  // Leave at once; the list already reflects it (optimistic) and rolls back if the call fails.
  // Removing from RC Details only is free; removing the vehicle itself is members-only.
  const onPick = (mode) => {
    setConfirm(false)
    if (mode === 'both' && !member) return setGate('remove')
    router.replace(LIST_PATH)
    return mode === 'tool' ? tools.mutate({ id, papers: false }) : remove.mutate(id)
  }
  const onTrash = () => (member || v.challanOn ? setConfirm(true) : setGate('remove'))
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-ec-bg">
      <PapersHeader title={v ? formatPlate(v.regnNo) : t('title')} back={LIST_PATH} right={v && <RemoveVehicleButton locked={!member && !v.challanOn} onRemove={onTrash} />} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-3.5">
        {q.isLoading && <SkeletonCard><Bar className="h-32 w-full" /></SkeletonCard>}
        {q.isError && <p className="py-10 text-center text-[13.5px] font-semibold text-ec-danger">{t('loadError')}</p>}
        {v && <Body vehicle={v} member={member} onGate={() => setGate(true)} toast={toast} onRefresh={onRefresh} refreshing={refresh.isPending} />}
      </div>
      <PapersToast msg={toastMsg} />
      {gate && <SevaGateSheet title={gate === 'remove' ? t('gate.removeTitle') : undefined} body={gate === 'remove' ? t('gate.body') : undefined} onClose={() => setGate(false)} />}
      {confirm && <RemoveVehicleSheet tool="papers" otherOn={v.challanOn} onPick={onPick} onClose={() => setConfirm(false)} />}
    </div>
  )
}
