'use client'

import { useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { prewarmOtp } from '@/features/auth/services/otpClient'
import { useOtpLogin } from '@/features/auth/hooks/useOtpLogin'
import { PhoneForm } from '@/features/auth/components/PhoneForm'
import { OtpForm } from '@/features/auth/components/OtpForm'
import { PermissionsStep } from '@/features/auth/components/PermissionsStep'
import { DoneScreen } from '@/features/auth/components/DoneScreen'

const STEPS = ['phone', 'otp', 'perms']

/**
 * Onboarding shell (docs/design/SCREENS.md §1): phone → OTP → permissions → done.
 * Each step is self-contained (the hero lives in PhoneForm, the compact brandmark in
 * OtpForm); this just switches on the phase and renders the step-dots. The hidden
 * recaptcha-container is required by Firebase's invisible reCAPTCHA.
 */
export default function LoginPage() {
  useTranslations('auth')
  const s = useOtpLogin()
  useEffect(() => { prewarmOtp() }, [])

  return (
    <main className="mx-auto flex min-h-[100svh] max-w-md flex-col ec-top-wash">
      {s.phase === 'phone' && (
        <PhoneForm onSubmit={s.submitPhone} loading={s.loading} error={s.error} />
      )}
      {s.phase === 'otp' && (
        <OtpForm
          phone={s.phone}
          onSubmit={s.submitOtp}
          onResend={s.resend}
          onChangeNumber={s.changeNumber}
          loading={s.loading}
          error={s.error}
        />
      )}
      {s.phase === 'perms' && <PermissionsStep onContinue={s.finishPermissions} />}
      {s.phase === 'done' && <DoneScreen onEnter={s.goToFeed} />}

      {s.phase !== 'done' && (
        <div className="flex justify-center gap-1.5 pb-3.5">
          {STEPS.map((step) => (
            <span
              key={step}
              className={
                step === s.phase
                  ? 'h-2 w-2 rounded-full bg-ec-blue transition-colors'
                  : 'h-2 w-2 rounded-full bg-ec-ink/15 transition-colors'
              }
            />
          ))}
        </div>
      )}

      <div id="recaptcha-container" />
    </main>
  )
}
