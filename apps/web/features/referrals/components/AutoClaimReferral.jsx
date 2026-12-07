'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useToast } from '@/features/papers/hooks/useToast'
import { PapersToast } from '@/features/papers/components/PapersToast'
import { useReferrals, useClaimReferrer } from '../hooks/useReferrals'
import { readInvite, clearInvite } from '../lib/invite'

const isFinal = (err) => [404, 409, 422].includes(err?.status)

/**
 * Signed-in shell: if this device opened someone's invite link, link me to them once
 * (inside the 7-day window). Only queries when an invite is stored; on success shows
 * "You joined through X" so the friend knows the link worked.
 */
export function AutoClaimReferral() {
  const [code] = useState(readInvite)
  const { data } = useReferrals({ enabled: Boolean(code) })
  const claim = useClaimReferrer()
  const t = useTranslations('membership.refer')
  const [msg, toast] = useToast()

  useEffect(() => {
    if (!code || !data?.enabled || claim.isPending || claim.isSuccess || claim.isError) return
    if (!data.canClaim) { clearInvite(); return }
    // Success, 404 (bad link), 409 (already set) and 422 (window/self) are final. Network,
    // 401, 429 or 5xx keep the code so the next app open tries again (7-day window still applies).
    const onSuccess = (res) => { clearInvite(); toast(t('joinedVia', { name: res?.referrer?.name || t('driver') })) }
    claim.mutate({ code }, { onSuccess, onError: (err) => isFinal(err) && clearInvite() })
  }, [code, data, claim, t, toast])

  return <PapersToast msg={msg} />
}
