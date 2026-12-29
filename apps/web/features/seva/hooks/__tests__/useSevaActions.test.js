import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const m = vi.hoisted(() => ({ data: null }))
const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/features/subscription/hooks/useMembership', () => ({ useMembership: () => m }))
import { useSevaActions } from '../useSevaActions'

const waSheetFor = (data) => {
  m.data = data
  const { result } = renderHook(() => useSevaActions())
  act(() => result.current.openWaGroup())
  return result.current.sheet
}

describe('useSevaActions WhatsApp group', () => {
  it('member → groups, day pass → members-only gate, nobody → normal gate', () => {
    expect(waSheetFor({ isActive: true, hasAccess: true })).toBe('wa')
    expect(waSheetFor({ isActive: false, hasAccess: true })).toBe('waGate')
    expect(waSheetFor({ isActive: false, hasAccess: false })).toBe('gate')
  })
})

describe('useSevaActions Border Tax', () => {
  it('opens for a non-member too (₹25 fee on the form), no gate', () => {
    m.data = { isActive: false, hasAccess: false }
    const { result } = renderHook(() => useSevaActions())
    act(() => result.current.openBorderTax())
    expect(push).toHaveBeenCalledWith('/seva/border-tax')
    expect(result.current.sheet).toBe(null)
  })
})
