'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { env } from '@/config/env'
import { useRidesFeed, FEED_SUB } from '../hooks/useRidesFeed'
import { useCityFilter } from '../hooks/useCityFilter'
import { getMembership } from '@/features/subscription/services/subscriptionApi'
import { countVerifiedRides } from '../services/ridesApi'
import { membershipView, hasAppAccess, MEMBERSHIP_STATE } from '@/features/subscription/lib/membership'
import { SubTabs } from './SubTabs'
import { CityFilter } from './CityFilter'
import { FeedBanner } from './FeedBanner'
import { LatePaidPopup } from '@/features/seva/components/LatePaidPopup'
import { NotificationsButton } from './NotificationsButton'
import { SevaStrip } from '@/features/seva/components/SevaStrip'
import { PromoSheet } from './PromoSheet'
import { PROMOS, activePromo, shouldPopup, readPromoState, markPromo, istDay } from '../lib/promos'
import { RideCard } from './RideCard'
import { RideCardSkeleton, CatchingUp, EmptyFeed } from './FeedStates'
import { NewRidesPill } from './NewRidesPill'
import { ContactSheet } from './ContactSheet'
import { ReportSheet } from './ReportSheet'
import { ConfirmSheet } from './ConfirmSheet'
import { useOwnPostActions } from '../hooks/useOwnPostActions'
import { useModeratorDelete } from '../hooks/useModeratorDelete'
import { useProfile } from '@/features/profile/hooks/useProfile'
import { useGroupMode } from '@/features/groupMode/hooks/useGroupMode'
import { GroupModeToggle } from '@/features/groupMode/components/GroupModeToggle'
import { GROUP_KEY } from '@/features/groupMode/lib/groupView'
import { GroupListScreen } from '@/features/groupMode/components/GroupListScreen'
import { useRideViewTracker } from '@/features/notifications/hooks/useRideViewTracker'
import { useEnableAlerts } from '@/features/notifications/hooks/useEnableAlerts'
import { useSyncPushToken } from '@/features/notifications/hooks/useSyncPushToken'
import { useSyncGeoCity } from '@/features/notifications/hooks/useSyncGeoCity'
import { NotificationPrePrompt } from '@/features/notifications/components/NotificationPrePrompt'
import { IosInstallCard } from '@/features/pwa/components/IosInstall'
import { permissionState, shouldShowPrePrompt } from '@/features/notifications/lib/pushFlow'
import { isPrePromptDismissed, dismissPrePrompt } from '@/features/notifications/lib/pushStorage'

const DUTIES_COUNT_POLL_MS = 30000
// Experiment (2026-11-15): the filter/Seva/tabs header scrolls away with the rides
// (full-screen list) and comes back at the very top. false = old fixed header.
const HEADER_SCROLLS_AWAY = true

/**
 * Rides feed — the hero surface (SCREENS §2). Composes the sub-tabs, the live
 * city-filter lock, the membership banner, the live SSE-driven card list with all
 * states, the new-rides pill, and the contact soft-gate sheet. The TopBar + bottom
 * nav are app chrome (rendered by the layout / future steps).
 */
/** An alert tap lands on /feed?g=<group>: in Group Mode, open that group's chat. */
function useOpenAlertGroup(gm) {
  const router = useRouter()
  useEffect(() => {
    if (!gm.ready) return
    const g = new URLSearchParams(window.location.search).get('g')
    if (!g || !gm.on) return
    // A city the driver never added as a group (alerts can cover more cities) → All Mix Duty.
    const known = g === GROUP_KEY.DUTIES || gm.groups.some((x) => x.cityId === g)
    // Drop ?g from the feed entry, then push the chat: Back returns to the group list, not a loop.
    window.history.replaceState(window.history.state, '', '/feed')
    router.push(`/feed/g/${encodeURIComponent(known ? g : GROUP_KEY.ALL)}`)
  }, [gm.ready, gm.on, gm.groups, router])
}

// Mode shown last (module scope outlives the route): the fade plays on first load and on a
// mode switch only — coming back from a group chat must not look like a reload.
let shownMode = null
function ModeView({ mode, children }) {
  const [fade] = useState(() => shownMode !== mode)
  useEffect(() => { shownMode = mode }, [mode])
  return <div className={`flex min-h-0 flex-1 flex-col ${fade ? 'animate-ec-fade' : ''}`}>{children}</div>
}

