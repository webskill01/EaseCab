'use client'
import { useMembership } from '@/features/subscription/hooks/useMembership'
import { membershipView, MEMBERSHIP_STATE } from '@/features/subscription/lib/membership'

/** True for an active member; loading counts as not-member (same rule as useSevaActions). */
export const useIsMember = () => membershipView(useMembership().data).state === MEMBERSHIP_STATE.ACTIVE
