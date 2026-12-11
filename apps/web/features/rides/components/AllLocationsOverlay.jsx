'use client'

import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useQuery } from '@tanstack/react-query'
import { Overlay, OverlayHeader } from '@/components/ui/Overlay'
import { Search, Steer, Check, Pin, X } from '@/components/ui/icons'
import { allCities } from '../services/citiesApi'
import { useNearestCity } from '@/features/notifications/hooks/useNearestCity'
import { geoDenied } from '@/features/notifications/services/geoClient'
import { PermBlockedSheet, BLOCKED_PERM } from '@/features/notifications/components/PermBlockedSheet'
import { LOCATION_CHIPS, cityToView, filterCities, groupCitiesByLetter, quickPickCities } from '../lib/allLocations'
import { readRecentCities, pushRecentCity } from '../lib/cityLock'
import { ListSkeleton } from '@/components/ui/Skeleton'

/**
 * "All Locations" overlay (design-spec §7.4): search field, pastel quick-pick chip
 * grid, then an A–Z grouped city list. Multi-select — tapping a city toggles it in/out
 * of the lock (overlay stays open, checkmarks track the set); "All cities" clears the
 * whole lock. Replaces the inline CityFilter dropdown (#6).
 *
 * @param {{
 *   selected: {id:string,name:string}[],
 *   onClose: () => void,
 *   onToggle: (city: {id:string,name:string}) => void,
 *   onClear: () => void,
 * }} props
 */
export function AllLocationsOverlay({ selected, onClose, onToggle, onClear }) {
  const t = useTranslations('rides')
  const tc = useTranslations('common')
  const locale = useLocale()
  const [q, setQ] = useState('')
  const nearest = useNearestCity()
  const [geoHelp, setGeoHelp] = useState(false)

  const { data: cities = [], isLoading } = useQuery({ queryKey: ['allCities'], queryFn: allCities, staleTime: 300000 })

  const groups = useMemo(() => groupCitiesByLetter(filterCities(cities, q, locale), locale), [cities, q, locale])
  const searching = q.trim().length > 0
  const none = selected.length === 0
  const isOn = (id) => selected.some((c) => c.id === id)
  // Stays open for multi-select. Turning a city ON records it as a recent quick pick.
  const toggle = (city) => { if (!isOn(city.id)) pushRecentCity(city.id); onToggle(city) }
  // Active cities, then recent ones; read once per open so chips don't jump while tapping.
  const [recentIds] = useState(() => [...selected.map((c) => c.id), ...readRecentCities()])
  const quickPicks = useMemo(() => quickPickCities(recentIds, cities), [recentIds, cities])
  const geoChip = LOCATION_CHIPS.find((ch) => ch.geo)

  const useMyLocation = async () => {
    const city = await nearest.locate()
    if (city && !isOn(city.id)) toggle({ id: city.id, name: city.canonicalName })
    else if (!city && (await geoDenied())) setGeoHelp(true) // blocked: explain instead of doing nothing
  }

  return (
    <Overlay onClose={onClose} label={t('filter.allLocations')}>
      <OverlayHeader title={t('filter.allLocations')} onBack={onClose} backLabel={tc('actions.back')} />
      <div className="flex-1 overflow-y-auto p-4">
        <div data-tour="filter-search" className="flex h-12 items-center gap-2.5 rounded-xl border border-ec-line bg-white px-3.5">
          <span className="inline-flex text-ec-ink40"><Search size={18} /></span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label={t('filter.searchCity')}
            className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-ec-ink outline-none"
          />
        </div>

        {/* Reset / clear. No filter → single "All cities" show-all indicator. Filtered →
            a 2-col row: left shows the active city count, right is a filled Clear button
            with a cross so its purpose is unmistakable (users couldn't find the old one). */}
        {none ? (
          !searching && (
            <button
              type="button"
              data-tour="filter-all"
              onClick={onClear}
              className="mt-3 flex h-12 w-full items-center gap-2.5 rounded-xl bg-ec-sky px-3.5 text-[14.5px] font-extrabold text-ec-blue"
            >
              <span className="inline-flex text-ec-blue"><Steer size={16} /></span>
              <span className="flex-1 text-left">{t('filter.allCities')}</span>
              <span className="inline-flex text-ec-blue"><Check size={15} /></span>
            </button>
          )
        ) : (
          <div data-tour="filter-all" className="mt-3 grid grid-cols-2 gap-2.5">
            <div className="flex h-12 items-center justify-center gap-2 rounded-xl border border-ec-line bg-white text-[14px] font-extrabold text-ec-blueInk">
              <span className="inline-flex text-ec-blue"><Pin size={16} /></span>
              {t('filter.citiesSelected', { count: selected.length })}
            </div>
            <button
              type="button"
              onClick={onClear}
              className="flex h-12 items-center justify-center gap-2 rounded-xl bg-ec-blue text-[14px] font-extrabold text-white shadow-ec-blue"
            >
              <span className="inline-flex"><X size={16} /></span>
              {t('filter.clear')}
            </button>
          </div>
        )}

        {!searching && quickPicks.length > 0 && (
          <>
            <p className="mb-2.5 mt-4 text-[12.5px] font-bold text-ec-ink60">{t('filter.quickPick')}</p>
            <div data-tour="filter-quick" className="grid grid-cols-2 gap-2.5">
              {geoChip && (
                <button
                  key="my"
                  type="button"
                  onClick={useMyLocation}
                  disabled={nearest.isLocating}
                  style={{ background: geoChip.bg, color: geoChip.fg }}
                  className="flex h-[46px] items-center justify-center rounded-xl text-[13.5px] font-extrabold uppercase tracking-wide disabled:opacity-60"
                >
                  {t('filter.myLocation')}
                </button>
              )}
              {quickPicks.map(({ city, bg, fg }) => {
                const view = cityToView(city, locale)
                const on = isOn(view.id)
                return (
                  <button
                    key={view.id}
                    type="button"
                    onClick={() => toggle(view)}
                    style={{ background: bg, color: fg }}
                    className={`flex h-[46px] items-center justify-center gap-1.5 rounded-xl text-[13.5px] font-extrabold uppercase tracking-wide ${on ? 'ring-2 ring-ec-blue ring-offset-1' : ''}`}
                  >
                    {on && <span className="inline-flex"><Check size={14} /></span>}
                    {view.name}
                  </button>
                )
              })}
            </div>
          </>
        )}

        <div className="mt-5">
          {isLoading ? (
            <ListSkeleton rows={5} />
          ) : groups.length === 0 ? (
            <p className="px-2.5 py-3 text-center text-[13px] font-medium text-ec-ink40">{t('filter.noResults')}</p>
          ) : (
            groups.map((g, i) => (
              <div key={g.letter} data-tour={i === 0 ? 'filter-list' : undefined} className="mb-4">
                <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-[10px] bg-ec-sky text-[18px] font-extrabold text-ec-blueInk">{g.letter}</div>
                <div className="grid grid-cols-2 gap-2.5">
                  {g.cities.map((c) => {
                    const on = isOn(c.id)
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggle(c)}
                        aria-pressed={on}
                        className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[13.5px] font-bold ${on ? 'bg-ec-sky text-ec-blue ring-2 ring-ec-blue' : 'border-[1.5px] border-ec-line bg-white text-ec-ink'}`}
                      >
                        {on && <span className="inline-flex"><Check size={14} /></span>}
                        {c.name}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
      {geoHelp && <PermBlockedSheet kind={BLOCKED_PERM.LOCATION} onRetry={useMyLocation} onClose={() => setGeoHelp(false)} />}
    </Overlay>
  )
}
