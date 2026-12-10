/**
 * Disha's screen tours (Phase 40.2). A step's text lives at `helper.<screen>.<id>` in
 * the locale files; its voice clip at /helper/<voice>/<screen>-<id>.mp3 (40.3).
 * `target` is a `data-tour` value; null = centred, no highlight. A step whose target
 * isn't on screen (e.g. no forwarded ride loaded) is skipped.
 */
export const TOURS = Object.freeze({
  feed: [
    { id: 'hello', target: null },
    { id: 'filter', target: 'feed-filter' },
    { id: 'alerts', target: 'feed-alerts' },
    { id: 'groups', target: 'feed-groups' },
    { id: 'seva', target: 'feed-seva' },
    { id: 'tabs', target: 'feed-tabs' },
    { id: 'card', target: 'ride-card' },
    { id: 'forwarded', target: 'ride-forwarded' },
    { id: 'contact', target: 'ride-contact' },
    { id: 'post', target: 'nav-post' },
    { id: 'disha', target: 'helper-button' },
  ],
})

/** The auto tour waits for this target, so it never starts over a still-loading screen. */
export const TOUR_READY = Object.freeze({ feed: 'ride-card' })

const SCREEN_PATHS = Object.freeze({ '/feed': 'feed' })

/** Tour screen for a route; null when the route has no tour (button hides, no auto-start). */
export function screenOf(pathname) {
  return SCREEN_PATHS[pathname] ?? null
}

/** One Hinglish voice for every UI language; the Punjabi voice didn't sound right (user, 2026-12-10). */
export function audioSrc(screen, id) {
  return `/helper/hinglish/${screen}-${id}.mp3`
}

const SEEN_KEY = 'ec.helper.seen'

function readSeen() {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY)) ?? []
  } catch {
    return [] // private mode / corrupt value: worst case the tour shows again
  }
}

export function isSeen(screen) {
  return readSeen().includes(screen)
}

export function markSeen(screen) {
  try {
    const seen = readSeen()
    if (!seen.includes(screen)) localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, screen]))
  } catch {
    // storage full / blocked: the tour may repeat, nothing else breaks
  }
}
