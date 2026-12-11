'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { VEHICLE_LOOKUP_STATUS } from '@easecab/shared'
import { Check, ChevR, Plus } from '@/components/ui/icons'
import { Bar, SkeletonCard } from '@/components/ui/Skeleton'
import { useVehicles } from '../hooks/useVehicles'
import { TONE, vehicleLimit, worstTone } from '../lib/papersView'
import { useIsMember } from '../hooks/useIsMember'
import { SevaGateSheet } from '@/features/seva/components/SevaGateSheet'
import { AddVehicleSheet } from './AddVehicleSheet'
import { OtherVehicles } from './OtherVehicles'
import { PapersHeader, SectionTitle } from './PapersHeader'
import { Plate } from './Plate'

const SEVA_PATH = '/seva'
const CHIP = 'inline-flex items-center gap-[5px] rounded-ec-chip px-[9px] py-1 text-[11.5px] font-extrabold'

function Dot({ tone }) {
  return <span aria-hidden="true" className={`h-[7px] w-[7px] rounded-full ${TONE[tone].stripe}`} />
}

/** Chips on a vehicle card: each due paper ("Insurance 12d" / "PUC expired"), else all valid / fetching. */
function VehicleChips({ vehicle }) {
  const t = useTranslations('seva.papers')
  const due = vehicle.documents.filter((d) => d.tone === 'red' || d.tone === 'amber').sort((a, b) => a.daysLeft - b.daysLeft)
  if (due.length) {
    return due.map((d) => (
      <span key={d.type} className={`${CHIP} ${TONE[d.tone].chip}`}>
        <Dot tone={d.tone} />
        {d.daysLeft < 0 ? t('chip.expired', { doc: t(`doc.${d.type}`) }) : t('chip.days', { doc: t(`doc.${d.type}`), days: d.daysLeft })}
      </span>
    ))
  }
  const text = vehicle.documents.length ? t('allValid') : t(vehicle.lookupStatus === VEHICLE_LOOKUP_STATUS.PENDING ? 'fetching' : 'noDates')
  const tone = vehicle.documents.length ? 'green' : 'unknown'
  return <span className={`${CHIP} ${TONE[tone].chip}`}><Dot tone={tone} />{text}</span>
}

/** Per-vehicle "N pe dhyan do" in the worst tone (replaces the old all-vehicles banner, user 2026-11-30). */
function NeedLine({ vehicle }) {
  const t = useTranslations('seva.papers')
  const due = vehicle.documents.filter((d) => d.tone === 'red' || d.tone === 'amber')
  if (!due.length) return null
  return <b className={`mt-2.5 block text-[15px] font-extrabold leading-tight ${TONE[worstTone(due)].tx}`}>{t('banner', { count: due.length })}</b>
}

function VehicleCard({ vehicle }) {
  return (
    <Link href={`/seva/papers/${vehicle.id}`} data-tour="papers-card" className="block rounded-[18px] border border-ec-line bg-white p-3.5 shadow-ec-card transition-transform active:scale-[0.985]">
      <div className="flex items-center justify-between gap-2">
        <Plate regn={vehicle.regnNo} />
        <span className="text-ec-ink40"><ChevR size={20} /></span>
      </div>
      <NeedLine vehicle={vehicle} />
      <div className="mt-2 flex flex-wrap gap-1.5"><VehicleChips vehicle={vehicle} /></div>
    </Link>
  )
}

function Empty() {
  const t = useTranslations('seva.papers')
  return (
    <div className="mt-3 rounded-[18px] border border-ec-line bg-white px-2.5 py-9 text-center text-[13.5px] font-semibold text-ec-ink60">
      <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-ec-sky text-ec-blue"><Check size={34} /></span>
      <b className="mb-1 mt-3 block text-[16px] font-extrabold text-ec-ink">{t('emptyTitle')}</b>
      {t('empty')}
    </div>
  )
}

/** /seva/papers: saved vehicles with their urgent papers, plus Add vehicle. */
export function PapersScreen() {
  const t = useTranslations('seva.papers')
  const q = useVehicles()
  const member = useIsMember()
  const [adding, setAdding] = useState(false)
  const [gate, setGate] = useState(false)
  const saved = q.data ?? []
  const vehicles = saved.filter((v) => v.papersOn) // the limit counts every saved vehicle, Challan-only ones too
  const max = vehicleLimit(member)
  const full = saved.length >= max
  const onAdd = () => (full ? setGate(true) : setAdding(true)) // member at 5: button is disabled
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-ec-bg">
      <PapersHeader title={t('title')} back={SEVA_PATH} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-3.5">
        {q.isLoading && <SkeletonCard><Bar className="h-20 w-full" /></SkeletonCard>}
        {q.isError && <p className="py-6 text-center text-[13.5px] font-semibold text-ec-danger">{t('loadError')}</p>}
        {q.data && vehicles.length === 0 && <Empty />}
        {vehicles.length > 0 && <SectionTitle title={t('vehicles')} count={vehicles.length} />}
        <div className="space-y-3">{vehicles.map((v) => <VehicleCard key={v.id} vehicle={v} />)}</div>
        <OtherVehicles vehicles={saved} tool="papers" />
        {/* No vehicle yet: Disha points at this button with the "add a vehicle first" line. */}
        <button type="button" data-tour={!q.data ? undefined : vehicles.length ? 'papers-add' : 'papers-empty'} onClick={onAdd} disabled={member && full} className="mt-3 flex h-[54px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ec-skyDeep bg-ec-sky text-[14.5px] font-extrabold text-ec-blueInk disabled:opacity-50">
          <Plus size={20} />
          {t('add')}
        </button>
        {q.data && <p className="mt-2 text-center text-[12px] font-bold text-ec-ink60">{t(member ? 'countMember' : 'countFree', { count: saved.length, max })}</p>}
        <p className="mt-1 text-center text-[11.5px] font-medium text-ec-ink60">{t('sub')}</p>
      </div>
      {adding && <AddVehicleSheet onClose={() => setAdding(false)} onGate={() => { setAdding(false); setGate(true) }} />}
      {gate && <SevaGateSheet title={t('gate.addTitle')} body={t('gate.body')} onClose={() => setGate(false)} />}
    </div>
  )
}
