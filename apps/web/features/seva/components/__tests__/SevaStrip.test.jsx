import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithIntl } from '@/test/intl'
import { SevaStrip } from '../SevaStrip'

const seva = vi.hoisted(() => ({ openBorderTax: vi.fn(), openFuel: vi.fn(), openWaGroup: vi.fn(), openRefer: vi.fn(), openPapers: vi.fn(), openChallan: vi.fn(), sheet: null, close: vi.fn() }))
const papers = vi.hoisted(() => ({ due: 0 }))
vi.mock('../../hooks/useSevaActions', () => ({ useSevaActions: () => seva }))
vi.mock('@/features/papers/hooks/useVehicles', () => ({ useDueCount: () => papers.due }))

describe('SevaStrip', () => {
  it('shows all six services in one non-scrolling row; Fuel is tagged new and opens the finder', async () => {
    renderWithIntl(<SevaStrip />)
    const buttons = screen.getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual(['FreeBorder Tax', 'NewFuel / CNG', 'NewRC\nDetails', 'NewChallan', 'WhatsApp\nGroups', 'Refer & Earn'])
    expect(buttons[0].parentElement.className).toContain('grid-cols-6')
    expect(buttons[0].parentElement.className).not.toContain('overflow-x')
    await userEvent.setup().click(buttons[1])
    expect(seva.openFuel).toHaveBeenCalled()
  })

  it('RC Details shows a red due count instead of NEW and opens Papers', async () => {
    papers.due = 2
    renderWithIntl(<SevaStrip />)
    const tile = screen.getByRole('button', { name: /rc\s+details/i })
    expect(tile.textContent).toBe('2 DUERC\nDetails')
    await userEvent.setup().click(tile)
    expect(seva.openPapers).toHaveBeenCalled()
    papers.due = 0
  })

  it('Challan opens the challan check', async () => {
    renderWithIntl(<SevaStrip />)
    await userEvent.setup().click(screen.getByRole('button', { name: /challan/i }))
    expect(seva.openChallan).toHaveBeenCalled()
  })
})
