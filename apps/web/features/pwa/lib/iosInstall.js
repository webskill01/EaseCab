/**
 * iPhone "Add to Home Screen" help. iOS has no install API (no beforeinstallprompt), so
 * we show the taps for the browser in hand. Steps: Apple's iPhone guide + Chrome help, Dec 2026.
 */
export const IOS_BROWSER = Object.freeze({
  SAFARI_27: 'safari27', // Share sits behind the three-line Page Menu button
  SAFARI_26: 'safari26', // …behind the ••• button
  SAFARI_OLD: 'safariOld', // Share button is on the toolbar (also iPad)
  CHROME: 'chrome', // Share button at the right of the address bar
  OTHER: 'other', // in-app browsers (WhatsApp, Instagram…): must move to Safari first
  NOT_IOS: 'notIos', // the home page button shows to everyone: steps to do on the iPhone
})

/** Read "Version/NN", never "iPhone OS NN": Safari froze the OS number at 18 from iOS 26 on. */
export function iosBrowser(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints) {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1) // iPadOS says Mac
  if (!ios) return IOS_BROWSER.NOT_IOS
  if (/CriOS\//.test(ua)) return IOS_BROWSER.CHROME
  const version = Number(/Version\/(\d+)/.exec(ua)?.[1])
  if (!version || !/Safari\//.test(ua) || /FxiOS|EdgiOS|OPT\/|DuckDuckGo|GSA\/|Instagram|FBA[NV]/.test(ua)) return IOS_BROWSER.OTHER
  if (!/iPhone|iPod/.test(ua) || version < 26) return IOS_BROWSER.SAFARI_OLD
  return version === 26 ? IOS_BROWSER.SAFARI_26 : IOS_BROWSER.SAFARI_27
}

const ADD = ['addToHome', 'confirm']
/** Step keys (common.install.steps.*) in tap order; every list ends by opening the app. */
const STEPS = Object.freeze({
  [IOS_BROWSER.SAFARI_27]: ['menuLines', 'share', ...ADD, 'open'],
  [IOS_BROWSER.SAFARI_26]: ['menuDots', 'share', ...ADD, 'open'],
  [IOS_BROWSER.SAFARI_OLD]: ['shareButton', ...ADD, 'open'],
  [IOS_BROWSER.CHROME]: ['shareChrome', ...ADD, 'open'],
  [IOS_BROWSER.OTHER]: ['copyLink', 'pasteSafari'],
  [IOS_BROWSER.NOT_IOS]: ['openSafari', 'menuLines', 'share', ...ADD, 'open'],
})
export function installSteps(browser) { return STEPS[browser] }

const SNOOZE_KEY = 'ec_ios_install_snoozed'
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000

export function installSnoozed(now = Date.now()) {
  try { return now - Number(localStorage.getItem(SNOOZE_KEY) || 0) < SNOOZE_MS } catch { return false }
}
export function snoozeInstall(now = Date.now()) {
  try { localStorage.setItem(SNOOZE_KEY, String(now)) } catch { /* storage blocked — the card just returns next visit */ }
}
