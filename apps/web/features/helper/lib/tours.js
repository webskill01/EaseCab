/**
 * Disha's screen tours (Phase 40). A step's text lives at `helper.<screen>.<id>` in the
 * locale files; its voice clip at /helper/hinglish/<screen>-<id>.mp3.
 * `target` is a `data-tour` value; null = centred, no highlight. Steps whose target isn't
 * on screen are dropped when the tour starts: that is how variants work (one banner kind,
 * an empty-state step instead of the list steps). `padTop` nudges the ring's top edge
 * (negative = inside the target) where it would touch the row above.
 */
const s = (id, target, extra) => ({ id, target, ...extra })

export const TOURS = Object.freeze({
  feed: [
    s('hello', null), s('filter', 'feed-filter'), s('alerts', 'feed-alerts'), s('groups', 'feed-groups'),
    s('seva', 'feed-seva', { padTop: -8 }), s('tabs', 'feed-tabs'), s('pass', 'pass-chip'),
    s('bannerJoin', 'feed-banner-join'), s('bannerExpired', 'feed-banner-expired'),
    s('bannerEnding', 'feed-banner-ending'), s('bannerPass', 'feed-banner-pass'),
    s('card', 'ride-card'), s('forwarded', 'ride-forwarded'), s('contact', 'ride-contact'),
    s('post', 'nav-post'), s('disha', 'helper-button'),
  ],
  duties: [s('poster', 'ride-poster'), s('profile', 'ride-poster-profile'), s('contact', 'ride-contact')],
  contact: [s('warning', 'contact-warning'), s('buttons', 'contact-buttons')],
  paygate: [s('join', 'paygate-join'), s('renew', 'paygate-renew')],
  filter: [s('search', 'filter-search'), s('all', 'filter-all'), s('quick', 'filter-quick'), s('list', 'filter-list')],
  poster: [s('top', 'poster-top'), s('about', 'poster-about'), s('report', 'poster-report')],
  groups: [s('intro', null), s('all', 'group-all'), s('duties', 'group-duties'), s('chips', 'group-chips'), s('add', 'group-add'), s('edit', 'group-edit'), s('back', 'feed-groups')],
  thread: [s('message', 'thread-msg'), s('older', 'thread-older')],
  seva: [
    s('intro', null), s('bordertax', 'seva-bordertax'), s('wa', 'seva-wagroup'), s('refer', 'seva-refer'),
    s('fuel', 'seva-fuel'), s('papers', 'seva-papers'), s('challan', 'seva-challan'),
  ],
  bordertax: [s('intro', null), s('vehicle', 'bt-vehicle'), s('state', 'bt-state'), s('history', 'bt-history')],
  // The rest of the form opens once cab + state are in; distance only for Haryana. Each part plays when it appears.
  bordertaxform: [
    s('last', 'bt-last'), s('period', 'bt-period'), s('dates', 'bt-dates'), s('declare', 'bt-declare'),
    s('fee', 'bt-fee'), s('pay', 'bt-pay'),
  ],
  btdistance: [s('distance', 'bt-distance')],
  fuel: [s('mode', 'fuel-mode'), s('type', 'fuel-type'), s('locate', 'fuel-locate'), s('list', 'fuel-list'), s('add', 'fuel-add')],
  papers: [s('card', 'papers-card'), s('others', 'papers-others'), s('add', 'papers-add'), s('empty', 'papers-empty')],
  paper: [s('refresh', 'paper-refresh'), s('card', 'paper-card'), s('attention', 'paper-attention'), s('bell', 'paper-bell')],
  challans: [s('total', 'challans-total'), s('card', 'challans-card'), s('add', 'challans-add'), s('empty', 'challans-empty')],
  challan: [s('recheck', 'challan-recheck'), s('item', 'challan-item'), s('paid', 'challan-paid'), s('none', 'challan-none')],
  post: [
    s('tabs', 'post-tabs'), s('gate', 'post-gate'), s('route', 'post-route'), s('details', 'post-details'),
    s('contact', 'post-contact'), s('submit', 'post-submit'),
  ],
  mine: [s('tabs', 'mine-tabs'), s('actions', 'mine-actions'), s('contacted', 'mine-contacted'), s('empty', 'mine-empty')],
  alerts: [s('master', 'alerts-master'), s('geo', 'alerts-geo'), s('bubble', 'alerts-bubble'), s('sound', 'alerts-sound'), s('battery', 'alerts-battery')],
  membership: [s('status', 'mem-status'), s('plans', 'mem-plans'), s('pass', 'mem-pass'), s('pay', 'mem-pay'), s('history', 'mem-history')],
  refer: [
    s('ring', 'refer-ring'), s('link', 'refer-how'), s('paid', 'refer-how'), s('share', 'refer-share'),
    s('list', 'refer-list'), s('history', 'refer-history'),
  ],
  profile: [s('banner', 'profile-banner'), s('stats', 'profile-stats'), s('about', 'profile-about'), s('menu', 'profile-menu')],
})

