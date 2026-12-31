/**
 * /analytics as the d3-v5 hub. Ported from the approved mockup (d3-v5
 * hub.html), in H1's reading order (11-19), one answer per block: the search
 * hero with the emote conveyor behind it (R5-15 at Soft), Your follows once the
 * viewer shows their Twitch follows (11-01), Busiest now (who is hot; the
 * featured stream's card folded into it), the Top emotes row, the activity chart
 * and its bar card (when it spiked), Top moments today as a still list of 5 (the
 * carousel left on 11-25; the "Top today" peek under the hero left on 11-22),
 * Picking up now, then the full lists: the emote map (R5-13), Where chat is
 * (R5-22), Channels and one "How this is measured" disclosure, on the d3 grid
 * (one column on phones; from 1200 px Top moments today and Picking up now share
 * a row, and from 1536 px Picking up now runs down the side of the page).
 */
import { memo, startTransition, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom'
import { emotesPageEnabled, EMOTES_PATH } from '../../lib/emotesPageFlag'
import { hubWireEnabled } from '../../lib/hubWireFlag'
import { optionsForBoundedActivityFallback } from '../../lib/activityRangeCapabilities'
import { useFarSections } from '../../hooks/useFarSections'
import { useHubAfterPicture } from '../../hooks/useHubAfterPicture'
import { usePublicHubData, type PublicHubState } from '../../hooks/usePublicHubData'
import { getBackendUrl } from '../../lib/apiClient'
import { hubActivityBehindWords } from '../../lib/hubActivityFallbackLine'
import { activityBucketMs, formatActivityWindowLabel, showsMinutesMissingNote, summarizeActivity } from '../../lib/hubActivitySummary'
import { selectHubChartActivityInputs } from '../../lib/hubChartActivityModel'
import { isHubActivityLivePoolFallback, resolveHubActivityChartWindowMinutes } from '../../lib/hubActivityHonesty'
import { normalizePublicHub, type PublicHubActivityWindow } from '../../lib/publicHub'
import { resolveHubUiState } from '../../lib/hubUiState'
import type { HubActivityRangeOption } from '../../ui/components/hub/HubActivityChartV5'
import { AnalyticsFigmaShell } from '../../ui/components/analytics/AnalyticsFigmaShell'
import { HubActivityPanelV5 } from '../../ui/components/analytics/HubActivityPanelV5'
import { HubBackendSourceBanner } from '../../ui/components/analytics/HubBackendSourceBanner'
import { HubDataHealthBanner } from '../../ui/components/hub/HubDataHealthBanner'
import { hubPeople } from '../../ui/components/hub/hubPeople'
import { hubActivityGrid, hubBucketMinutes } from '../../ui/components/hub/hubActivitySpModel'
import { HubV5BarCard } from '../../ui/components/hub/v5/HubV5BarCard'
import type { HubUrlWindow } from '../../lib/hubWindows'
import { useLinkedBar } from '../../ui/components/hub/v5/hubBarLink'
import { HubV5Busiest } from '../../ui/components/hub/v5/HubV5Busiest'
import { HubV5PlatformSwitch } from '../../ui/components/hub/v5/HubV5PlatformSwitch'
import { useHubPlatform } from '../../ui/components/hub/v5/useHubPlatform'
import { HubV5Channels } from '../../ui/components/hub/v5/HubV5Channels'
import { HubV5EmoteMap } from '../../ui/components/hub/v5/HubV5EmoteMap'
import { animatedFlagsFromKey, animatedFlagsKey } from '../../ui/components/hub/v5/hubV5EmoteMapModel'
import { HubV5EmoteRow } from '../../ui/components/hub/v5/HubV5EmoteRow'
import { HubV5EmoteStrip } from '../../ui/components/hub/v5/HubV5EmoteStrip'
import { HubV5WireStage } from '../../ui/components/hub/v5/HubV5Wire'
import { useHubWireMarks } from '../../ui/components/hub/v5/HubV5WireMarks'
import { HubV5Follows, HubV5FollowsButton } from '../../ui/components/hub/v5/HubV5Follows'
import { HubV5Hero } from '../../ui/components/hub/v5/HubV5Hero'
import { HubV5Icon } from '../../ui/components/hub/v5/HubV5Icon'
import { climbOnScreen, HubV5PickingUp } from '../../ui/components/hub/v5/HubV5PickingUp'
import { HubV5Rack } from '../../ui/components/hub/v5/HubV5Rack'
import { HubV5TopList, useTopToday } from '../../ui/components/hub/v5/HubV5TopMoments'
import { HubV5BarInstall, HubV5DockSearch } from '../../ui/components/hub/v5/HubV5TopBar'
import { searchListState } from '../../ui/components/hub/v5/hubSearchChoice'
import { HubV5SearchContext, createHubV5SearchStore } from '../../ui/components/hub/v5/hubV5SearchStore'
import { useHubV5BusiestMoments } from '../../ui/components/hub/v5/useHubV5BusiestMoments'
import { useHubV5LockWarmup } from '../../ui/components/hub/v5/useHubV5LockWarmup'
import { HUB_BUSIEST_COUNT, hubCategoryArt, hubChatBasis, hubSavedAt, hubSavedClock, hubSearchEmotes, hubSearchGames, hubStaleAt, rankBusiest, screenerDown, whereChatIs } from '../../ui/components/hub/v5/hubV5Model'
import { feedClimbing } from '../../ui/components/hub/v5/hubV5FeedModel'
import { conveyorShares, conveyorSpikes, emoteMapData } from '../../ui/components/hub/v5/hubV5EmoteMapModel'
import { useHashScrollHold } from '../../ui/RouteScrollManager'
import { StreamerChatStats } from '../../ui/components/StreamerChatStats'
import '../../ui/components/analytics/figma-analytics.css'
import '../../ui/components/hub/d3/hub-d3-tokens.css'
import '../../ui/components/hub/v5/hub-v5.css'
import '../../ui/components/hub/v5/hub-parts.css'

const ACTIVITY_WINDOW_OPTIONS: HubActivityRangeOption[] = [
  { key: '30m', label: '30m' },
  { key: '24h', label: '24h' },
  { key: '7d', label: '7d' },
  { key: '1m', label: '1mo' },
  { key: '3m', label: '3mo' },
  { key: '1y', label: '1 year' },
]

const ACTIVITY_WINDOW_MINUTES: Record<string, number> = {
  '30m': 30,
  '24h': 24 * 60,
  '7d': 7 * 24 * 60,
  '1m': 30 * 24 * 60,
  '3m': 3 * 30 * 24 * 60,
  '1y': 365 * 24 * 60,
}

const EMPTY_PUBLIC_HUB = normalizePublicHub(null)
const NO_CLIMB_MARKS: ReturnType<typeof climbOnScreen> = []

function compactWindowLabel(minutes: number): string {
  if (minutes < 60) return `${minutes}m`
  if (minutes % (24 * 60) === 0) return `${minutes / (24 * 60)}d`
  if (minutes % 60 === 0) return `${minutes / 60}h`
  return formatActivityWindowLabel(minutes)
}

function formatUpdatedAgo(ts: number | null, nowMs: number): string | undefined {
  if (!ts) return undefined
  const sec = Math.max(0, Math.floor((nowMs - ts) / 1000))
  if (sec < 60) return `${sec}s ago`
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m ago`
  return `${Math.floor(min / 60)}h ago`
}

/** Save time is not the age of the data inside the saved copy. */
export function formatCachedSnapshotNotice(cachedAt: number, nowMs: number): string {
  return `Cached snapshot · Saved ${hubSavedAt(cachedAt, nowMs)}`
}

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** No Kick row in a fresh answer: nobody may be live or Kick's counts may have stopped, so the line says only what is so. */
const NO_KICK = 'No Kick numbers right now.'

/** The reader's place on each Hub history entry (HUB-LIVE-2). */
const hubScroll = new Map<string, number>()
const HUB_RESTORE_FRAMES = 120
const HUB_RESTORE_STOP_EVENTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const

/**
 * Back from a stream page lands where the reader was (HUB-LIVE-2, 11-13). The
 * browser restores the offset before the Hub has its height, so a short page
 * caps it; this keeps placing it for up to 120 frames, until it holds or the
 * reader scrolls, taps or types. The same way the Moments page brings a reader
 * back to their place. A #section entry stays RouteScrollManager's.
 */
function useHubReturnScroll() {
  const { key, hash } = useLocation()
  const navigationType = useNavigationType()
  // A layout cleanup runs before RouteScrollManager opens the next page at the top, so it records the reader's place, not 0.
  useLayoutEffect(() => () => {
    hubScroll.delete(key)
    hubScroll.set(key, window.scrollY)
    if (hubScroll.size > 40) hubScroll.delete(hubScroll.keys().next().value!)
  }, [key])
  useEffect(() => {
    if (navigationType !== 'POP' || hash) return
    const target = hubScroll.get(key)
    if (target == null || target <= 0) return
    let frame = 0
    let frames = 0
    const stop = () => {
      cancelAnimationFrame(frame)
      for (const type of HUB_RESTORE_STOP_EVENTS) window.removeEventListener(type, stop)
    }
    for (const type of HUB_RESTORE_STOP_EVENTS) window.addEventListener(type, stop, { passive: true })
    const step = () => {
      if (Math.abs(window.scrollY - target) > 2) window.scrollTo(0, target)
      if (++frames < HUB_RESTORE_FRAMES) frame = requestAnimationFrame(step)
      else stop()
    }
    frame = requestAnimationFrame(step)
    return stop
    // Restore once per arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
}

// Each part of the page draws again only when what it shows changes, not with every clock tick or state change here (12-30).
const Hero = memo(HubV5Hero)
const Busiest = memo(HubV5Busiest)
const EmoteRow = memo(HubV5EmoteRow)
const ActivityPanel = memo(HubActivityPanelV5)
const BarCard = memo(HubV5BarCard)
const EmoteStrip = memo(HubV5EmoteStrip)
const EmoteMap = memo(HubV5EmoteMap)
const Rack = memo(HubV5Rack)
const Channels = memo(HubV5Channels)
const FOLLOWS_BUTTON = <HubV5FollowsButton />
const BAR_INSTALL = <HubV5BarInstall />
const NO_SUGGESTIONS: [] = []
/** The sections under the graph: laid out once they are near the screen (hub-v5.css, data-far-waits). */
const FAR_SECTIONS = '#emotes, #games, #channels'

/** The clock the "Live" cues read: every 10 s while the tab is visible, and on return. A tick gives way to the reader. */
function useFreshnessClock(): number {
  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => { if (!document.hidden) startTransition(() => setNowMs(Date.now())) }
    const timer = window.setInterval(tick, 10_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return nowMs
}

/** The range an answer was read for. While a new range loads the old answer stays up, so this follows the answer, not the tab. */
const answerRange = (activity: typeof EMPTY_PUBLIC_HUB.activity) => Object.keys(ACTIVITY_WINDOW_MINUTES)
  .find((key) => ACTIVITY_WINDOW_MINUTES[key] === (activity.requestedWindowMinutes ?? activity.windowMinutes))

/**
 * What the live lists show, from an answer as it lands. They are what people come for, so they don't wait for the rest of
 * the page to be drawn (12-30). A saved copy's rows are no longer now: the lists wait for fresh ones.
 */
function liveListState(hub: PublicHubState) {
  const data = hub.data ?? EMPTY_PUBLIC_HUB
  const measured = Boolean(hub.data && hub.loadSource !== 'stats-fallback')
  const saved = Boolean(hub.data && hub.loadSource === 'cache' && hub.cachedAt != null)
  const gaveUp = !(measured && hub.loadSource !== 'cache') && !(hub.loading || hub.refreshing || hub.hubReadPending)
  return {
    live: saved ? EMPTY_PUBLIC_HUB.liveChannels : data.liveChannels,
    kick: saved ? undefined : data.kickLiveChannels,
    poolSize: data.poolSize,
    kickPoolSize: data.kickPoolSize,
    loading: (!measured || saved) && !gaveUp,
    unavailable: (!measured || saved) && gaveUp,
    windowKey: answerRange(data.activity),
    countsDown: measured && hub.loadSource !== 'cache' && !saved && screenerDown(data.liveChannels),
  }
}

export default function AnalyticsHubV5Page() {
  const [searchParams, setSearchParams] = useSearchParams()
  // The hero's search and the top bar's share the typed text and the scroll state (HubV5TopBar).
  const [searchStore] = useState(createHubV5SearchStore)
  const rawWindow = searchParams.get('window') || searchParams.get('activityWindow')
  const activityWindow: PublicHubActivityWindow = rawWindow && rawWindow in ACTIVITY_WINDOW_MINUTES
    ? (rawWindow as PublicHubActivityWindow)
    : '24h'
  const nowMs = useFreshnessClock()
  // A new answer redraws the whole page: deferred, the browser does it in short steps between the reader's taps and
  // scrolls, not in one long one (12-30).
  // The live lists take it at once, and on a phone the first one waits for their first picture.
  const newest = usePublicHubData({ enabled: true, activityWindow, startWithAnswer: true })
  const { hash, key: visit } = useLocation()
  // A link to a section, or a way back to a place further down, needs every height at once. (A first load is a POP too, with no place kept.)
  const [farWaits] = useState(() => !hash && !hubScroll.get(visit))
  const { hub: rest, onPicture } = useHubAfterPicture(newest, !farWaits)
  const hub = useDeferredValue(rest)
  const lists = useMemo(() => liveListState(newest), [newest])
  // With no measured reply (still loading, an outage, or the stats-only fallback) the activity card names the range picked, not the empty payload's 30 min.
  const data = useMemo(() => {
    const base = hub.data ?? EMPTY_PUBLIC_HUB
    if (hub.data && hub.loadSource !== 'stats-fallback') return base
    return { ...base, activity: { ...base.activity, windowMinutes: ACTIVITY_WINDOW_MINUTES[activityWindow] ?? base.activity.windowMinutes } }
  }, [hub.data, hub.loadSource, activityWindow])
  // The requested range drives the range tab; the served range owns the bucket geometry.
  const servedActivityWindowMinutes = resolveHubActivityChartWindowMinutes(data.activity)

  const activityRangeOptions = useMemo(() => {
    const fallback = isHubActivityLivePoolFallback(data.activity)
    const supported = fallback
      ? optionsForBoundedActivityFallback(ACTIVITY_WINDOW_OPTIONS, activityWindow, '30m')
      : ACTIVITY_WINDOW_OPTIONS
    return supported.map((option) => {
      const requestedMinutes = ACTIVITY_WINDOW_MINUTES[option.key] ?? servedActivityWindowMinutes
      // Only the bounded live-pool fallback annotates longer options; a healthy reply proves nothing about them.
      if (!fallback || servedActivityWindowMinutes >= requestedMinutes || option.key === '30m') return option
      return {
        ...option,
        label: `${option.label} · ${compactWindowLabel(servedActivityWindowMinutes)} available`,
        description: `${option.label} requested; only ${formatActivityWindowLabel(servedActivityWindowMinutes)} is currently available`,
      }
    })
  }, [activityWindow, data.activity, servedActivityWindowMinutes])

  const loadingInitial = hub.loading && !hub.data
  // A #channels link lands once the sections have their real heights, not on the skeleton.
  useHashScrollHold(loadingInitial)
  useHubReturnScroll()
  const pageRef = useRef<HTMLDivElement>(null)
  useFarSections(pageRef, FAR_SECTIONS, !loadingInitial)
  const measurementAvailable = Boolean(hub.data && hub.loadSource !== 'stats-fallback')
  // A hub answer is on screen: not totals only, not a saved copy.
  const hubAnswered = measurementAvailable && hub.loadSource !== 'cache'
  // A saved copy can be hours old (S1, 10-28): Busiest now waits for fresh data, the chart says Saved and Channels gives the time.
  const searchList = searchListState(hub)
  const savedAt = hub.data && hub.loadSource === 'cache' ? hub.cachedAt : null
  const hubReading = hub.loading || hub.refreshing || hub.hubReadPending
  // The hub read gave up (or failed) with no hub answer on screen and none under way. Any later read
  // (a poll, Try again, this window picked again) shows loading again while it runs.
  const hubGaveUp = !hubAnswered && !hubReading
  // With nothing measured on screen the cards wait while the hub read runs (to its hard cap), and say
  // "Unavailable right now." only once it gave up.
  const measurementsWaiting = !measurementAvailable && !hubGaveUp
  const measurementsUnavailable = !measurementAvailable && hubGaveUp
  // A read still under way with nothing on screen is loading, not an error.
  const hubUiState = resolveHubUiState({
    loading: hub.loading || hub.hubReadPending,
    data: hub.data,
    error: hub.error,
    hubEndpointOk: hub.hubEndpointOk,
    loadSource: hub.loadSource,
  })
  const chartActivity = useMemo(() => {
    const { points, windowMinutes } = selectHubChartActivityInputs(data)
    const grid = hubActivityGrid(points, windowMinutes, { bucketMinutes: data.activity.bucketMinutes })
    return {
      points,
      bucketMinutes: grid?.bucketMinutes ?? hubBucketMinutes(windowMinutes, data.activity.bucketMinutes),
      summary: summarizeActivity(points, windowMinutes, data.poolSize, undefined, grid),
    }
  }, [data])
  const activitySummary = chartActivity.summary
  // The health banner and the note under the chart judge "settled" alike: first paint and a read past its deadline are not.
  const hubSettling = loadingInitial || hubUiState === 'loading'
  const chartSettled = !hubSettling && !(hub.hubReadPending && hub.hubReadLate)
  const minutesMissingNote = showsMinutesMissingNote(activitySummary, chartSettled)
  // Gaps are the chart's own news: said once, under it, never above the search.
  const chartGaps = chartSettled && !measurementsUnavailable ? activitySummary.gapCount : 0

  // The window the answer on screen was read for. While a new range loads the old answer stays up, so the chat basis
  // follows the answer, not the tab: a 1y answer's long averages are never called recent (review 10-30).
  const answerWindow = answerRange(data.activity)
  // The emote map's interval read (C1, 10-30) and the bar lock's busiest chats (L1, 11-01) ask on the bucket grid the
  // answer uses: 30m on the live-pool fallback.
  const emoteBucketMinutes = data.activity.bucketMinutes ?? chartActivity.bucketMinutes
  const emoteIntervalWindow = (Object.keys(ACTIVITY_WINDOW_MINUTES) as PublicHubActivityWindow[])
    .find((key) => activityBucketMs(ACTIVITY_WINDOW_MINUTES[key]!) === emoteBucketMinutes * 60_000)
  const historyBehind = hubActivityBehindWords(data.activity)
  // Both locks read before the click (L1, 11-02): a bar the pointer rests on, then the busiest bars and top emotes' spikes.
  useHubV5LockWarmup({
    points: chartActivity.points,
    bucketMinutes: emoteBucketMinutes,
    intervalWindow: emoteIntervalWindow,
    ready: measurementAvailable && savedAt == null,
  })
  const games = useMemo(() => whereChatIs(data.liveChannels, undefined, answerWindow), [data.liveChannels, answerWindow])
  // Past the 3-minute live rule every "live" line names its time instead (14 Dec, call 4A): the header, Busiest,
  // Where chat is and Channels. A saved copy already gives its own time, so it keeps its words.
  const liveWindowEnd = useMemo(
    () => (hubAnswered && savedAt == null ? rankBusiest(data.liveChannels, HUB_BUSIEST_COUNT, hubChatBasis(data.liveChannels, answerWindow)).windowEnd : NaN),
    [hubAnswered, savedAt, data.liveChannels, answerWindow],
  )
  const staleAtMs = hubStaleAt({ windowEnd: liveWindowEnd }, nowMs)
  const staleAt = staleAtMs != null ? hubSavedClock(staleAtMs, nowMs) : undefined
  const gameArt = useMemo(() => hubCategoryArt(data.livePulseMoments), [data.livePulseMoments])
  // Climbing (11-21): the backend's surge picks from this answer, for the rail while Picking up can't tell and the
  // "+93%" beside each in Channels; none on a saved copy, whose picks are no longer now.
  const climbing = useMemo(() => {
    if (!hubAnswered || savedAt != null) return { rows: [], asOf: null }
    const asOf = Date.parse(data.generatedAt)
    return { rows: feedClimbing(data), asOf: Number.isFinite(asOf) ? asOf : null }
  }, [hubAnswered, savedAt, data])
  // The hero conveyor's colour and card (the Mix, 11-22): this answer's live emote spikes (none on a saved copy, whose
  // spikes are no longer now) and the emote map's own shares, read from the points and grid the map reads.
  const conveyorSpikesNow = useMemo(
    () => (hubAnswered && savedAt == null ? conveyorSpikes(data.livePulseMoments, data.liveChannels, nowMs) : undefined),
    [hubAnswered, savedAt, data.livePulseMoments, data.liveChannels, nowMs],
  )
  // one map while its spikes stay the same: the clock reads them again every 10 s
  const spikesKey = conveyorSpikesNow && JSON.stringify([...conveyorSpikesNow])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const conveyorSpikeMap = useMemo(() => conveyorSpikesNow, [spikesKey])
  const conveyorShareMap = useMemo(
    () => conveyorShares(emoteMapData(chartActivity.points, emoteBucketMinutes)),
    [chartActivity.points, emoteBucketMinutes],
  )
  // Top moments today stays in every state: the Moments list, a hub answer or a saved copy (never
  // totals only), waiting on any hub read under way, else unavailable. The list is read with each hub read, answered or not.
  // Under 10 hub rows, the busiest minutes in the locks' reads fill in (board 2A, 11-02).
  const busiest = useHubV5BusiestMoments(emoteIntervalWindow)
  const top = useTopToday({
    hub: hubAnswered || savedAt != null ? hub.data : null,
    savedAt,
    reading: !hubGaveUp,
    attempt: hub.pollAttempt,
    nowMs,
    busiest,
  })
  // The live wire (VITE_PUBLIC_HUB_WIRE): the day's moments and Picking up on one ruler beside the chart, in place of
  // Top moments today and Picking up now; with the Emotes page on too, "Emotes right now" takes the emote map's place.
  // Off, the Hub is as shipped.
  const wireOn = hubWireEnabled()
  const stripOn = wireOn && emotesPageEnabled()
  const wireMarks = useHubWireMarks()
  // Channels marks a climbing channel only while the rail lists it, never beside Picking up's own picks (the wire
  // has no Climbing list, so none with it on)
  const climbMarks = wireOn ? NO_CLIMB_MARKS : climbOnScreen(top, climbing, nowMs)
  const avatars = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of data.liveChannels) if (c.profileImageUrl) map.set(c.login, c.profileImageUrl)
    return map
  }, [data.liveChannels])
  // A counts outage on a fresh answer (H1, 11-19): Busiest now says so once, and Where chat is, which ranks by the same
  // counts, steps aside until they are back. Picking up now stays: its Climbing list is for that state (11-21).
  const countsDown = hubAnswered && savedAt == null && screenerDown(data.liveChannels)
  // Kick's live rows (STR-107 board picks 1B 2C 3A, 8 Dec), from a fresh answer only, as Busiest now's own rows are.
  // With none there is no switch, one strip and no chips, and one line where the switch goes says so.
  const kickRows = !!lists.kick?.length
  const [platform, savePlatform] = useHubPlatform(kickRows, searchParams.get('platform'))
  const platformSwitch = useMemo(() => {
    if (!kickRows) return undefined
    const choosePlatform = (next: typeof platform) => {
      savePlatform(next)
      setSearchParams((prev) => {
        const params = new URLSearchParams(prev)
        // Even All must override the recipient's saved preference when sharing this link.
        params.set('platform', next)
        return params
      }, { replace: true, preventScrollReset: true })
    }
    return <HubV5PlatformSwitch value={platform} onChange={choosePlatform} />
  }, [kickRows, platform, savePlatform, setSearchParams])
  const saysNoKick = hubAnswered && savedAt == null
  const busiestTools = useMemo(
    () => <>{platformSwitch ?? (saysNoKick ? <p className="hp-part">{NO_KICK}</p> : null)}{FOLLOWS_BUTTON}</>,
    [platformSwitch, saysNoKick],
  )

  // The game filter lives in the link (?game=, 3A), so the front page's search can open the hub on a game; any game a
  // live channel is counted in can be picked from the search, not only the rack's top 16.
  const game = searchParams.get('game') || null
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null)
  const [lockSlot, setLockSlot] = useState<HTMLDivElement | null>(null)
  const channelsRef = useRef<HTMLElement>(null)
  const writeGame = useCallback((next: string | null) => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev)
      if (next) params.set('game', next)
      else params.delete('game')
      return params
    }, { replace: true })
  }, [setSearchParams])
  // A game no live channel is counted in any more (a new poll) drops its filter, once there is an answer to judge by.
  useEffect(() => {
    if (game && hubAnswered && !games.all.some((g) => g.name === game)) writeGame(null)
  }, [game, games, hubAnswered, writeGame])
  const clearGame = useCallback(() => writeGame(null), [writeGame])
  /** The filtered table comes into view only when it is off screen. */
  const showChannels = useCallback(() => {
    const section = channelsRef.current
    if (!section) return
    const top = section.getBoundingClientRect().top
    if (top > window.innerHeight - 160 || top < 0) {
      section.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' })
    }
  }, [])
  const setGame = useCallback((next: string | null) => {
    writeGame(next)
    if (next) showChannels()
  }, [writeGame, showChannels])
  // Opened on a game (/analytics?game=…): the table comes into view once the answer has its rows.
  const gameOnOpen = useRef(Boolean(game))
  useEffect(() => {
    if (!gameOnOpen.current || !hubAnswered) return
    gameOnOpen.current = false
    if (game) requestAnimationFrame(showChannels)
  }, [game, hubAnswered, showChannels])

  // What the search offers besides channels (3A): the games the filter can list and the emotes the map has.
  const searchGames = useMemo(() => hubSearchGames(games, gameArt), [games, gameArt])
  const searchEmotes = useMemo(() => hubSearchEmotes(chartActivity.points), [chartActivity.points])
  // the hub's animated top emotes, one set while the flags stay the same: the conveyor asks 7TV for their stills
  const animatedKey = useMemo(() => animatedFlagsKey(data.topEmotes), [data.topEmotes])
  const animatedEmotes = useMemo(() => animatedFlagsFromKey(animatedKey), [animatedKey])
  // A picked emote is found on the map; ?emote= (from the front page's search) asks once, on open.
  const [emoteFind, setEmoteFind] = useState<{ name: string; n: number } | null>(() => {
    const name = searchParams.get('emote')
    return name ? { name, n: 1 } : null
  })
  // With the strip in the map's place (wire and Emotes page on), a picked emote, and ?emote= on open, go to the
  // Emotes page, whose map finds it.
  const navigate = useNavigate()
  const emoteOnOpen = useRef(stripOn ? searchParams.get('emote') : null)
  useEffect(() => {
    const name = emoteOnOpen.current
    emoteOnOpen.current = null
    if (name) navigate(`${EMOTES_PATH}?emote=${encodeURIComponent(name)}`, { replace: true })
  }, [navigate])
  useEffect(() => {
    const actions = searchStore.actions
    actions.game = setGame
    actions.emote = stripOn
      ? (name: string) => navigate(`${EMOTES_PATH}?emote=${encodeURIComponent(name)}`)
      : (name: string) => setEmoteFind((prev) => ({ name, n: (prev?.n ?? 0) + 1 }))
    return () => {
      actions.game = null
      actions.emote = null
    }
  }, [searchStore, setGame, stripOn, navigate])

  const [measuredBody, setMeasuredBody] = useState<HTMLDivElement | null>(null)
  const measuredRef = useRef<HTMLDetailsElement>(null)
  // The chart's (i): open "How this is measured" and bring it into view.
  const openMeasured = useCallback(() => {
    const details = measuredRef.current
    if (!details) return
    details.open = true
    details.scrollIntoView?.({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' })
    details.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true })
  }, [])

  const setWindow = useCallback((key: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.set('window', key)
      return next
    }, { replace: true })
  }, [setSearchParams])
  const widenWindow = useCallback(() => setWindow('24h'), [setWindow])
  const rangeControl = useMemo(
    () => ({ active: activityWindow, options: activityRangeOptions, onSelect: setWindow }),
    [activityWindow, activityRangeOptions, setWindow],
  )

  // Who stands on the graph: the live wire's moments, and the busiest bars' as their reads land.
  const people = useMemo(() => hubPeople([...busiest, ...data.livePulseMoments], avatars), [busiest, data.livePulseMoments, avatars])

  // A copied link to one bar opens it once its points are drawn.
  useLinkedBar(activityWindow as HubUrlWindow, chartActivity.points)

  const activityBlock = (
    <div id="activity" className="hv5-sec hv5-activity">
      {hub.error && measurementAvailable && ACTIVITY_WINDOW_MINUTES[activityWindow] !== (data.activity.requestedWindowMinutes ?? data.activity.windowMinutes) ? (
        <p className="figma-hub-fallback-banner" role="status">
          Could not load {activityWindow} activity. Retaining the last {formatActivityWindowLabel(servedActivityWindowMinutes)} snapshot.
        </p>
      ) : null}
      <ActivityPanel
        unavailable={measurementsUnavailable}
        hub={data}
        activitySummary={activitySummary}
        suggestions={NO_SUGGESTIONS}
        topEmotes={data.topEmotes}
        loading={measurementsWaiting || hub.activityRefreshing}
        awaitingData={measurementsWaiting}
        activityRefreshing={hub.activityRefreshing}
        updatedAgo={formatUpdatedAgo(hub.dataAsOf, nowMs)}
        lastAppliedAgo={formatUpdatedAgo(hub.displayedSnapshotAt, nowMs)}
        lastAppliedFromCache={hub.loadSource === 'cache'}
        rangeControl={rangeControl}
        activityWindowKey={activityWindow}
        measuredTarget={measuredBody}
        onOpenMeasured={openMeasured}
        saved={savedAt != null}
        minutesMissingNote={minutesMissingNote}
        extraLayers={wireOn ? wireMarks.layers : undefined}
        people={people}
        onBarSlot={setBarSlot}
      />
      {chartGaps > 0 ? (
        <p className="figma-global-activity__served-window" data-testid="hub-gap-note" role="status">
          {chartGaps === 1 ? 'This chart has 1 gap' : `This chart has ${chartGaps} gaps`} where no counts were saved. Chat may still have been active then.
        </p>
      ) : null}
    </div>
  )

  return (
    <HubV5SearchContext.Provider value={searchStore}>
      <AnalyticsFigmaShell hideSidebar topNavDock={<HubV5DockSearch live={data.liveChannels} games={searchGames} emotes={searchEmotes} list={searchList} />} topNavInstall={BAR_INSTALL}>
        <main className="figma-analytics__main" aria-label="StreamPulse analytics" data-hub-state={hubUiState}>
          <div id="analytics-main" tabIndex={-1} className="analytics-focus-target">Analytics content</div>
          {/* A saved copy can be hours old: it names its time, and its day when that is not today (N1), for as long as it is on screen, never reading as live. */}
          {hub.loadSource === 'cache' && hub.cachedAt != null ? (
            <div className="figma-hub-fallback-banner figma-hub-fallback-banner--info" role="status">
              {formatCachedSnapshotNotice(hub.cachedAt, nowMs)}{hub.refreshing || hub.hubReadPending ? ' · refreshing...' : ''}
            </div>
          ) : null}
          <HubDataHealthBanner
            loadSource={hub.loadSource}
            hubEndpointOk={hub.hubEndpointOk}
            activitySummary={activitySummary}
            coverageState={measurementAvailable ? data.coverage.state : undefined}
            coverageDatabaseOk={measurementAvailable ? data.coverage.databaseOk : undefined}
            liveRosterCount={data.coverage.liveChannels}
            error={hub.error}
            backendUrl={getBackendUrl()}
            loading={hubSettling}
            onRetry={hub.retryBlocked ? undefined : hub.refresh}
            retryPaused={hub.retryBlocked}
            retryDisabled={hub.refreshing || hub.hubReadRunning || hub.hubReadPending}
            pending={hub.hubReadPending}
            late={hub.hubReadLate}
            chartSaysGaps
          />
          <HubBackendSourceBanner />

          <div ref={pageRef} className="hub-v5 hub-d3" data-hub-v5-page="" data-far-waits={farWaits ? '' : undefined} data-counts-down={countsDown ? '' : undefined} data-hub-wire={wireOn ? '' : undefined}>
            <Hero live={data.liveChannels} platformSwitch={platformSwitch} points={data.activity.points} animated={animatedEmotes} games={searchGames} emotes={searchEmotes} list={searchList} waiting={measurementsWaiting} spikes={conveyorSpikeMap} shares={conveyorShareMap} />
            {/* Without scripts the cards never fill, so the prerendered page names the tracked channels for readers and
                crawlers that do not run them. React renders a noscript's children only on the server. */}
            <noscript>
              <p>Live measurements load when JavaScript is available. Coverage and freshness are shown with the data.</p>
              <StreamerChatStats browse={false} />
            </noscript>

            {/* The viewer's own live follows, on Busiest now's live list and rate (Show my Twitch follows, 11-01). */}
            <HubV5Follows
              live={lists.live}
              nowMs={nowMs}
              loading={lists.loading}
              unavailable={lists.unavailable}
              windowKey={lists.windowKey}
              poolSize={lists.poolSize}
            />

            {/* The featured stream is one of these tiles, and its strongest moment is in Top moments today (H1, 11-19). */}
            <Busiest
              live={lists.live}
              kick={lists.kick}
              poolSize={lists.poolSize}
              kickPoolSize={lists.kickPoolSize}
              platform={platform}
              nowMs={nowMs}
              loading={lists.loading}
              unavailable={lists.unavailable}
              windowKey={lists.windowKey}
              countsDown={lists.countsDown}
              tools={busiestTools}
              onPicture={onPicture}
            />

            {/* Which emotes, before the chart (H1, 11-19): a chip finds its emote on the emote map below. The row is the
                answer's recent emote pool, not the chart's range: it names the window the backend stamps on that
                pool, else "Recent window" (11-19). While the strip has the map's place it says the same with pictures,
                so the row steps out and the Hub ranks emotes once (board call 29). */}
            {stripOn ? null : <EmoteRow emotes={data.topEmotes} windowMinutes={data.emoteIntel.windowMinutes} loading={measurementsWaiting} unavailable={measurementsUnavailable} />}

            {wireOn ? (
              <HubV5WireStage top={top} nowMs={nowMs} marks={wireMarks.store} points={chartActivity.points} windowKey={activityWindow} onWider={widenWindow}>
                {activityBlock}
              </HubV5WireStage>
            ) : activityBlock}

            {/* Mounted while the hub read runs, so its place is kept for the answer. */}
            {measurementsUnavailable ? null : (
              <BarCard
                points={chartActivity.points}
                bucketMinutes={chartActivity.bucketMinutes}
                moments={data.livePulseMoments}
                avatars={avatars}
                intervalWindow={emoteIntervalWindow}
                intervalBucketMinutes={emoteBucketMinutes}
                historyBehind={historyBehind}
                art={gameArt}
                slot={barSlot}
              />
            )}

            {/* The day's best, as a still list of 5, in place of the carousel (11-25). */}
            {wireOn ? null : <HubV5TopList top={top} nowMs={nowMs} />}

            {/* M1 (11-02): the rail is what is heating up now. While the 5-minute counts are down it shows the backend's
                Climbing picks instead (11-21). */}
            {wireOn ? null : <HubV5PickingUp top={top} nowMs={nowMs} climbing={climbing} />}

            {stripOn ? (
              <EmoteStrip points={chartActivity.points} bucketMinutes={emoteBucketMinutes} loading={measurementsWaiting} unavailable={measurementsUnavailable} />
            ) : <EmoteMap
              points={chartActivity.points}
              bucketMinutes={emoteBucketMinutes}
              loading={measurementsWaiting}
              unavailable={measurementsUnavailable}
              moments={data.livePulseMoments}
              avatars={avatars}
              nowMs={nowMs}
              intervalWindow={emoteIntervalWindow}
              historyBehind={historyBehind}
              topEmotes={data.topEmotes}
              findRequest={emoteFind}
              game={game}
              lockSlot={lockSlot}
            />}

            {/* 1A (hub keepers board, 27 Nov): a locked emote opens here, across both columns, so no gap is left under
                Where chat is; on a phone it sits under the map. Right after the map in the reading order, as the lock
                follows the click that made it. */}
            <div className="hv5-lock" ref={setLockSlot} />

            {/* stays through a counts outage, on the recent average when there is one (11-29; H1 had folded it) */}
            <Rack games={games} game={game} onGame={setGame} art={gameArt} avatars={avatars} loading={measurementsWaiting} unavailable={measurementsUnavailable} staleAt={staleAt} />

            <Channels
              ref={channelsRef}
              live={data.liveChannels}
              poolSize={data.poolSize}
              unavailable={measurementsUnavailable}
              loading={measurementsWaiting}
              savedAt={savedAt}
              staleAt={staleAt}
              nowMs={savedAt != null ? nowMs : undefined}
              game={game}
              onClearGame={clearGame}
              windowKey={answerWindow}
              art={gameArt}
              climbing={climbMarks}
            />

            <nav className="hp-guides" aria-label="Guides">
              <b>Guides</b>
              <Link to="/guides/find-twitch-moments">Find VOD highlights</Link>
              <Link to="/guides/twitch-vod-timestamps">Create a timestamp link</Link>
              <Link to="/docs">For developers</Link>
            </nav>

            <details id="measured" className="hv5-sec hv5-dis" ref={measuredRef}>
              <summary><HubV5Icon name="right" />How this is measured</summary>
              <div className="hv5-dis-body" ref={setMeasuredBody} />
            </details>
          </div>
        </main>
      </AnalyticsFigmaShell>
    </HubV5SearchContext.Provider>
  )
}
