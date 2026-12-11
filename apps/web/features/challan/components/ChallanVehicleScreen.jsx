'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { CHALLAN_CHECK } from '@easecab/shared'
import { Check, Repeat, Spinner } from '@/components/ui/icons'
import { Bar, SkeletonCard } from '@/components/ui/Skeleton'
import { SevaGateSheet } from '@/features/seva/components/SevaGateSheet'
import { PapersHeader, SectionTitle } from '@/features/papers/components/PapersHeader'
import { PapersToast } from '@/features/papers/components/PapersToast'
import { Plate } from '@/features/papers/components/Plate'
import { RemoveVehicleButton } from '@/features/papers/components/RemoveVehicleButton'
import { RemoveVehicleSheet } from '@/features/papers/components/RemoveVehicleSheet'
import { useRemoveVehicle, useSetTools, useVehicles } from '@/features/papers/hooks/useVehicles'
import { useIsMember } from '@/features/papers/hooks/useIsMember'
import { useToast } from '@/features/papers/hooks/useToast'
import { agoLabel, formatPlate } from '@/features/papers/lib/papersView'
import { useChallanVehicle, useCheckAgain } from '../hooks/useChallans'
import { isChecking, pendingStates, rupees } from '../lib/challanView'
import { ChallanCard } from './ChallanCard'
import { PhotoViewer } from './PhotoViewer'

const LIST_PATH = '/seva/challan'
const NOTE = 'mt-3 rounded-[18px] border border-ec-line bg-white px-3.5 py-4 text-[13px] font-semibold leading-snug'

/** Plate, red pending total when anything is due, then Check again. Lookup only: no pay link. */
function Hero({ v, pending, onCheck, busy }) {
  const t = useTranslations('seva.challan')
  const locale = useLocale()
  const states = pendingStates(v.challans)
  return (
    <div className="grid gap-3 rounded-[18px] border border-ec-line bg-white p-3.5 shadow-ec-card">
      <Plate regn={v.regnNo} big />
      {pending.length > 0 && (
        <div>
          <span className="block text-[11px] font-extrabold uppercase tracking-[0.07em] text-ec-ink60">{t('totalPending')}</span>
          <span className="text-[26px] font-extrabold leading-none tracking-tight tabular-nums text-ec-dangerTx">{rupees(v.pendingAmount)}</span>
        </div>
      )}
      <span className="text-[12px] font-semibold text-ec-ink60">
        {[pending.length ? t('count', { count: pending.length }) : null, states.join(', ') || null, v.checkedAt ? t('checked', { when: agoLabel(v.checkedAt, locale) }) : null].filter(Boolean).join(' · ')}
      </span>
      <div className="flex">
        <button type="button" data-tour="challan-recheck" onClick={onCheck} disabled={busy || isChecking(v)} className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-[1.5px] border-ec-skyDeep bg-white px-3 text-[13.5px] font-extrabold text-ec-blueInk disabled:opacity-60">
          {busy ? <Spinner size={15} className="animate-spin" /> : <Repeat size={15} />}
          {t('checkAgain')}
        </button>
      </div>
    </div>
  )
}

/** Status line under the hero: checking (pulsing), portal busy, or green all-clear. */
function Status({ v, pending }) {
  const t = useTranslations('seva.challan')
  if (isChecking(v)) return <p role="status" className={`${NOTE} flex animate-pulse items-center gap-2.5 text-ec-blueInk`}><Spinner size={18} className="animate-spin" />{t('checking')}</p>
  if (v.checkStatus === CHALLAN_CHECK.FAILED) return <p className={`${NOTE} text-ec-ink60`}>{t('busy')}</p>
  if (pending.length) return null
  return (
    <div data-tour="challan-none" className={`${NOTE} text-center text-ec-ink60`}>
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-ec-successBg text-ec-successTx"><Check size={30} /></span>
      <b className="mt-2.5 block text-[16px] font-extrabold text-ec-successTx">{t('noPending')}</b>
    </div>
  )
}

function Body({ v, onCheck, busy }) {
  const t = useTranslations('seva.challan')
  const [viewer, setViewer] = useState(null)
  const pending = v.challans.filter((c) => c.pending)
  const closed = v.challans.filter((c) => !c.pending)
  const card = (c) => <ChallanCard key={c.challanNo} c={c} onPhoto={(photos, start) => setViewer({ photos, start })} />
  return (
    <>
      <Hero v={v} pending={pending} onCheck={onCheck} busy={busy} />
      <Status v={v} pending={pending} />
      {pending.length > 0 && <><SectionTitle title={t('pendingList')} count={pending.length} /><div className="space-y-3">{pending.map(card)}</div></>}
      {closed.length > 0 && <div data-tour="challan-paid"><SectionTitle title={t('closed')} count={closed.length} /><div className="space-y-3">{closed.map(card)}</div></div>}
      {viewer && <PhotoViewer photos={viewer.photos} start={viewer.start} onClose={() => setViewer(null)} />}
    </>
  )
}

/** Remove from Challan only (free) or the whole vehicle (members), same rules as RC Details. */
function useRemove(id, member, { setGate, setConfirm }) {
  const router = useRouter()
  const remove = useRemoveVehicle()
  const tools = useSetTools()
  const papersOn = Boolean(useVehicles().data?.find((x) => x.id === id)?.papersOn)
  const onPick = (mode) => {
    setConfirm(false)
    if (mode === 'both' && !member) return setGate(true)
    router.replace(LIST_PATH)
    return mode === 'tool' ? tools.mutate({ id, challan: false }) : remove.mutate(id)
  }
  return { papersOn, onPick, onTrash: () => (member || papersOn ? setConfirm(true) : setGate(true)) }
}

/** /seva/challan/[id]: one vehicle's challans, pending first. */
export function ChallanVehicleScreen({ id }) {
  const t = useTranslations('seva.challan')
  const tp = useTranslations('seva.papers')
  const q = useChallanVehicle(id)
  const member = useIsMember()
  const check = useCheckAgain()
  const [toastMsg, toast] = useToast()
  const [gate, setGate] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const rm = useRemove(id, member, { setGate, setConfirm })
  const onCheck = () => check.mutate(id, { onError: (e) => toast(e.status === 429 ? t('refreshLimited') : tp('error')) })
  const v = q.data
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-ec-bg">
      <PapersHeader title={v ? formatPlate(v.regnNo) : t('title')} back={LIST_PATH} right={v && <RemoveVehicleButton locked={!member && !rm.papersOn} onRemove={rm.onTrash} />} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-3.5">
        {q.isLoading && <SkeletonCard><Bar className="h-32 w-full" /></SkeletonCard>}
        {q.isError && <p className="py-10 text-center text-[13.5px] font-semibold text-ec-danger">{tp('loadError')}</p>}
        {v && <Body v={v} onCheck={onCheck} busy={check.isPending} />}
      </div>
      <PapersToast msg={toastMsg} />
      {gate && <SevaGateSheet title={tp('gate.removeTitle')} body={tp('gate.body')} onClose={() => setGate(false)} />}
      {confirm && <RemoveVehicleSheet tool="challan" otherOn={rm.papersOn} onPick={rm.onPick} onClose={() => setConfirm(false)} />}
    </div>
  )
}
