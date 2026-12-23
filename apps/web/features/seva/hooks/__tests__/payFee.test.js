import { describe, it, expect, vi, beforeEach } from 'vitest'

const api = vi.hoisted(() => ({ order: null, verify: null, opened: 0 }))
vi.mock('@/features/subscription/services/cashfreeClient', () => ({ openCheckout: async () => { api.opened += 1 } }))
vi.mock('../../services/borderTaxApi', () => ({
  createFeeOrder: async () => api.order,
  verifyFee: async () => api.verify,
}))
import { payFee, fileWithFee } from '../useBorderTax'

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

describe('fileWithFee', () => {
  const err = (status, meta) => Object.assign(new Error('x'), { status, meta })
  beforeEach(() => { api.opened = 0; api.order = { orderId: 'btf_1', paymentSessionId: 's' }; api.verify = { paid: true } })

  it('busy site → countdown error, checkout never opens', async () => {
    const create = vi.fn().mockRejectedValue(err(429, { retryAfter: 95 }))
    await expect(fileWithFee(create, 1500)).rejects.toMatchObject({ meta: { retryAfter: 95 } })
    expect(api.opened).toBe(0)
  })

  it('402 → pays once, then files', async () => {
    const create = vi.fn().mockRejectedValueOnce(err(402)).mockResolvedValue({ id: 'f1' })
    expect(await fileWithFee(create, 1500)).toEqual({ id: 'f1' })
    expect([api.opened, create.mock.calls.length]).toEqual([1, 2])
  })

  it('checkout closed → null, not filed; pending → fee error; no fee agreed → never opens', async () => {
    const create = vi.fn().mockRejectedValue(err(402))
    api.verify = { paid: false, reason: 'not_paid' }
    expect(await fileWithFee(create, 1500)).toBe(null)
    api.verify = { paid: false, reason: 'pending' }
    await expect(fileWithFee(create, 1500)).rejects.toMatchObject({ fee: 'pending' })
    api.opened = 0
    await expect(fileWithFee(create, 0)).rejects.toMatchObject({ status: 402 })
    expect(api.opened).toBe(0)
  })
})