/**
 * A tour auto-starts once its ready target is on screen (never over a still-loading screen).
 * One path can host several tours (Feed / Group Mode / Driver Duties tab); the ready target
 * says which one the user is looking at. A list = any of them (variants, empty states).
 */
export const TOUR_READY = Object.freeze({
  feed: 'ride-card', groups: 'group-all', duties: 'ride-poster', thread: 'thread-msg',
  contact: 'contact-warning', filter: 'filter-search', paygate: ['paygate-join', 'paygate-renew'], poster: 'poster-top',
  seva: 'seva-bordertax', bordertax: 'bt-vehicle', bordertaxform: 'bt-dates', btdistance: 'bt-distance', fuel: 'fuel-mode',
  papers: ['papers-card', 'papers-empty'], paper: 'paper-refresh', challans: ['challans-card', 'challans-empty'], challan: 'challan-recheck',
  post: 'post-tabs', mine: 'mine-tabs', alerts: 'alerts-master', membership: 'mem-status',
  refer: 'refer-ring', profile: 'profile-stats',
})

/** Sheets that open over any screen; they run inside a modal, so the no-modal wait is skipped. */
export const SHEET_TOURS = Object.freeze(['contact', 'paygate', 'filter'])

// Order matters: the replay button plays the first tour whose ready target is showing.
/** Fired on window as each step starts (detail = its data-tour target). */
export const TOUR_STEP_EVENT = 'ec:tour-step'

/** Fired on window when a tour ends: lists let in the rows they held back. */
export const TOUR_END_EVENT = 'ec:tour-end'
let tourOn = false
/** True while Disha explains something: lists hold back new rows so her ring stays in place. */
export const isTourOn = () => tourOn
export function setTourOn(on) {
  if (tourOn && !on) window.dispatchEvent(new Event(TOUR_END_EVENT))
  tourOn = on
}

const SCREEN_PATHS = Object.freeze([
  [/^\/feed$/, ['feed', 'groups', 'duties']],
  [/^\/feed\/g\/[^/]+$/, ['thread']],
  [/^\/u\/[^/]+$/, ['poster']],
  [/^\/seva$/, ['seva']],
  [/^\/seva\/border-tax$/, ['bordertax', 'bordertaxform', 'btdistance']],
  [/^\/seva\/fuel$/, ['fuel']],
  [/^\/seva\/papers$/, ['papers']],
  [/^\/seva\/papers\/[^/]+$/, ['paper']],
  [/^\/seva\/challan$/, ['challans']],
  [/^\/seva\/challan\/[^/]+$/, ['challan']],
  [/^\/post$/, ['post']],
  [/^\/mine$/, ['mine']],
  [/^\/notifications$/, ['alerts']],
  [/^\/membership$/, ['membership']],
  [/^\/refer$/, ['refer']],
  [/^\/profile$/, ['profile']],
])

/** Tours that can run on a route (page tours, then the sheets); [] = no tour, button hides. */
export function screensOf(pathname) {
  const hit = SCREEN_PATHS.find(([re]) => re.test(pathname ?? ''))
  return hit ? hit[1] : []
}

/** Is the element with this data-tour value in the page? */
export function onScreen(target) {
  return typeof document !== 'undefined' && !!document.querySelector(`[data-tour="${target}"]`)
}

/** Is this tour's screen showing (any of its ready targets)? */
export function isReady(screen) {
  return [].concat(TOUR_READY[screen] ?? []).some(onScreen)
}

/** The page tours showing right now, in order (replay button: Feed + Driver Duties tab, all Border Tax parts). */
export function currentScreens(pathname) {
  return screensOf(pathname).filter(isReady)
}

/** The tours' steps (each tagged with its screen) minus those whose target isn't on screen (variants, empty states). */
export function visibleSteps(screens) {
  return screens.flatMap((screen) => (TOURS[screen] ?? []).filter((st) => !st.target || onScreen(st.target)).map((st) => ({ ...st, screen })))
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
