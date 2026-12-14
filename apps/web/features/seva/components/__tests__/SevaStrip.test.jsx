import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithIntl } from '@/test/intl'
import { SevaStrip } from '../SevaStrip'

const seva = vi.hoisted(() => ({ openBorderTax: vi.fn(), openFuel: vi.fn(), openWaGroup: vi.fn(), openRefer: vi.fn(), openPapers: vi.fn(), openChallan: vi.fn(), sheet: null, close: vi.fn(), borderTaxTag: 'free' }))
const papers = vi.hoisted(() => ({ due: 0 }))
vi.mock('../../hooks/useSevaActions', () => ({ useSevaActions: () => seva }))
vi.mock('@/features/papers/hooks/useVehicles', () => ({ useDueCount: () => papers.due }))

describe('SevaStrip', () => {
  it('shows all six services in one non-scrolling row; only Border Tax keeps a tag; Fuel opens the finder', async () => {
    renderWithIntl(<SevaStrip />)
    const buttons = screen.getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual(['FreeBorder Tax', 'Fuel / CNG', 'RC\nDetails', 'Challan', 'WhatsApp\nGroups', 'Refer & Earn'])
    expect(buttons[0].parentElement.className).toContain('grid-cols-6')
    expect(buttons[0].parentElement.className).not.toContain('overflow-x')
    await userEvent.setup().click(buttons[1])
    expect(seva.openFuel).toHaveBeenCalled()
  })

  it('RC Details shows a red due count tag and opens Papers', async () => {
    papers.due = 2
    renderWithIntl(<SevaStrip />)
    const tile = screen.getByRole('button', { name: /rc\s+details/i })
    expect(tile.textContent).toBe('2 DUERC\nDetails')
    await userEvent.setup().click(tile)
    expect(seva.openPapers).toHaveBeenCalled()
    papers.due = 0
  })

  it('Border Tax shows a green Only ₹15 to non-members, nothing while membership loads', () => {
    seva.borderTaxTag = 'fee'
    const { unmount } = renderWithIntl(<SevaStrip />)
    expect(screen.getAllByRole('button')[0].textContent).toBe('Only ₹15Border Tax')
    unmount()
    seva.borderTaxTag = null
    renderWithIntl(<SevaStrip />)
    expect(screen.getAllByRole('button')[0].textContent).toBe('Border Tax')
    seva.borderTaxTag = 'free'
  })

  it('Challan opens the challan check', async () => {
    renderWithIntl(<SevaStrip />)
    await userEvent.setup().click(screen.getByRole('button', { name: /challan/i }))
    expect(seva.openChallan).toHaveBeenCalled()
  })
})
