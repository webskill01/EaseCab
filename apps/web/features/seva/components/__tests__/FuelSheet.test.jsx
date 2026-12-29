import { describe, it, expect, vi, beforeAll } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { renderWithIntl } from '@/test/intl'
import { FuelSheet, SNAPS, pick } from '../FuelSheet'

beforeAll(() => {
  // jsdom has no layout: report an 800px-tall screen so peek / half / full differ.
  globalThis.ResizeObserver = class { constructor(cb) { this.cb = cb } observe() { this.cb([{ contentRect: { height: 800 } }]) } disconnect() {} }
})

const swipe = (el, y0, y1) => {
  fireEvent.touchStart(el, { touches: [{ clientY: y0 }] })
  fireEvent.touchMove(el, { touches: [{ clientY: (y0 + y1) / 2 }] })
  fireEvent.touchMove(el, { touches: [{ clientY: y1 }] })
  fireEvent.touchEnd(el, { touches: [] })
}

function setup(snap) {
  const onSnap = vi.fn()
  renderWithIntl(<FuelSheet snap={snap} onSnap={onSnap}><p>list</p></FuelSheet>)
  return { onSnap, body: screen.getByText('list').parentElement }
}

describe('FuelSheet list ↔ sheet coupling', () => {
  it('swiping the list up while folded opens the sheet fully instead of scrolling', () => {
    const { onSnap, body } = setup(SNAPS.PEEK)
    expect(body.className).toContain('overflow-hidden')
    swipe(body, 600, 560)
    expect(onSnap).toHaveBeenCalledWith(SNAPS.FULL)
  })

  it('at full: pulling down from the top folds it; a scrolled list just scrolls', () => {
    const { onSnap, body } = setup(SNAPS.FULL)
    expect(body.className).toContain('overflow-y-auto')
    body.scrollTop = 120
    swipe(body, 300, 500)
    expect(onSnap).not.toHaveBeenCalled()
    body.scrollTop = 0
    swipe(body, 300, 700)
    expect(onSnap).toHaveBeenCalledWith(SNAPS.PEEK)
  })

  it('a pull down from half drops back to peek', () => {
    const { onSnap, body } = setup(SNAPS.HALF)
    swipe(body, 400, 480)
    expect(onSnap).toHaveBeenCalledWith(SNAPS.PEEK)
  })

  it('at full: a pull that scrolls the list back to its top carries on and folds the sheet', () => {
    const { onSnap, body } = setup(SNAPS.FULL)
    body.scrollTop = 120
    fireEvent.touchStart(body, { touches: [{ clientY: 300 }] })
    fireEvent.touchMove(body, { touches: [{ clientY: 360 }] }) // list scrolling
    body.scrollTop = 0
    fireEvent.touchMove(body, { touches: [{ clientY: 380 }] })
    fireEvent.touchMove(body, { touches: [{ clientY: 520 }] })
    fireEvent.touchEnd(body, { touches: [] })
    expect(onSnap).toHaveBeenCalledWith(SNAPS.PEEK)
  })

  it('a tap on a row is not a drag', () => {
    const { onSnap, body } = setup(SNAPS.PEEK)
    swipe(body, 600, 598)
    expect(onSnap).not.toHaveBeenCalled()
  })
})

describe('pick', () => {
  const offs = { full: 132, half: 416, peek: 540 }
  it('a short pull down never springs back up', () => {
    expect(pick(offs, offs.full, offs.full + 40, 0)).toBe(SNAPS.HALF)
    expect(pick(offs, offs.half, offs.half + 30, 0)).toBe(SNAPS.PEEK)
  })
  it('a short lift moves one snap up; a tiny wobble stays put', () => {
    expect(pick(offs, offs.peek, offs.peek - 30, 0)).toBe(SNAPS.HALF)
    expect(pick(offs, offs.half, offs.half + 10, 0)).toBe(SNAPS.HALF)
  })
})