export function FeedScreen() {
  // Group Mode (Phase 31, paid): the WhatsApp-style chat list replaces the feed.
  const gm = useGroupMode()
  useOpenAlertGroup(gm)
  // Membership ran out with Group Mode on → save it off, so a renewal opens the normal app.
  const { enabled, expired, saving, put } = gm
  useEffect(() => { if (enabled && expired && !saving) put({ enabled: false }) }, [enabled, expired]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!gm.ready) return <div className="flex-1 bg-white" />
  return (
    <ModeView key={gm.on ? 'groups' : 'feed'} mode={gm.on ? 'groups' : 'feed'}>
      {gm.on ? <GroupListScreen /> : <ClassicFeed />}
    </ModeView>
  )
}

function ClassicFeed() {
  const router = useRouter()
  const [sub, setSub] = useState(FEED_SUB.RIDES)
  const headerRef = useRef(null)
  const [contactRideVM, setContactRideVM] = useState(null)
  const [reportRideVM, setReportRideVM] = useState(null)
  const tMine = useTranslations('mine')
  const profile = useProfile().data
  const meId = profile?.id
  const mod = useModeratorDelete()
  const own = useOwnPostActions()
  const ownerProps = { onMarkDone: own.askDone, onRepost: own.repost, onDelete: own.askDelete }

  // Feed filter = alert cities (one server-side list, empty = All rides).
  const { selected: selectedCities, toggle: toggleCity, clear: clearCities } = useCityFilter()

  const feed = useRidesFeed({ sub, cityIds: selectedCities.map((c) => c.id), headerRef: HEADER_SCROLLS_AWAY ? headerRef : null })

  // Driver Duties tab badge. Posted rides have no SSE, so poll (also refetches on focus).
  const cityKey = selectedCities.map((c) => c.id).join(',')
  const dutiesCountQuery = useQuery({
    queryKey: ['dutiesCount', cityKey || 'all'],
    queryFn: () => countVerifiedRides({ cityIds: cityKey ? cityKey.split(',') : [] }),
    refetchInterval: DUTIES_COUNT_POLL_MS,
  })

  const membershipQuery = useQuery({ queryKey: ['membership'], queryFn: getMembership, staleTime: 300000 })
  // Until the query resolves, `data` is undefined → membershipView() would read it
  // as EXPIRED and flash the red banner. Hold a neutral state while loading.
  const membership = membershipQuery.data ? membershipView(membershipQuery.data) : { state: null }

  const goMembership = () => router.push('/membership')

  // Push pre-prompt (Step 23): count viewed cards; once enough are seen and the OS
  // permission is still undecided, surface the soft pre-prompt. Either action closes it.
  const [prePromptOpen, setPrePromptOpen] = useState(true)
  const alerts = useEnableAlerts()
  useSyncPushToken() // re-mint + re-register the token on load when permission is already granted
  useSyncGeoCity() // geo alerts follow the driver's current city
  const tracker = useRideViewTracker({ enabled: prePromptOpen })
  const showPrePrompt =
    prePromptOpen &&
    shouldShowPrePrompt({ viewedCount: tracker.viewedCount, dismissed: isPrePromptDismissed(), permission: permissionState() })
  const dismissPre = () => { dismissPrePrompt(); setPrePromptOpen(false) }
  const enableAlerts = async () => { await alerts.enable(); setPrePromptOpen(false) }

  // New-feature promo: a random once-a-day popup (the Seva strip replaced the banner).
  // Picked after mount (Date + localStorage) so server and client markup match.
  const [promo, setPromo] = useState(null)
  const [promoPopup, setPromoPopup] = useState(false)
  // Waits for membership: non-member promos (₹49 day pass) must never pop for members.
  const access = membershipQuery.data ? hasAppAccess(membershipQuery.data) : null
  useEffect(() => {
    if (access === null) return
    const now = new Date()
    const p = activePromo(now, PROMOS.filter((x) => !x.nonMember || !access))
    setPromo(p)
    if (shouldPopup(p, readPromoState(), now)) { markPromo('shownDay', p.id, istDay(now)); setPromoPopup(true) }
  }, [access])
  const openPromo = () => { markPromo('opened', promo.id, true); setPromoPopup(false); router.push(promo.href) }

  // Location buttons row (SCREENS §2) + Seva strip + Rides tabs + membership banner.
  const header = (
    <div ref={headerRef} className={HEADER_SCROLLS_AWAY ? '-mx-4 shrink-0' : undefined}>
      <div className="flex gap-2 bg-ec-bg px-4 pt-2">
        <NotificationsButton onClick={() => router.push('/notifications')} />
        <div data-tour="feed-filter" className="min-w-0 flex-1">
          <CityFilter selected={selectedCities} onToggle={toggleCity} onClear={clearCities} />
        </div>
        <GroupModeToggle />
      </div>
      <SevaStrip />
      <SubTabs sub={sub} onChange={setSub} dutiesCount={dutiesCountQuery.data ?? 0} />
      <FeedBanner membership={membership} onUpgrade={goMembership} />
    </div>
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-ec-bg">
      {!HEADER_SCROLLS_AWAY && header}
      <LatePaidPopup />

      <div
        ref={feed.scrollRef}
        onScroll={feed.onScroll}
        className="relative flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 pb-4 [overflow-anchor:none]"
      >
        <NewRidesPill count={feed.atTop ? 0 : feed.pendingCount} onClick={feed.flushPending} />
        {HEADER_SCROLLS_AWAY && header}
        <div className="h-1.5 shrink-0" />

        <IosInstallCard />
        {showPrePrompt && (
          <NotificationPrePrompt onEnable={enableAlerts} onDismiss={dismissPre} enabling={alerts.isEnabling} />
        )}

        {feed.isLoading ? (
          [0, 1, 2, 3].map((i) => <RideCardSkeleton key={i} />)
        ) : feed.isError ? (
          <CatchingUp />
        ) : feed.isEmpty ? (
          <EmptyFeed filtered={selectedCities.length > 0} onClear={clearCities} />
        ) : (
          <>
            {feed.isReconnecting && <CatchingUp />}
            {feed.rides.map((ride) => (
              <div key={ride.id} ref={(el) => tracker.observe(el, ride.id)}>
                <RideCard
                  ride={ride}
                  now={feed.now}
                  onContact={(r) => setContactRideVM(r)}
                  onReport={(r) => setReportRideVM(r)}
                  onModDelete={profile?.isModerator ? mod.ask : undefined}
                  owner={meId && ride.posterId === meId ? ownerProps : undefined}
                />
              </div>
            ))}
            {feed.isFetchingMore && <RideCardSkeleton />}
          </>
        )}
      </div>

      {contactRideVM && (
        <ContactSheet
          ride={contactRideVM}
          membershipState={hasAppAccess(membershipQuery.data) ? MEMBERSHIP_STATE.ACTIVE : membership.state}
          membershipLoading={membershipQuery.isPending}
          onClose={() => setContactRideVM(null)}
          onUpgrade={() => { setContactRideVM(null); goMembership() }}
          onVerify={() => { setContactRideVM(null); router.push(env.NEXT_PUBLIC_VERIFICATION_ENABLED ? '/verify?intent=l1' : '/profile/edit') }}
        />
      )}

      {promoPopup && promo && <PromoSheet promo={promo} onOpen={openPromo} onClose={() => setPromoPopup(false)} />}

      {own.confirm && (
        <ConfirmSheet
          title={tMine(own.confirm.kind === 'done' ? 'confirm.doneTitle' : 'confirm.deleteTitle')}
          body={tMine(own.confirm.kind === 'done' ? 'confirm.doneBody' : 'confirm.deleteBody')}
          confirmLabel={tMine(own.confirm.kind === 'done' ? 'confirm.doneCta' : 'confirm.deleteCta')}
          danger={own.confirm.kind === 'delete'}
          onConfirm={own.runConfirm}
          onClose={own.closeConfirm}
        />
      )}

      {mod.target && (
        <ConfirmSheet
          title={tMine('confirm.deleteTitle')}
          body={tMine('confirm.deleteBody')}
          confirmLabel={tMine('confirm.deleteCta')}
          danger
          onConfirm={mod.run}
          onClose={mod.close}
        />
      )}

      {reportRideVM && (
        <ReportSheet ride={reportRideVM} onClose={() => setReportRideVM(null)} />
      )}
    </div>
  )
}
