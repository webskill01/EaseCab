import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi } from 'vitest'

/** Runs the real worker file against a fake `self` and returns how many alerts it showed. */
async function push(data, { visible, userAgent = 'Android' }) {
  const on = {}
  const showNotification = vi.fn(async () => {})
  const win = { visibilityState: visible ? 'visible' : 'hidden', postMessage: (_, [port]) => port.postMessage({ played: true }) }
  const self = {
    location: { search: '' }, navigator: { userAgent }, registration: { showNotification },
    clients: { matchAll: async () => [win] }, addEventListener: (name, fn) => { on[name] = fn },
  }
  const code = readFileSync(join(process.cwd(), 'public/firebase-messaging-sw.js'), 'utf8')
  new Function('self', 'importScripts', 'firebase', code)(self, () => {}, { initializeApp: () => {} })
  let done
  on.push({ data: { json: () => ({ data }) }, waitUntil: (p) => { done = p } })
  await done
  return showNotification.mock.calls.length
}

describe('push worker', () => {
  it('no ride alert while the app is on screen; everything else still shows', async () => {
    expect(await push({ type: 'new_ride' }, { visible: true })).toBe(0)
    expect(await push({ type: 'new_ride' }, { visible: false })).toBe(1)
    expect(await push({ type: 'border_tax_action' }, { visible: true })).toBe(1)
    expect(await push({ type: 'new_ride' }, { visible: true, userAgent: 'iPhone' })).toBe(1) // iOS drops silent pushes
  })
})
