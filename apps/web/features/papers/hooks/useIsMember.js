'use client'
import { useMembership } from '@/features/subscription/hooks/useMembership'
import { hasAppAccess } from '@/features/subscription/lib/membership'

/** True for a member or a live day pass; loading counts as no access (same rule as useSevaActions). */
export const useIsMember = () => hasAppAccess(useMembership().data)
