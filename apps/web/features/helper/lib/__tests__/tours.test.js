import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { TOURS, TOUR_READY, screensOf, visibleSteps, audioSrc, isSeen, markSeen } from '../tours'

const helperJson = (l) => JSON.parse(readFileSync(`public/locales/${l}/helper.json`, 'utf8'))

describe('tours', () => {
  beforeEach(() => localStorage.clear())

  it('maps routes to screens', () => {
    expect(screensOf('/feed')).toEqual(['feed', 'groups', 'duties'])
    expect(screensOf('/seva/papers/abc')).toEqual(['paper'])
    expect(screensOf('/profile/edit')).toEqual([])
    for (const x of Object.keys(TOURS)) expect(TOUR_READY[x], x).toBeTruthy()
    for (const x of Object.values(TOURS).flat()) expect(x.screen, 'screen is set by visibleSteps only').toBeUndefined()
  })

  it('drops steps whose target is not on screen', () => {
    document.body.innerHTML = '<div data-tour="papers-empty"></div>'
    expect(visibleSteps(['papers']).map((x) => `${x.screen}.${x.id}`)).toEqual(['papers.empty'])
    document.body.innerHTML = ''
  })

  it('uses the one Hinglish voice', () => {
    expect(audioSrc('feed', 'hello')).toBe('/helper/hinglish/feed-hello.mp3')
  })

  it('remembers seen screens and survives junk storage', () => {
    expect(isSeen('feed')).toBe(false)
    markSeen('feed')
    expect(isSeen('feed')).toBe(true)
    localStorage.setItem('ec.helper.seen', '{bad')
    expect(isSeen('feed')).toBe(false)
  })

  it('has a line for every step in every locale', () => {
    for (const l of ['en', 'hi', 'hinglish', 'pa']) {
      const m = helperJson(l)
      for (const [screen, steps] of Object.entries(TOURS)) for (const s of steps) expect(m[screen][s.id], `${l} ${screen}.${s.id}`).toBeTruthy()
    }
  })

  it('has a voice clip for every step', () => {
    for (const [screen, steps] of Object.entries(TOURS)) for (const x of steps) expect(existsSync(`public${audioSrc(screen, x.id)}`), `${screen}-${x.id}`).toBe(true)
  })
})
