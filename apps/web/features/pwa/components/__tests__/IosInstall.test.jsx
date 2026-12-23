import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, fireEvent, waitFor } from '@testing-library/react'
import { renderWithIntl } from '@/test/intl'
import { IosInstallAlertHint, IosInstallCard, IosInstallCta } from '../IosInstall'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15'
const SAFARI = `${IPHONE} Version/27.2 Mobile/15E148 Safari/604.1`
const setUa = (ua, standalone = false) => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
  Object.defineProperty(navigator, 'standalone', { value: standalone, configurable: true })
}
const setNav = (key, value) => Object.defineProperty(navigator, key, { value, configurable: true })

beforeEach(() => localStorage.clear())
afterEach(() => { vi.restoreAllMocks(); delete navigator.share; delete navigator.clipboard; delete navigator.standalone })

describe('IosInstallCard', () => {
  it('hidden on Android and in the installed app', () => {
    setUa('Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile')
    const { unmount } = renderWithIntl(<IosInstallCard />)
    expect(screen.queryByText('Install EaseCab on iPhone')).toBeNull()
    unmount()
    setUa(SAFARI, true)
    renderWithIntl(<IosInstallCard />)
    expect(screen.queryByText('Install EaseCab on iPhone')).toBeNull()
  })
  it('"Not now" hides it and it stays hidden on the next visit', () => {
    setUa(SAFARI)
    const { unmount } = renderWithIntl(<IosInstallCard />)
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByText('Install EaseCab on iPhone')).toBeNull()
    unmount()
    renderWithIntl(<IosInstallCard />)
    expect(screen.queryByText('Install EaseCab on iPhone')).toBeNull()
  })
  it('opens the steps; the shortcut opens the Share menu and a closed menu is not an error', async () => {
    setUa(SAFARI)
    const share = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' }))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setNav('share', share)
    renderWithIntl(<IosInstallCard />)
    fireEvent.click(screen.getByRole('button', { name: 'Show me how' }))
    expect(screen.getByRole('dialog', { name: 'Install EaseCab on iPhone' })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: 'Open Share menu' }))
    await waitFor(() => expect(share).toHaveBeenCalledWith({ title: 'EaseCab', url: window.location.origin }))
    expect(warn).not.toHaveBeenCalled()
  })
})

it('no Share support → the steps show without the shortcut', () => {
  setUa(SAFARI)
  renderWithIntl(<IosInstallCta />)
  fireEvent.click(screen.getByRole('button', { name: /install on\s*iphone/i }))
  expect(screen.getAllByRole('listitem')).toHaveLength(5)
  expect(screen.queryByRole('button', { name: 'Open Share menu' })).toBeNull()
})

it('home page button shows on Android too and says to do it on the iPhone', () => {
  setUa('Mozilla/5.0 (Linux; Android 14) Chrome/143.0 Mobile Safari/537.36')
  setNav('share', vi.fn())
  renderWithIntl(<IosInstallCta />)
  fireEvent.click(screen.getByRole('button', { name: /install on\s*iphone/i }))
  expect(screen.getByText('Do these steps on the iPhone.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Open Share menu' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument()
})

it('in-app browser → copy the link and move to Safari, never the Share shortcut', async () => {
  setUa(`${IPHONE} Mobile/15E148 Instagram 400.0`)
  const writeText = vi.fn().mockResolvedValue()
  setNav('clipboard', { writeText })
  setNav('share', vi.fn())
  renderWithIntl(<IosInstallAlertHint />)
  fireEvent.click(screen.getByRole('button', { name: /show me how/i }))
  expect(screen.queryByRole('button', { name: 'Open Share menu' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
  expect(await screen.findByText('Link copied. Now open Safari')).toBeInTheDocument()
  expect(writeText).toHaveBeenCalledWith(window.location.origin)
})
