'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Check, ChevR, Plus, Receipt, Spinner } from '@/components/ui/icons'
import { Bar, SkeletonCard } from '@/components/ui/Skeleton'
import { SevaGateSheet } from '@/features/seva/components/SevaGateSheet'
import { AddVehicleSheet } from '@/features/papers/components/AddVehicleSheet'
import { OtherVehicles } from '@/features/papers/components/OtherVehicles'
import { PapersHeader, SectionTitle } from '@/features/papers/components/PapersHeader'
import { Plate } from '@/features/papers/components/Plate'
import { useVehicles } from '@/features/papers/hooks/useVehicles'
import { useIsMember } from '@/features/papers/hooks/useIsMember'
import { vehicleLimit } from '@/features/papers/lib/papersView'
import { useChallanVehicles } from '../hooks/useChallans'
import { challanTotals, isChecking, pendingStates, rupees } from '../lib/challanView'
import { StateChip } from './ChallanCard'

const SEVA_PATH = '/seva'
const BOX = 'mt-2.5 flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-[13px] font-bold'

/** Card body: checking / "2 pending · HP PB  ₹2,000" / green no-pending. */
function FineBox({ v }) {
  const t = useTranslations('seva.challan')
  if (isChecking(v) && !v.checkedAt) return <div className={`${BOX} bg-ec-sky text-ec-blueInk`}><span>{t('checkingShort')}</span><Spinner size={18} className="animate-spin" /></div>
  if (!v.pendingCount) return <div className={`${BOX} bg-ec-successBg text-ec-successTx`}><span>{t('noPending')}</span><Check size={20} /></div>
  return (
    <div className={`${BOX} bg-ec-dangerBg text-ec-dangerTx`}>
      <span className="flex flex-wrap items-center gap-1.5">{t('count', { count: v.pendingCount })}{pendingStates(v.challans).map((s) => <StateChip key={s} state={s} />)}</span>
      <b className="text-[17px] font-extrabold tabular-nums">{rupees(v.pendingAmount)}</b>
    </div>
  )
}

function Total({ vehicles }) {
  const t = useTranslations('seva.challan')
  const { count, amount } = challanTotals(vehicles)
  return (
    <div data-tour="challans-total" className="rounded-[18px] border border-ec-line bg-white p-3.5 shadow-ec-card">
      <span className="block text-[11px] font-extrabold uppercase tracking-[0.07em] text-ec-ink60">{t('totalAll')}</span>
      <span className={`mt-1 block text-[26px] font-extrabold leading-none tracking-tight tabular-nums ${amount ? 'text-ec-dangerTx' : 'text-ec-successTx'}`}>{rupees(amount)}</span>
      <span className="mt-1.5 block text-[12px] font-semibold text-ec-ink60">{t('count', { count })}</span>
    </div>
  )
}

function Empty() {
  const t = useTranslations('seva.challan')
  return (
    <div className="mt-3 rounded-[18px] border border-ec-line bg-white px-2.5 py-9 text-center text-[13.5px] font-semibold text-ec-ink60">
      <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-ec-sky text-ec-blue"><Receipt size={32} /></span>
      <b className="mb-1 mt-3 block text-[16px] font-extrabold text-ec-ink">{t('emptyTitle')}</b>
      {t('empty')}
    </div>
  )
}

/** /seva/challan: vehicles with Challan on, pending fines per vehicle, plus Add vehicle. */
export function ChallanScreen() {
  const t = useTranslations('seva.challan')
  const tp = useTranslations('seva.papers')
  const q = useChallanVehicles()
  const saved = useVehicles().data ?? []
  const member = useIsMember()
  const [adding, setAdding] = useState(false)
  const [gate, setGate] = useState(false)
  const vehicles = q.data ?? []
  const max = vehicleLimit(member)
  const full = saved.length >= max // the limit counts every saved vehicle, RC-only ones too
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-ec-bg">
      <PapersHeader title={t('title')} back={SEVA_PATH} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-3.5">
        {q.isLoading && <SkeletonCard><Bar className="h-20 w-full" /></SkeletonCard>}
        {q.isError && <p className="py-6 text-center text-[13.5px] font-semibold text-ec-danger">{tp('loadError')}</p>}
        {q.data && vehicles.length === 0 && <Empty />}
        {vehicles.length > 0 && <><Total vehicles={vehicles} /><SectionTitle title={tp('vehicles')} count={vehicles.length} /></>}
        <div className="space-y-3">
          {vehicles.map((v) => (
            <Link key={v.id} href={`/seva/challan/${v.id}`} data-tour="challans-card" className="block rounded-[18px] border border-ec-line bg-white p-3.5 shadow-ec-card transition-transform active:scale-[0.985]">
              <div className="flex items-center justify-between gap-2"><Plate regn={v.regnNo} /><span className="text-ec-ink40"><ChevR size={20} /></span></div>
              <FineBox v={v} />
            </Link>
          ))}
        </div>
        <OtherVehicles vehicles={saved} tool="challan" />
        {/* No vehicle yet: Disha points at this button with the "add a vehicle first" line. */}
        <button type="button" data-tour={!q.data ? undefined : vehicles.length ? 'challans-add' : 'challans-empty'} onClick={() => (full ? setGate(true) : setAdding(true))} disabled={member && full} className="mt-3 flex h-[54px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ec-skyDeep bg-ec-sky text-[14.5px] font-extrabold text-ec-blueInk disabled:opacity-50">
          <Plus size={20} />{tp('add')}
        </button>
        <p className="mt-2 text-center text-[11.5px] font-medium text-ec-ink60">{t('sub')}</p>
      </div>
      {adding && <AddVehicleSheet tool="challan" onClose={() => setAdding(false)} onGate={() => { setAdding(false); setGate(true) }} />}
      {gate && <SevaGateSheet title={tp('gate.addTitle')} body={tp('gate.body')} onClose={() => setGate(false)} />}
    </div>
  )
}
