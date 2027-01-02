import { lazy, Suspense, useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactElement } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { jumpToStreamList } from './broadcastListJump'
import { analyticsReturnPath, broadcastTimelineHref } from '../../lib/momentsNavigation'
import { fromHubMoment } from '../../lib/discoveryMoments'
import { handOverMoment, momentPageHref, momentPageWarmth } from '../../lib/momentPageFlag'
import { isMomentStreamId, loadMomentStream } from '../../lib/momentReads'
import { suggestChannelLink } from '../../lib/suggestChannel'
import { sessionLayoutEnabled } from '../../lib/sessionLayoutFlag'
import { channelUsualEnabled } from '../../lib/channelUsualFlag'
import { sessionPageTitle } from '../../lib/pageMetadata'
import { SaveMomentButton } from '../../ui/components/moments/SaveMomentButton'
import type { AnalyticsConsole } from '@streampulse/analytics-console'
// Same cascade position as when the console module imported it: before portal styles.
import '@streampulse/analytics-console/session-signal-tape.css'
import { ClosestChannels } from '../../ui/components/analytics/ClosestChannels'
import { HubBackendSourceBanner } from '../../ui/components/analytics/HubBackendSourceBanner'
import { ChannelHubStatusShell } from '../../ui/components/analytics/ChannelHubStatusShell'
import { settleThemeFade, useAnalyticsMotionEnabled } from '../../ui/motion/motionEnabled'
import { PlacedReviewedRecapSummary, useReviewedRecapShown } from '../../ui/ReviewedRecapSummary'
import { hasReviewedChannelStats } from '../../ui/reviewedChannelStatsLoader'
import { resolvePageMetadata } from '../../lib/pageMetadata'
import { AnalyticsRouteFallback } from '../AnalyticsRouteFallback'
import '../../ui/analytics-tailwind.css'
import '../../ui/components/analytics/analytics-console.css'
import '../../ui/components/analytics/figma-analytics.css'
import '@streampulse/analytics-console/analytics-chart-motion.css'
import '@streampulse/pulse-charts/pulse-chart-motion.css'
// Loaded last: compact desktop density overrides shared with the hub.
import '../../ui/components/analytics/analytics-compact.css'
// The session chart part (SpChart, its d3 navigator and the toolbar, pins and band).
import '../../ui/charts/sp-chart.css'
import '../../ui/charts/stream-widgets.css'
import '../../ui/charts/sp-navigator.css'
import '../../ui/charts/sp-session-chart.css'
// The top-three moment cards are the Moments page's card (★ C1): its picture, line and chips.
import '../../ui/components/moments/moment-stream-cards.css'
// The rest of the session page (d3-v2 session-original): shell, moment rows, bar strip.
import '../../ui/charts/sp-session-page.css'
import '../../ui/charts/sp-session-rows.css'
import '../../ui/charts/sp-session-strip.css'
// Session layout v2 (VITE_PUBLIC_SESSION_LAYOUT): its rules all hang off classes only that layout renders.
import '../../ui/charts/sp-session-layout.css'
import '../../ui/charts/sp-session-streams-v2.css'
import '../../ui/charts/sp-session-pick-v2.css'
import '../../ui/charts/sp-session-card-v2.css'
import '../../ui/charts/sp-session-player-v2.css'
// The 1 Jan pick: the boxes, the picture top, the rows and the switches. Last, over the files above.
import '../../ui/charts/sp-session-top.css'

type ConsoleProps = Omit<NonNullable<Parameters<typeof AnalyticsConsole>[0]>, 'enableSyncActions'>
let consoleLoad: Promise<{ default: (props: ConsoleProps) => ReactElement }> | null = null

/**
 * The console's code and its API, loaded once. Each import names what it takes, so the build keeps
 * only those exports. A failed load is forgotten, so the next mount asks again.
 */
function loadConsole() {
  consoleLoad ??= Promise.all([
    import('@streampulse/analytics-console').then(({ AnalyticsConsole: Loaded }) => Loaded),
    import('../../lib/streamcloneAnalytics').then(({ setupStreamcloneAnalyticsApi, usesLocalAnalyticsBackend }) => ({ setupStreamcloneAnalyticsApi, usesLocalAnalyticsBackend })),
  ]).then(([Loaded, api]) => {
    api.setupStreamcloneAnalyticsApi()
    return { default: (props: ConsoleProps) => <Loaded {...props} enableSyncActions={api.usesLocalAnalyticsBackend()} /> }
  }, (error: unknown) => {
    consoleLoad = null
    throw error
  })
  return consoleLoad
}
const LazyAnalyticsConsole = lazy(loadConsole)

