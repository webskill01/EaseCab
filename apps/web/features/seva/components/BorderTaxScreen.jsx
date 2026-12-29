'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { ChevronLeft } from '@/components/ui/icons'
import { useFilings, useBorderTaxActions, useFee, fileWithFee } from '../hooks/useBorderTax'
import { emptyForm, formFrom, toCreateBody, createErrorKey, resumable, reopenAfterBack, btPhase } from '../lib/borderTax'
import { FeeCredit } from './FeeCredit'
import { BorderTaxForm } from './BorderTaxForm'
import { FilingHistory } from './FilingHistory'
import { FilingSheet } from './FilingSheet'
import { ConfirmValiditySheet } from './ConfirmValiditySheet'

/** Border Tax tab: form + history; a filing opens full-screen preparing → Payment Details → result. */
export function BorderTaxScreen() {
  const t = useTranslations('seva')
  const router = useRouter()
  const filings = useFilings()
  const { create } = useBorderTaxActions()
  const fee = useFee()
  const [form, setForm] = useState(() => emptyForm())
  const [picked, setOpenId] = useState(undefined) // undefined = driver hasn't chosen yet
  const [dismissed, setDismissed] = useState(null) // {id, status} the driver closed a running filing at
  const [seed, setSeed] = useState(null)
  const [paying, setPaying] = useState(false) // starting a filing, ₹25 checkout included
  const [confirm, setConfirm] = useState(false) // validity check before the filing starts
  const [error, setError] = useState(null)
  const [busyUntil, setBusyUntil] = useState(null) // govt portal busy: when to try again
  const prefilled = useRef(false)
  const scroller = useRef(null)

  // On arrival a running / just-finished filing reopens by itself (driver came back from the payment
  // tab or pressed back) until the driver opens or closes something.
  // After Back on a running filing it opens again once it needs the driver (QR / code up).
  const openId = picked === undefined ? (resumable(filings.data)?.id ?? null) : (picked ?? reopenAfterBack(filings.data, dismissed)?.id ?? null)
  const close = (f) => { setDismissed(f ? { id: f.id, status: btPhase(f) } : null); setOpenId(null) }

  // ?open=<id> (late-payment push / feed popup) opens that filing's receipt
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('open')
    if (id) setOpenId(id)
  }, [])

  // Prefill RC + seats from the latest filing — most drivers file for the same cab.
  useEffect(() => {
    const last = filings.data?.[0]
    if (!last || prefilled.current) return
    prefilled.current = true
    setForm((f) => (f.vehicleNo ? f : { ...f, vehicleNo: last.vehicleNo, seats: last.seats || f.seats }))
  }, [filings.data])

  // a filing that just ended may have handed its ₹25 back → show it right away
  const statuses = filings.data?.map((f) => f.status).join()
  const refetchFee = fee.refetch
  useEffect(() => { if (statuses) refetchFee() }, [statuses, refetchFee])

  const retry = (f) => { setOpenId(null); setError(null); setForm(formFrom(f)); scroller.current?.scrollTo({ top: 0, behavior: 'smooth' }) }
  const submit = () => setConfirm(true)
  const change = (p) => {
    if (error === 'insuranceHold' && ('vehicleNo' in p || 'stateCd' in p)) setError(null) // the hold is on that vehicle + state only
    setForm((f) => ({ ...f, ...p }))
  }
  // non-members pay the ₹25 fee once nothing else blocks the filing; a failed/cancelled one hands it back as a credit (quote 0)
  const start = async () => {
    setConfirm(false)
    setError(null)
    setPaying(true)
    try {
      const f = await fileWithFee(() => create.mutateAsync(toCreateBody(form)), fee.data?.feePaise ?? 0)
      if (f) { setSeed(f); setOpenId(f.id) }
    } catch (e) {
      setBusyUntil(e.meta?.retryAfter ? new Date(Date.now() + e.meta.retryAfter * 1000) : e.meta?.lockedUntil ? new Date(e.meta.lockedUntil) : null)
      setError(e.fee ? (e.fee === 'pending' ? 'feePending' : 'feeFailed') : e.status === 402 ? 'feeRequired' : createErrorKey(e))
    } finally {
      setPaying(false)
      fee.refetch()
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-ec-bg">
      <div className="flex items-center gap-1 px-2 pb-1 pt-2">
        {/* history.length 1 = opened straight from a push/link: go to the Seva tab instead */}
        <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/seva'))} aria-label={t('back')} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ec-ink active:bg-ec-line/60">
          <ChevronLeft size={24} />
        </button>
        <h1 className="min-w-0 truncate text-[19px] font-extrabold tracking-tight text-ec-ink">{t('bt.title')}</h1>
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-1">
        {fee.data?.credit && <FeeCredit />}
        <BorderTaxForm form={form} onChange={change} onSubmit={submit} submitting={paying} fee={fee.data} error={error} busyUntil={busyUntil} />
        <FilingHistory filings={filings.data ?? []} isLoading={filings.isLoading} onOpen={setOpenId}
          hasMore={filings.hasNextPage} loadingMore={filings.isFetchingNextPage} onMore={() => filings.fetchNextPage()} />
      </div>
      {openId && <FilingSheet id={openId} seed={seed} onClose={close} onRetry={retry} />}
      {confirm && <ConfirmValiditySheet form={form} feePaise={fee.data?.feePaise ?? 0} credit={fee.data?.credit} onChange={() => { setConfirm(false); scroller.current?.scrollTo({ top: 0, behavior: 'smooth' }) }} onContinue={start} onOpenFiling={(id) => { setConfirm(false); setOpenId(id) }} />}
    </div>
  )
}
