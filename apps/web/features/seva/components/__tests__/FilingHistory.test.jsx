import { describe, it, expect } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import { renderWithIntl } from '@/test/intl'
import { FilingHistory } from '../FilingHistory'

const at = '2026-12-04T03:00:00Z'
const filings = [
  { id: '1', vehicleNo: 'PB01A1111', stateCd: 'HP', status: 'paid', taxPaise: 23000, taxFrom: at },
  { id: '2', vehicleNo: 'PB01B2222', stateCd: 'HR', status: 'failed', taxPaise: null, taxFrom: at },
  { id: '3', vehicleNo: 'PB01C3333', stateCd: 'UP', status: 'awaiting_payment', taxPaise: 15000, taxFrom: at },
]

describe('FilingHistory filter chips', () => {
  it('shows all, then only the picked status group', () => {
    renderWithIntl(<FilingHistory filings={filings} onOpen={() => {}} />)
    expect(screen.getAllByRole('article')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Failed' }))
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.getByText(/PB01B2222/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pending' }))
    expect(screen.getByText(/PB01C3333/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Success' }))
    expect(screen.getByText(/PB01A1111/)).toBeInTheDocument()
  })
})