// Every page but a reviewed recap or reviewed channel profile needs the console at once, so its code
// starts loading with this module. A reviewed recap (its summary template is in the document) first asks
// whether the stream's live data still exists.
const skipEagerConsole = typeof document !== 'undefined' && typeof window !== 'undefined' && (
  Boolean(document.getElementById('reviewed-recap-summary')) ||
  (() => {
    const meta = resolvePageMetadata(window.location.pathname, window.location.search)
    return meta.robots === 'index,follow' && hasReviewedChannelStats(meta.canonicalPath)
  })()
)
if (typeof document !== 'undefined' && !skipEagerConsole) loadConsole().catch(() => {})

type LiveData = 'live' | 'expired'
/** Per stream: whether its live data still exists, once the stream route answered. */
const liveDataChecks = new Map<string, { result: LiveData | null; read: Promise<void> }>()

/**
 * Whether a reviewed recap's stream still has live data, from the stream route (the read the console's
 * own session read starts with). Only a 404 means it expired; any other failure counts as live, so the
 * console shows its own error and retry. While the answer is on its way the view suspends, as it does
 * while the console's code loads.
 */
function liveDataFor(streamId: string): LiveData {
  let check = liveDataChecks.get(streamId)
  if (!check) {
    const entry: { result: LiveData | null; read: Promise<void> } = { result: null, read: Promise.resolve() }
    entry.read = loadMomentStream(streamId).then(() => { entry.result = 'live' }, (error: unknown) => {
      const status = error && typeof error === 'object' ? (error as { status?: unknown }).status : undefined
      entry.result = status === 404 ? 'expired' : 'live'
    })
    liveDataChecks.set(streamId, entry)
    check = entry
  }
  if (check.result === null) throw check.read
  return check.result
}

// The site's notice (as on Help and Status: a bold lead-in, the text in one span), in the console's
// place under the summary.
const expiredNotice = <p className="alert alert-warning">
  <span><strong>Live data expired:</strong> this stream’s timeline is no longer available. The reviewed summary above was saved before the data expired.</span>
</p>

/** The console, or the expired notice once a reviewed recap's check finds its live data gone. */
function LiveDataGate({ streamId, children }: { streamId: string; children: ReactElement }) {
  return liveDataFor(streamId) === 'expired' ? expiredNotice : children
}

/**
 * On a reviewed recap the console's place alone waits for the live-data check, with the route's
 * loading skeleton, while the header, back link and summary already show. Elsewhere the console
 * renders as before.
 */
function RecapCheck({ streamId, children }: { streamId: string | null; children: ReactElement }) {
  if (!streamId) return children
  return <Suspense fallback={<AnalyticsRouteFallback variant="part" />}><LiveDataGate streamId={streamId}>{children}</LiveDataGate></Suspense>
}

/**
 * Streamclone analytics console (default channel view) inside the portal shell. On a reviewed recap
 * whose live data has expired it shows the expired notice without loading the console. A reviewed
 * recap's summary sits right under the site header, and the back link under it. A channel page with a reviewed summary
 * is a stats page: it shows the summary alone, without the console, whose channel route would move it
 * to the latest stream.
 */
