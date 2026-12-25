'use client'

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { ANALYTICS_EVENT } from '@easecab/shared'
import { track } from '@/features/analytics/lib/analytics'
import { SHEET_TOURS, screensOf, currentScreens, visibleSteps, isReady, isSeen, markSeen, setTourOn } from '../lib/tours'
import { TourOverlay } from './TourOverlay'

const AUTO_POLL_MS = 1500 // how often to look for a tour that is ready to start

const HelperContext = createContext({ hasTour: false, replay: () => {} })

/** `{ hasTour, replay() }` for the top-bar Disha button. */
export function useHelper() {
  return useContext(HelperContext)
}

/** First unseen tour on this route whose ready target is showing (page tours wait for sheets to close). */
function dueTour(pageTours) {
  const modalOpen = !!document.querySelector('[aria-modal="true"]')
  const pick = (list, inModal) => list.find((x) => !isSeen(x) && (inModal || !modalOpen) && isReady(x))
  return pick(SHEET_TOURS, true) ?? pick(pageTours, false) ?? null
}

/**
 * Runs Disha's tours. Each tour starts by itself the first time its screen (or tab, or
 * sheet) is showing; the top-bar button replays the tour of what is on screen.
 */
export function HelperProvider({ children }) {
  const pathname = usePathname()
  const pageTours = screensOf(pathname)
  const [tour, setTour] = useState(null) // { steps, index }
  const busy = useRef(false)
  const running = tour !== null
  useEffect(() => { setTourOn(running); return () => setTourOn(false) }, [running])

  const start = (screens, auto) => {
    const steps = visibleSteps(screens)
    if (!steps.length) return
    screens.forEach(markSeen)
    busy.current = true
    track(ANALYTICS_EVENT.TOUR_STARTED, { screen: screens.join('+'), auto })
    setTour({ steps, index: 0 })
  }

  const key = pageTours.join(',')
  useEffect(() => {
    const leave = () => { busy.current = false; setTour(null) } // leaving the route ends its tour
    // navigator.webdriver: e2e runs + bots never get auto tours (they would cover the screen)
    if (navigator.webdriver) return leave
    const id = setInterval(() => {
      if (busy.current) return
      const due = dueTour(pageTours)
      if (due) start([due], true)
    }, AUTO_POLL_MS)
    return () => { clearInterval(id); leave() }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps -- pageTours derives from key; start only touches setters + a ref

  const end = (finished) => {
    track(finished ? ANALYTICS_EVENT.TOUR_FINISHED : ANALYTICS_EVENT.TOUR_SKIPPED, { screen: tour.steps[tour.index].screen, step: tour.steps[tour.index].id })
    busy.current = false
    setTour(null)
  }
  const next = () => (tour.index + 1 >= tour.steps.length ? end(true) : setTour({ ...tour, index: tour.index + 1 }))
  const sheets = () => SHEET_TOURS.filter(isReady)
  const replay = () => start(sheets().length ? sheets() : currentScreens(pathname), false) // an open sheet/overlay wins

  return (
    <HelperContext.Provider value={{ hasTour: pageTours.length > 0, replay }}>
      {children}
      {tour && (
        <TourOverlay
          key={tour.index}
          screen={tour.steps[tour.index].screen}
          step={tour.steps[tour.index]}
          index={tour.index}
          total={tour.steps.length}
          onNext={next}
          onSkip={() => end(false)}
        />
      )}
    </HelperContext.Provider>
  )
}
