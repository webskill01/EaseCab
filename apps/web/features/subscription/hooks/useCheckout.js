import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { createCheckout, verifyPayment } from '../services/subscriptionApi'
import { openCheckout } from '../services/cashfreeClient'
import { ANALYTICS_EVENT } from '@easecab/shared'
import { track } from '@/features/analytics/lib/analytics'

/**
 * Cashfree upgrade/renew orchestration: create order → open the modal → ask the API
 * whether it got paid → refresh membership + payments. A closed-but-unpaid modal
 * (reason `not_paid`) is NOT an error — the user just stays on the membership screen.
 */
export function useCheckout() {
  const qc = useQueryClient()
  const [checkingOut, setCheckingOut] = useState(false)
  const [errorKey, setErrorKey] = useState(null)
  const [succeeded, setSucceeded] = useState(false)
  const [pending, setPending] = useState(false)

  /**
   * @param {string} [planId] - plan id (m1/m3/m6/m12, d1 = day pass); the API defaults to m1
   * @returns {Promise<boolean|undefined>} true once credited
   */
  async function start(planId) {
    setErrorKey(null)
    setSucceeded(false)
    setPending(false)
    setCheckingOut(true)
    track(ANALYTICS_EVENT.CHECKOUT_STARTED, { plan: planId || 'm1' })
    try {
      const order = await createCheckout(planId)
      // alreadyPaid = an earlier checkout was paid but never confirmed; the API just credited it.
      if (!order.alreadyPaid) {
        await openCheckout({ order })
        const res = await verifyPayment({ orderId: order.orderId })
        if (res.reason === 'not_paid') return
        // Bank hasn't confirmed yet (async UPI) — the webhook/reconcile sweep credits it later.
        if (res.reason === 'pending') return setPending(true)
        // `duplicate` = the webhook already credited this payment — still a success.
        if (!res.credited && res.reason !== 'duplicate') throw new Error('NOT_CREDITED')
      }
      await qc.invalidateQueries({ queryKey: ['membership'] })
      await qc.invalidateQueries({ queryKey: ['payments'] })
      setSucceeded(true)
      return true
    } catch {
      setErrorKey('error.checkout')
    } finally {
      setCheckingOut(false)
    }
  }

  return { start, checkingOut, errorKey, succeeded, pending }
}
