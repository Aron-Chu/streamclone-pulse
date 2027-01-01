/**
 * /analytics/emotes: the emote map on a page of its own, in a build with
 * VITE_PUBLIC_EMOTES_PAGE on. It shows the Hub's own read (24 h) through the
 * Hub's own map, with more room: from 1200 px the map takes two thirds of the
 * row and a side column beside it holds Trending, the emotes rising and
 * cooling this hour, and under it Providers, each provider's share of the
 * counted uses, whose rows set the map's provider switch. A locked emote opens
 * in that side column, where they were, and they are back once the lock is let
 * go. On narrower screens the side column sits under the map.
 *
 * Focus follows a Trending pick: into the lock's Clear when it opens (Trending
 * is hidden then), and back to the row once the lock is let go.
 *
 * Under the map row, The day in emotes: a bar per closed hour, by provider.
 * Picking an hour (or Play the day) cuts the map to it, and the map's tiles
 * glide to their new places. Under that, the two graphs, drawn once in view.
 *
 * With a fresh dated ranking in the build (scripts/emote-snapshot.mjs), the week's most used emotes come
 * first, in the served HTML, and the map follows under its own heading.
 *
 * The map's inputs are derived the way AnalyticsHubV5Page derives them, so a
 * tile reads the same on both pages.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { usePublicHubData } from '../../hooks/usePublicHubData'
import { getBackendUrl } from '../../lib/apiClient'
import { DATA_PAGE_LINKS } from '../../lib/dataPageLinks'
import { hubActivityBehindWords } from '../../lib/hubActivityFallbackLine'
import { activityBucketMs, summarizeActivity } from '../../lib/hubActivitySummary'
import { selectHubChartActivityInputs } from '../../lib/hubChartActivityModel'
import { normalizePublicHub } from '../../lib/publicHub'
import { resolveHubUiState } from '../../lib/hubUiState'
import { HUB_DEFAULT_WINDOW, HUB_URL_ONLY_WINDOWS, HUB_VISIBLE_WINDOWS, hubWindowMinutes } from '../../lib/hubWindows'
import { AnalyticsFigmaShell } from '../../ui/components/analytics/AnalyticsFigmaShell'
import { HubBackendSourceBanner } from '../../ui/components/analytics/HubBackendSourceBanner'
import { HubDataHealthBanner } from '../../ui/components/hub/HubDataHealthBanner'
import { hubActivityGrid, hubBucketMinutes } from '../../ui/components/hub/hubActivitySpModel'
import { HubV5EmoteDay } from '../../ui/components/hub/v5/HubV5EmoteDay'
import { HubV5EmoteGraphs } from '../../ui/components/hub/v5/HubV5EmoteGraphs'
import { HubV5EmoteMap, type EmoteMapRange } from '../../ui/components/hub/v5/HubV5EmoteMap'
import { EMOTE_SNAPSHOT, HubV5EmoteRanking, HubV5EmoteRankingLead } from '../../ui/components/hub/v5/HubV5EmoteRanking'
import { HubV5EmoteProviders } from '../../ui/components/hub/v5/HubV5EmoteProviders'
import { HubV5EmoteTrending, TREND_HEADING_ID } from '../../ui/components/hub/v5/HubV5EmoteTrending'
import { emoteMapData, type EmoteField } from '../../ui/components/hub/v5/hubV5EmoteMapModel'
import { hubSavedAt } from '../../ui/components/hub/v5/hubV5Model'
import '../../ui/components/analytics/figma-analytics.css'
import '../../ui/components/hub/d3/hub-d3-tokens.css'
import '../../ui/components/hub/v5/hub-v5.css'
import '../../ui/components/hub/v5/hub-v5-emotes-page.css'
import '../../ui/components/hub/v5/hub-v5-emotes-map.css'

/** The month of saved counts at /emotes, once it is published. */
const DATED_RANKING = DATA_PAGE_LINKS.find((page) => page.kind === 'emotes')
const EMPTY_PUBLIC_HUB = normalizePublicHub(null)
const HUB_WINDOWS = [...HUB_VISIBLE_WINDOWS, ...HUB_URL_ONLY_WINDOWS]
/** How long a pointer or focus stays on a Trending or graph row before its tile is ringed (the map's own hover waits 90 ms). */
const HINT_REST_MS = 120