export default function ConsoleChannelView() {
  const { login = '', streamId } = useParams<{ login: string; streamId?: string }>()
  const [params] = useSearchParams()
  const returnTo = analyticsReturnPath(params.get('returnTo'))
  const returnView = returnTo ? new URL(returnTo, 'https://portal.invalid').searchParams.get('view') : null
  const consoleRef = useRef<HTMLDivElement>(null)
  const motionEnabled = useAnalyticsMotionEnabled()
  const reviewedRecapShown = useReviewedRecapShown()
  const recapCheck = reviewedRecapShown && isMomentStreamId(streamId) ? streamId : null
  const displayChannel = login.trim() || 'channel'
  const returnLabel = !returnTo ? 'Hub'
    : returnView === 'saved' ? 'Saved moments' : returnView === 'history' ? 'Stream history' : 'Latest moments'
  // A stream opened without a return path (e.g. a shared link): from 1280 px its list is beside the chart, so the link
  // is the way back to the Hub. Below that the list is under the chart, so "All streams" jumps to it and rings this
  // stream (14 Dec, call 5A), since /analytics/<login> only opens the latest stream again. Its address stays for a new
  // tab, and opens when the page has no list to show.
  const navigate = useNavigate()
  const jumpToList = !returnTo && Boolean(streamId && login.trim())
  const fallbackTo = `/analytics/${encodeURIComponent(login.trim())}`
  const onAllBroadcasts = useCallback((event: ReactMouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !consoleRef.current) return
    if (jumpToStreamList(consoleRef.current, { motion: motionEnabled, onMiss: () => navigate(fallbackTo) })) event.preventDefault()
  }, [motionEnabled, navigate, fallbackTo])

  useEffect(() => {
    settleThemeFade(consoleRef.current, motionEnabled)
  }, [motionEnabled, login])

  // Session layout v2: the tab names the stream's date once the console has read it ("zackrawrr, Dec 9 stream —
  // StreamPulse"). PageMetadata titles the page first in the same commit; this route's effect runs after it. A
  // reviewed recap keeps its own title; robots and canonical are untouched.
  const sessionLayout = sessionLayoutEnabled()
  // the wide frame (sp-session-top.css) is the new layout's only
  const mainClass = `figma-analytics__main hub-sec--console${sessionLayout ? ' hub-sec--session-v2' : ''}`
  const { pathname, search } = useLocation()
  // The console resolves date and numeric aliases. Associate its answer with
  // the route that requested it so a previous session cannot title a new one.
  const [sessionStream, setSessionStream] = useState<{ path: string; startedAt: string } | null>(null)
  const onSessionStream = useCallback((stream: { login?: string; startedAt?: string } | null) => {
    const matches = !stream?.login || stream.login.toLowerCase() === login.toLowerCase()
    setSessionStream(matches && stream?.startedAt ? { path: pathname, startedAt: stream.startedAt } : null)
  }, [login, pathname])
  const sessionStartedAt = sessionStream?.path === pathname ? sessionStream.startedAt : null
  useEffect(() => {
    if (!sessionLayout || !streamId || !sessionStartedAt) return
    const title = sessionPageTitle(pathname, sessionStartedAt)
    if (title) document.title = title
  }, [sessionLayout, streamId, sessionStartedAt, pathname, search])

  if (reviewedRecapShown && !streamId) {
    return (
      <ChannelHubStatusShell displayChannel={displayChannel} hideSidebar mainClassName={mainClass}>
        <HubBackendSourceBanner />
        <PlacedReviewedRecapSummary />
      </ChannelHubStatusShell>
    )
  }

  return (
    <ChannelHubStatusShell
      displayChannel={displayChannel}
      hideSidebar
      mainClassName={mainClass}
    >
      <HubBackendSourceBanner />
      {/* The recap opens the page, as it was served; the way back leads the stream's own chart below it. */}
      {reviewedRecapShown ? <PlacedReviewedRecapSummary /> : null}
      <nav className="broadcast-return" aria-label="Stream navigation">
        {jumpToList ? (
          // one of the two shows at a time (analytics-console.css, 1280 px)
          <>
            <Link className="broadcast-return-hub" to="/analytics">← {returnLabel}</Link>
            <Link className="broadcast-return-list" to={fallbackTo} onClick={onAllBroadcasts} data-broadcast-jump="">All streams<span className="broadcast-return-down" aria-hidden="true">↓</span></Link>
          </>
        ) : (
          <Link to={returnTo || '/analytics'} state={returnTo ? { momentsReturn: true } : undefined}>← {returnLabel}</Link>
        )}
        {/* d3-v2 session-original: the session page shows only the back link here. */}
        {streamId ? null : <span>{displayChannel} · Streams</span>}
      </nav>
      <div ref={consoleRef} className="sc-analytics-console">
        <RecapCheck streamId={recapCheck}><LazyAnalyticsConsole
          mode="public"
          shellNested
          headingLevel={reviewedRecapShown ? 2 : 1}
          missingSessionFallback={reviewedRecapShown ? expiredNotice : undefined}
          showGameSegments
          enableLayoutControls
          layer2LoadMode="staged"
          buildSessionPath={(channel, id) => broadcastTimelineHref(channel, id, returnTo || undefined)}
          suggestChannel={suggestChannelLink()}
          renderClosestChannels={(name) => <ClosestChannels login={name} />}
          sessionLayout={sessionLayout ? 'v2' : undefined}
          showChannelUsual={channelUsualEnabled()}
          onSessionStream={sessionLayout ? onSessionStream : undefined}
          renderSelectedMomentActions={selection => {
            const moment = fromHubMoment({ ...selection, label: selection.label || 'Saved stream minute' })
            // The Moment's page for the selected bar's own minute (its minuteTs), when the build has the page.
            const pagePath = moment ? momentPageHref({ streamId: moment.streamId, at: selection.at }) : null
            return moment ? <div className="broadcast-save"><SaveMomentButton moment={moment} contextLabel="selected minute" />
              {pagePath ? <Link to={pagePath} state={{ from: 'stream', moment: handOverMoment(moment, selection.at) }}
                {...momentPageWarmth({ streamId: moment.streamId, at: selection.at })}>Moment page →</Link> : null}
              <Link to="/analytics/moments?view=saved">View saved moments →</Link></div> : null
          }}
        /></RecapCheck>
      </div>
    </ChannelHubStatusShell>
  )
}
