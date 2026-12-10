'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { ANALYTICS_EVENT } from '@easecab/shared'
import { track } from '@/features/analytics/lib/analytics'
import { TOURS, TOUR_READY, screenOf, isSeen, markSeen } from '../lib/tours'
import { TourOverlay } from './TourOverlay'

const AUTO_POLL_MS = 1500 // wait for the screen to settle and any sheet/popup to close
const AUTO_MAX_TRIES = 40 // ~1 min, then give up until the next visit

const HelperContext = createContext({ screen: null, start: () => {} })

/** `{ screen, start(screen) }` for the top-bar Disha button. */
export function useHelper() {
  return useContext(HelperContext)
}

/**
 * Runs Disha's tours. First visit to a screen with a tour → it starts by itself once no
 * sheet/popup (aria-modal) is open; the top-bar button replays it any time.
 */
export function HelperProvider({ children }) {
  const pathname = usePathname()
  const screen = screenOf(pathname)
  const [tour, setTour] = useState(null) // { screen, index }

  const start = useCallback((s, auto = false) => {
    if (!TOURS[s]) return
    markSeen(s)
    track(ANALYTICS_EVENT.TOUR_STARTED, { screen: s, auto })
    setTour({ screen: s, index: 0 })
  }, [])

  useEffect(() => {
    const leave = () => setTour(null) // leaving the screen ends its tour
    // navigator.webdriver: e2e runs + bots never get the auto tour (it would cover the screen)
    if (!screen || isSeen(screen) || navigator.webdriver) return leave
    let tries = 0
    const id = setInterval(() => {
      tries += 1
      if (tries > AUTO_MAX_TRIES) return clearInterval(id)
      if (document.querySelector('[aria-modal="true"]') || !document.querySelector(`[data-tour="${TOUR_READY[screen]}"]`)) return undefined
      clearInterval(id)
      start(screen, true)
      return undefined
    }, AUTO_POLL_MS)
    return () => { clearInterval(id); leave() }
  }, [screen, start])

  const steps = tour ? TOURS[tour.screen] : null
  const end = (finished) => {
    track(finished ? ANALYTICS_EVENT.TOUR_FINISHED : ANALYTICS_EVENT.TOUR_SKIPPED, { screen: tour.screen, step: steps[tour.index].id })
    setTour(null)
  }
  const next = () => (tour.index + 1 >= steps.length ? end(true) : setTour({ ...tour, index: tour.index + 1 }))

  return (
    <HelperContext.Provider value={{ screen, start }}>
      {children}
      {tour && (
        <TourOverlay key={tour.index} screen={tour.screen} step={steps[tour.index]} index={tour.index} total={steps.length} onNext={next} onSkip={() => end(false)} />
      )}
    </HelperContext.Provider>
  )
}