/** The clock the map's "now" cues read: every 10 s while the tab is visible, and on return (as the Hub's). */
function useFreshnessClock(): number {
  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => { if (!document.hidden) setNowMs(Date.now()) }
    const timer = window.setInterval(tick, 10_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return nowMs
}

export default function AnalyticsEmotesPage() {
  const [searchParams] = useSearchParams()
  const activityWindow = HUB_DEFAULT_WINDOW
  const nowMs = useFreshnessClock()
  const hub = usePublicHubData({ enabled: true, activityWindow })
  // With no measured reply (still loading, an outage, or the stats-only fallback) the range named is the one asked for, not the empty payload's 30 min.
  const data = useMemo(() => {
    const base = hub.data ?? EMPTY_PUBLIC_HUB
    if (hub.data && hub.loadSource !== 'stats-fallback') return base
    return { ...base, activity: { ...base.activity, windowMinutes: hubWindowMinutes(activityWindow) } }
  }, [hub.data, hub.loadSource, activityWindow])

  const loadingInitial = hub.loading && !hub.data
  const measurementAvailable = Boolean(hub.data && hub.loadSource !== 'stats-fallback')
  // A hub answer is on screen: not totals only, not a saved copy.
  const hubAnswered = measurementAvailable && hub.loadSource !== 'cache'
  const hubReading = hub.loading || hub.refreshing || hub.hubReadPending
  // The hub read gave up (or failed) with no hub answer on screen and none under way.
  const hubGaveUp = !hubAnswered && !hubReading
  // With nothing measured on screen the map and Trending wait while the hub read runs, and say
  // "Unavailable right now." only once it gave up.
  const measurementsWaiting = !measurementAvailable && !hubGaveUp
  const measurementsUnavailable = !measurementAvailable && hubGaveUp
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
  const hubSettling = loadingInitial || hubUiState === 'loading'

  // The map reads the points the Hub's chart draws, on the chart's bucket grid.
  // The map's interval read asks on the bucket grid the answer uses: 30m on the live-pool fallback.
  const emoteBucketMinutes = data.activity.bucketMinutes ?? chartActivity.bucketMinutes
  const emoteIntervalWindow = HUB_WINDOWS.find((option) => activityBucketMs(option.minutes) === emoteBucketMinutes * 60_000)?.key
  const historyBehind = hubActivityBehindWords(data.activity)
  // Under the map it affects, not over the page's heading; real faults (an outage, limited coverage) stay on top.
  const gapNote = !hubSettling && hub.loadSource !== 'cache' && activitySummary.gapCount > 0
    ? `We missed some minutes here (${activitySummary.gapCount} gap${activitySummary.gapCount === 1 ? '' : 's'}). Chat may still have been active then.`
    : null
  // Trending reads the aggregates the map reads, from the same points and grid.
  const emoteData = useMemo(() => emoteMapData(chartActivity.points, emoteBucketMinutes), [chartActivity.points, emoteBucketMinutes])
  // A saved copy keeps no emotes (publicHubCache), so it has nothing to put on this page. The page waits as on a first
  // visit: drawing it empty folded every section up, then pushed them down again once live numbers landed.
  const savedBlank = hub.loadSource === 'cache' && !chartActivity.points.some((point) => point.topEmotes?.length)
  const emotesWaiting = measurementsWaiting || (savedBlank && !hubGaveUp)
  const emotesUnavailable = measurementsUnavailable || (savedBlank && hubGaveUp)
  const avatars = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of data.liveChannels) if (c.profileImageUrl) map.set(c.login, c.profileImageUrl)
    return map
  }, [data.liveChannels])

  // A saved copy can be hours old: Trending says so, with the time its hour ends.
  const savedAt = hub.data && hub.loadSource === 'cache' ? hub.cachedAt : null

  // A shared URL or history navigation opens the matching lock. Updating that URL
  // locally must not run Find again (a tile pick should not zoom the map).
  const navigate = useNavigate()
  const location = useLocation()
  const name = searchParams.get('emote') ?? ''
  const variant = searchParams.get('emoteVariant') ?? ''
  const lastLink = useRef({ name, variant })
  const [emoteFind, setEmoteFind] = useState<{ name: string; n: number; id?: string; variant?: string } | null>(
    () => name ? { name, variant, n: 1 } : null,
  )
  useEffect(() => {
    if (name === lastLink.current.name && variant === lastLink.current.variant) return
    lastLink.current = { name, variant }
    setEmoteFind((prev) => ({ name, variant, n: (prev?.n ?? 0) + 1 }))
  }, [name, variant])
  const syncLock = useCallback((picked: string, key: string) => {
    if (name === picked && variant === key) return
    const params = new URLSearchParams(searchParams)
    if (picked) params.set('emote', picked)
    else params.delete('emote')
    if (key) params.set('emoteVariant', key)
    else params.delete('emoteVariant')
    lastLink.current = { name: picked, variant: key }
    navigate({ search: params.toString(), hash: location.hash }, { replace: true, state: location.state })
  }, [name, variant, searchParams, location.hash, location.state, navigate])
  // A row pointed at or focused rings its tile on the map once it has stayed there a moment. A ring re-draws every
  // tile and fades all the others, so rows sliding under a still mouse in a scroll must not ring each in turn.
  const [hintId, setHintId] = useState<string | null>(null)
  const hintTimer = useRef(0)
  const hint = useCallback((id: string | null) => {
    window.clearTimeout(hintTimer.current)
    hintTimer.current = window.setTimeout(() => setHintId(id), id == null ? 0 : HINT_REST_MS)
  }, [])
  useEffect(() => () => window.clearTimeout(hintTimer.current), [])
  // The hour The day in emotes shows on the map, or null for the whole window.
  const [dayRange, setDayRange] = useState<EmoteMapRange | null>(null)
  // A window chip on the map gives the whole window back: the day strip lets go of its hour (and stops playing).
  const clearDayRange = useCallback(() => setDayRange(null), [])
  // Providers (under Trending) sets the map's provider switch, once per press, and shows what the switch is on.
  const [providerAsk, setProviderAsk] = useState<{ provider: 'all' | EmoteField; n: number } | null>(null)
  const [mapProvider, setMapProvider] = useState<'all' | EmoteField>('all')
  const askProvider = useCallback((provider: 'all' | EmoteField) => {
    setProviderAsk((prev) => ({ provider, n: (prev?.n ?? 0) + 1 }))
  }, [])
  const [lockSlot, setLockSlot] = useState<HTMLDivElement | null>(null)
  // The map's place for The day in emotes' hour bar while Play runs (call 24).
  const [hourSlot, setHourSlot] = useState<HTMLDivElement | null>(null)
  const sideRef = useRef<HTMLDivElement>(null)
  // The row whose pick is opening (or has opened) the lock, and whether focus has gone into the lock for it.
  const pickedRow = useRef<string | null>(null)
  // The control the pick came from (a Trending row, a Graphs line), where focus goes back first.
  const opener = useRef<HTMLElement | null>(null)
  const focusInLock = useRef(false)
  const pickEmote = useCallback(({ name, id }: { name: string; id: string }) => {
    pickedRow.current = id
    const active = document.activeElement
    opener.current = active instanceof HTMLElement && active !== document.body ? active : null
    focusInLock.current = false
    window.clearTimeout(hintTimer.current)
    setHintId(null)
    setEmoteFind((prev) => ({ name, id, n: (prev?.n ?? 0) + 1 }))
  }, [])
  // While a lock is open Trending is hidden (hub-v5-emotes-page.css), so the row that was pressed can no longer
  // hold focus: it goes to the lock's Clear. When the lock is let go it comes back to the control the pick came
  // from if it is still on the page (a Graphs line stays one), else to the Trending row with that emote, else to
  // the Trending heading, unless the reader has already moved somewhere else.
  useEffect(() => {
    if (!lockSlot) return undefined
    // Gives focus back as above; true if it took.
    const giveBack = (from: HTMLElement | null, row: string) => {
      if (from?.isConnected && !lockSlot.contains(from)) {
        from.focus({ preventScroll: true })
        // a control that can't take focus now (hidden, or no longer focusable) falls through to the row
        if (document.activeElement === from) return true
      }
      const rows = sideRef.current?.querySelectorAll<HTMLElement>('[data-trend-id]') ?? []
      const back = [...rows].find((el) => el.dataset.trendId === row) ?? document.getElementById(TREND_HEADING_ID)
      back?.focus({ preventScroll: true })
      return back != null && document.activeElement === back
    }
    const sync = () => {
      const row = pickedRow.current
      if (row == null) return
      if (lockSlot.childElementCount > 0) {
        if (focusInLock.current) return
        const clear = lockSlot.querySelector<HTMLElement>('.hv5-el-clear')
        if (!clear) return
        focusInLock.current = true
        clear.focus({ preventScroll: true })
        return
      }
      if (!focusInLock.current) return
      pickedRow.current = null
      focusInLock.current = false
      const from = opener.current
      opener.current = null
      const active = document.activeElement
      if (active && active !== document.body && !lockSlot.contains(active)) return
      if (giveBack(from, row)) return
      // With reduced motion the site gives every change a 0.01 ms transition (theme.ts), visibility too. Chrome starts
      // that transition on the next frame and ends it on the one after, so beside the map Trending reads hidden for
      // about two frames: try again each frame, for at most ten, unless focus has moved on.
      let frames = 0
      const again = () => {
        const now = document.activeElement
        if (now && now !== document.body) return
        if (giveBack(from, row) || ++frames >= 10) return
        requestAnimationFrame(again)
      }
      requestAnimationFrame(again)
    }
    const observer = new MutationObserver(sync)
    observer.observe(lockSlot, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [lockSlot])

  // A saved copy can be hours old: it names its time for as long as it is on screen, never reading as live. It stands in
  // for the coverage line, so the map under it stays put when live numbers land.
  const scope = hub.loadSource === 'cache' && hub.cachedAt != null && !savedBlank ? (
    <span className="hv5-emp-saved" role="status">
      {`Cached snapshot · Saved ${hubSavedAt(hub.cachedAt, nowMs)}`}{hub.refreshing || hub.hubReadPending ? ' · refreshing...' : ''}
    </span>
  ) : 'Twitch, 7TV, BTTV and FFZ · coverage varies by channel'

  return (
    <AnalyticsFigmaShell hideSidebar>
      <main id="analytics-main" className="figma-analytics__main" tabIndex={-1} aria-label="StreamPulse emotes" data-hub-state={hubUiState}>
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

        <div className="hub-v5 hub-d3 hv5-emp" data-emotes-page="" data-ranking={EMOTE_SNAPSHOT ? '' : undefined}>
          <header className="hv5-emp-head">
            <div>
              <h1>Most used Twitch emotes</h1>
              {EMOTE_SNAPSHOT ? <HubV5EmoteRankingLead snapshot={EMOTE_SNAPSHOT} /> : null}
              {/* P6 (14 Dec): what the page covers, fixed from the first render, so the map under it never moves. No
                  channel count. */}
              {EMOTE_SNAPSHOT ? null : <p className="hv5-emp-scope">{scope}</p>}
              {/* Without scripts the map never fills. React renders a noscript's children only on the server. */}
              <noscript>
                <p>The emote map loads when JavaScript is available. Coverage and freshness are shown with the data.</p>
              </noscript>
            </div>
          </header>

          {EMOTE_SNAPSHOT ? (
            <>
              <HubV5EmoteRanking snapshot={EMOTE_SNAPSHOT} />
              <div className="hv5-emp-live">
                <h2>Live: the last 24 hours</h2>
                <p>{scope}</p>
              </div>
            </>
          ) : null}

          <HubV5EmoteMap
            points={chartActivity.points}
            bucketMinutes={emoteBucketMinutes}
            loading={emotesWaiting}
            unavailable={emotesUnavailable}
            moments={data.livePulseMoments}
            avatars={avatars}
            nowMs={nowMs}
            intervalWindow={emoteIntervalWindow}
            historyBehind={historyBehind}
            topEmotes={data.topEmotes}
            findRequest={emoteFind}
            onLockChange={syncLock}
            lockSlot={lockSlot}
            hintId={hintId}
            providerSplit
            range={dayRange}
            onWindowPick={clearDayRange}
            providerRequest={providerAsk}
            onProviderChange={setMapProvider}
            reflow
            hourSlot={setHourSlot}
            gapNote={gapNote}
          />

          {/* Beside the map from 1200 px, under it below that. A locked emote opens in the slot, and Trending and
              Providers step aside while it is open (hub-v5-emotes-page.css). */}
          <div className="hv5-emp-side" ref={sideRef}>
            <div className="hv5-lock" ref={setLockSlot} />
            <div className="hv5-emp-stack">
              <HubV5EmoteTrending
                data={emoteData}
                nowMs={nowMs}
                loading={emotesWaiting}
                unavailable={emotesUnavailable}
                saved={savedAt != null}
                historyBehind={historyBehind}
                onPick={pickEmote}
                onHint={hint}
              />
              <HubV5EmoteProviders data={emoteData} loading={emotesWaiting} provider={mapProvider} onPick={askProvider} />
            </div>
          </div>

          <HubV5EmoteDay
            data={emoteData}
            loading={emotesWaiting}
            unavailable={emotesUnavailable}
            pinned={dayRange?.from ?? null}
            onPin={setDayRange}
            barSlot={hourSlot}
          />

          {/* Below the fold: skipped until it nears the screen (hub-v5-emotes-page.css). */}
          <div className="hv5-emp-graphs">
            <HubV5EmoteGraphs
              data={emoteData}
              loading={emotesWaiting}
              unavailable={emotesUnavailable}
              onPick={pickEmote}
              onHint={hint}
              hintId={hintId}
            />
          </div>

          <p className="hv5-emp-foot">
            Every number covers the live channels StreamPulse tracks, not all of Twitch. Live counts add up each interval’s ten most used emotes, so real totals are higher.{' '}
            <Link to="/analytics#measured">How this is measured</Link>
            {DATED_RANKING ? <>{' · '}<a href={DATED_RANKING.path}>Monthly ranking: {DATED_RANKING.period}</a></> : null}
          </p>
        </div>
      </main>
    </AnalyticsFigmaShell>
  )
}
