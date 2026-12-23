import { describe, it, expect, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { IOS_BROWSER, installSnoozed, installSteps, iosBrowser, snoozeInstall } from '../iosInstall'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'

describe('iosBrowser', () => {
  it.each([
    ['iOS 27 Safari (OS number frozen at 18)', `${IPHONE} Version/27.2 Mobile/15E148 Safari/604.1`, IOS_BROWSER.SAFARI_27],
    ['iOS 26 Safari', `${IPHONE} Version/26.2 Mobile/15E148 Safari/604.1`, IOS_BROWSER.SAFARI_26],
    ['iOS 18 Safari', `${IPHONE} Version/18.3 Mobile/15E148 Safari/604.1`, IOS_BROWSER.SAFARI_OLD],
    ['iPad (says Macintosh)', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/27.0 Safari/605.1.15', IOS_BROWSER.SAFARI_OLD, 5],
    ['Mac computer', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/27.0 Safari/605.1.15', IOS_BROWSER.NOT_IOS, 0],
    ['Android', 'Mozilla/5.0 (Linux; Android 14) Chrome/143.0 Mobile Safari/537.36', IOS_BROWSER.NOT_IOS, 5],
    ['Chrome', `${IPHONE} CriOS/143.0 Mobile/15E148 Safari/604.1`, IOS_BROWSER.CHROME],
    ['in-app WebView (no Version/Safari)', `${IPHONE} Mobile/15E148`, IOS_BROWSER.OTHER],
    ['Instagram', `${IPHONE} Mobile/15E148 Instagram 400.0`, IOS_BROWSER.OTHER],
    ['Firefox', `${IPHONE} FxiOS/140.0 Mobile/15E148 Safari/604.1`, IOS_BROWSER.OTHER],
  ])('%s', (_name, ua, want, touch = 5) => expect(iosBrowser(ua, touch)).toBe(want))
})

it('every step of every browser has copy in all four languages', () => {
  for (const locale of ['en', 'hi', 'pa', 'hinglish']) {
    const { install } = JSON.parse(fs.readFileSync(path.resolve(`public/locales/${locale}/common.json`), 'utf8'))
    for (const b of Object.values(IOS_BROWSER)) for (const id of installSteps(b)) expect(install.steps[id], `${locale}.${id}`).toBeTruthy()
  }
})

describe('snooze', () => {
  beforeEach(() => localStorage.clear())
  it('hides the card for 7 days, then shows it again', () => {
    const day = 24 * 60 * 60 * 1000
    const now = Date.now()
    expect(installSnoozed(now)).toBe(false)
    snoozeInstall(now)
    expect(installSnoozed(now + 6 * day)).toBe(true)
    expect(installSnoozed(now + 8 * day)).toBe(false)
  })
})
