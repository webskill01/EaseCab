'use client'

import { useState, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { requestOtp, verifyOtp } from '../services/authApi'
import { sendOtp, confirm } from '../services/otpClient'
import { errorKey } from '../lib/errorKey'
import { ANALYTICS_EVENT } from '@easecab/shared'
import { track } from '@/features/analytics/lib/analytics'

/**
 * Login state machine: 'phone' → 'otp' → ('perms' → 'done' for new users | redirect
 * to /feed for returning users). Holds the phone (E.164), an i18n error sub-key, a
 * loading flag, and the Firebase confirmationResult (ref — survives renders). When the
 * API sends the SMS itself (2Factor, channel 'server') there is no Firebase step: the
 * code goes straight to /verify-otp with the phone.
 * Never logs phone or token (§10).
 */
export function useOtpLogin() {
  const router = useRouter()
  const qc = useQueryClient()
  const [phase, setPhase] = useState('phone')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const confirmationRef = useRef(null)
  const serverOtpRef = useRef(false)

  const submitPhone = useCallback(async (digits) => {
    const e164 = `+91${digits}`
    setLoading(true)
    setError(null)
    try {
      const { channel } = await requestOtp(e164)
      serverOtpRef.current = channel === 'server'
      if (!serverOtpRef.current) confirmationRef.current = await sendOtp(e164)
      setPhone(e164)
      setPhase('otp')
      track(ANALYTICS_EVENT.OTP_SENT, { channel: serverOtpRef.current ? 'server' : 'firebase' })
    } catch (err) {
      setError(errorKey(err))
      track(ANALYTICS_EVENT.LOGIN_FAILED, { step: 'phone', reason: errorKey(err) })
    } finally {
      setLoading(false)
    }
  }, [])

  const submitOtp = useCallback(async (code) => {
    setLoading(true)
    setError(null)
    try {
      const proof = serverOtpRef.current
        ? { phone, otp: code }
        : { idToken: await confirm(confirmationRef.current, code) }
      const { isNewUser } = await verifyOtp(proof)
      // New session = new user: drop every cached query (profile, membership, rides…) so a
      // number switch on the same device never shows the previous account's data.
      qc.clear()
      track(ANALYTICS_EVENT.OTP_VERIFIED, { isNewUser })
      if (isNewUser) setPhase('perms')
      else router.replace('/feed')
    } catch (err) {
      setError(errorKey(err))
      track(ANALYTICS_EVENT.LOGIN_FAILED, { step: 'otp', reason: errorKey(err) })
    } finally {
      setLoading(false)
    }
  }, [router, phone, qc])

  const changeNumber = useCallback(() => {
    confirmationRef.current = null
    setError(null)
    setPhase('phone')
  }, [])

  const finishPermissions = useCallback(() => setPhase('done'), [])

  const goToFeed = useCallback(() => router.replace('/feed'), [router])

  return { phase, phone, error, loading, submitPhone, submitOtp, changeNumber, finishPermissions, goToFeed }
}
