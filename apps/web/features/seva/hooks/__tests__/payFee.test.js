import { describe, it, expect, vi, beforeEach } from 'vitest'

const api = vi.hoisted(() => ({ order: null, verify: null, opened: 0 }))
vi.mock('@/features/subscription/services/cashfreeClient', () => ({ openCheckout: async () => { api.opened += 1 } }))
vi.mock('../../services/borderTaxApi', () => ({
  createFeeOrder: async () => api.order,
  verifyFee: async () => api.verify,
}))
import { payFee } from '../useBorderTax'

describe('payFee', () => {
  beforeEach(() => { api.opened = 0; api.order = { orderId: 'btf_1', paymentSessionId: 's' } })

  it('alreadyPaid → paid without opening the modal', async () => {
    api.order = { alreadyPaid: true }
    expect(await payFee()).toBe('paid')
    expect(api.opened).toBe(0)
  })

  it('maps the API verdict: paid / pending / closed, else throws', async () => {
    for (const [verify, out] of [[{ paid: true }, 'paid'], [{ paid: false, reason: 'pending' }, 'pending'], [{ paid: false, reason: 'not_paid' }, 'closed']]) {
      api.verify = verify
      expect(await payFee()).toBe(out)
    }
    api.verify = { paid: false, reason: 'unknown_order' }
    await expect(payFee()).rejects.toThrow('FEE_NOT_PAID')
  })
})
