import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { TOURS, screenOf, audioSrc, isSeen, markSeen } from '../tours'

const helperJson = (l) => JSON.parse(readFileSync(`public/locales/${l}/helper.json`, 'utf8'))

describe('tours', () => {
  beforeEach(() => localStorage.clear())

  it('maps routes to screens', () => {
    expect(screenOf('/feed')).toBe('feed')
    expect(screenOf('/profile')).toBeNull()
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
})
