'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useMembership } from '@/features/subscription/hooks/useMembership'
import { hasAppAccess } from '@/features/subscription/lib/membership'

/**
 * Seva buttons (feed strip + Seva tab) are members-only (Border Tax aside: ₹15/filing): a non-member's tap opens the
 * gate instead. Members and day-pass holders pass; the WhatsApp group is members-only, so a
 * pass holder gets 'waGate' (no day pass offer). Loading counts as no access.
 * Refer & Earn is NOT gated: anyone can invite (and earn a free month). Papers is NOT gated either:
 * lookups are free, only the reminder bell is members-only. Challan check is free for everyone too.
 * `borderTaxTag`: 'free' for members / pass holders, 'fee' (shown as a green "Only ₹15": they can file for ₹15) for everyone else, null while loading
 * (so a member never sees the price flash).
 * @returns {{ borderTaxTag: null | 'free' | 'fee', openBorderTax: () => void, openWaGroup: () => void, openFuel: () => void, openRefer: () => void, openPapers: () => void, openChallan: () => void, sheet: null | 'gate' | 'wa' | 'waGate', close: () => void }}
 */
export function useSevaActions() {
  const router = useRouter()
  const membership = useMembership()
  const [sheet, setSheet] = useState(null)
  const member = hasAppAccess(membership.data)
  const guard = (fn) => () => (member ? fn() : setSheet('gate'))
  const paidMember = Boolean(membership.data?.isActive)
  return {
    borderTaxTag: membership.isLoading ? null : member ? 'free' : 'fee',
    openBorderTax: () => router.push('/seva/border-tax'), // open to all: non-members pay ₹15 per filing
    openWaGroup: () => setSheet(paidMember ? 'wa' : member ? 'waGate' : 'gate'),
    openFuel: guard(() => router.push('/seva/fuel')),
    openRefer: () => router.push('/refer'),
    openPapers: () => router.push('/seva/papers'),
    openChallan: () => router.push('/seva/challan'),
    sheet,
    close: () => setSheet(null),
  }
}
