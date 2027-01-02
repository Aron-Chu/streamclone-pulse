import { lazy, startTransition, Suspense, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { Navigate, NavigationType, Route, Routes, useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom'
import { AnalyticsRouteFallback } from './AnalyticsRouteFallback'
// The home page loads on demand like the other public pages. The tokens it
// brought stay first in the first stylesheet: every page's styles read them.
import '../ui/tokens.css'
// The public pages' styles stay in the first stylesheet, in the order the
// pages brought them when they were imported here: a prerendered page paints
// styled before its chunk loads, and the cascade is unchanged.
import './account/account.css'
import './public/support.css'
import './public/growth-guides.css'
import { PageErrorBoundary } from '../ui/PortalErrorBoundary'
import { PublicLayout } from '../ui/components/PublicLayout'
import { useHashScrollHold } from '../ui/RouteScrollManager'
import { retiredExplorerPath } from '../lib/momentsNavigation'
import { routeScrollState } from '../lib/routeScroll'
import { twitchSignInEnabled } from '../lib/twitchSignInFlag'
import { accountMomentsEnabled } from '../lib/accountMoments'
import { pageKind } from '../lib/openingPage'
import { retellFailedPictures } from '../lib/servedPictures'

// On demand like the public pages: /analytics is prerendered as the hub's first render, which main.tsx loads before its own.
const AnalyticsHubV5Page = onDemandPage(() => import('./analytics/AnalyticsHubV5Page'))
const AnalyticsMomentsPage = lazy(() => import('./analytics/AnalyticsMomentsPage'))
// A clip's own page exists only in a build with the Clips tab; read inline so a build without it folds the route away.
const clipsBuildFlag = import.meta.env.VITE_PUBLIC_NATIVE_CLIPS
const clipsRouteOn = clipsBuildFlag === 'on' || clipsBuildFlag === '1'
const NativeClipWatchPage = clipsRouteOn ? lazy(() => import('./analytics/NativeClipWatchPage')) : null
// A Moment's own page exists only in a build with VITE_PUBLIC_MOMENT_PAGE on; read inline, like the clip page, so a build without it folds the route away.
const momentPageFlag = import.meta.env.VITE_PUBLIC_MOMENT_PAGE
const momentPageRouteOn = momentPageFlag === 'on' || momentPageFlag === '1'
const MomentWatchPage = momentPageRouteOn ? lazy(() => import('./analytics/MomentWatchPage')) : null
// The Emotes page exists only in a build with VITE_PUBLIC_EMOTES_PAGE on; read inline, like the clip page, so a build
// without it emits no chunk for it and /analytics/emotes stays the alias that opens the Hub. On demand like the Hub:
// the page is prerendered as its first render (scripts/prerender.mjs), which main.tsx loads before its own.
const emotesPageFlag = import.meta.env.VITE_PUBLIC_EMOTES_PAGE
const emotesPageRouteOn = emotesPageFlag === 'on' || emotesPageFlag === '1'
const AnalyticsEmotesPage = emotesPageRouteOn ? onDemandPage(() => import('./analytics/AnalyticsEmotesPage')) : null
// The Kick pages exist only in a build with VITE_PUBLIC_KICK_PAGES on; read inline, like the clip page.
const kickPagesFlag = import.meta.env.VITE_PUBLIC_KICK_PAGES
const kickPagesRouteOn = kickPagesFlag === 'on' || kickPagesFlag === '1'
const KickPage = kickPagesRouteOn ? lazy(() => import('./public/KickPage')) : null
const KickChannelPage = kickPagesRouteOn ? lazy(() => import('./public/KickChannelPage')) : null
/** The Moment's page as it opens: its reads start beside its code, not after it, once per address. */
function MomentWatchRoute() {
  const { streamId = '', momentAt = '' } = useParams()
  const warmed = useRef('')
  if (warmed.current !== `${streamId}/${momentAt}`) {
    warmed.current = `${streamId}/${momentAt}`
    // Loaded here, so a build without the page keeps this code out of the script every page waits for.
    if (momentPageRouteOn) {
      void Promise.all([import('../lib/momentPageFlag'), import('../lib/momentFeedback')]).then(
        ([{ warmMomentPage }, { parseMomentAtKey }]) => warmMomentPage({ streamId, at: parseMomentAtKey(momentAt) }), () => {})
    }
  }
  return MomentWatchPage ? <MomentWatchPage /> : null
}
// Each account address has its own prerendered card (scripts/prerender.mjs), which stays up until its page is in.
const AccountPage = onDemandPage(() => import('./account/AccountPage'))
const AccountSettings = onDemandPage(() => import('./account/AccountSettings'))
const BillingPage = onDemandPage(() => import('./account/BillingPage'))
const AccountRestore = onDemandPage(() => import('./account/AccountRestore'))
// Sign in with Twitch and My Moments pages exist only in builds with their
// switches on; read inline, like the clip page, so a build without them emits
// no chunk for them.
const twitchSignInBuild = import.meta.env.VITE_TWITCH_SIGNIN === '1'
const accountMomentsBuild = import.meta.env.VITE_ACCOUNT_MOMENTS === '1'
const AccountTwitchCallback = twitchSignInBuild ? lazy(() => import('./account/AccountTwitchCallback')) : null
const AccountMoments = accountMomentsBuild ? lazy(() => import('./account/AccountMoments')) : null
const AccountHome = accountMomentsBuild ? lazy(() => import('./account/AccountHome')) : null
const AccountSync = accountMomentsBuild ? lazy(() => import('../ui/components/AccountSync').then((m) => ({ default: m.AccountSync }))) : null
const ChannelAnalyticsPage = lazy(() => import('./analytics/ChannelAnalyticsPage'))
const AnalyticsShell = lazy(() =>
  import('../ui/components/analytics/AnalyticsFigmaShell').then((module) => ({ default: module.AnalyticsFigmaShell })),
)

/**
 * A public page loads on demand, so the hub, Moments and stream pages do not
 * download the help and legal pages. Once its chunk is in it renders at once:
 * main.tsx loads the opening page before the first render, so a prerendered
 * page never flashes the loading shell.
 */
function onDemandPage(load: () => Promise<{ default: ComponentType }>) {
  let loaded: ComponentType | null = null
  const preload = () => load().then((module) => { loaded = module.default })
  const LazyPage = lazy(() => load().then((module) => { loaded = module.default; return module }))
  function Page() {
    const [Ready] = useState(() => loaded)
    return Ready ? <Ready /> : <LazyPage />
  }
  return Object.assign(Page, { preload })
}

const Landing = onDemandPage(async () => {
  const page = import('./public/Landing')
  if (import.meta.env.VITE_PUBLIC_REPLAY_HOME === 'on') await import('../ui/components/landing/replay/replay.css')
  return page
})
const FindTwitchMomentsGuide = onDemandPage(() => import('./public/FindTwitchMomentsGuide'))
const TwitchVodTimestampsGuide = onDemandPage(() => import('./public/TwitchVodTimestampsGuide'))
const GuidesIndex = onDemandPage(() => import('./public/guides/GuidesIndex'))
const SaveTwitchStreamsGuide = onDemandPage(() => import('./public/guides/SaveTwitchStreamsGuide'))
const WatchOldTwitchStreamsGuide = onDemandPage(() => import('./public/guides/WatchOldTwitchStreamsGuide'))
const RewindTwitchStreamGuide = onDemandPage(() => import('./public/guides/RewindTwitchStreamGuide'))
const TwitchChatHistoryGuide = onDemandPage(() => import('./public/guides/TwitchChatHistoryGuide'))
const DocsHome = onDemandPage(() => import('./public/docs/DocsHome'))
const ApiReference = onDemandPage(() => import('./public/docs/ApiReference'))
const Connector = onDemandPage(() => import('./public/docs/Connector'))
const Recaps = onDemandPage(() => import('./public/Recaps'))

const Help = onDemandPage(() => import('./public/Help'))
const Status = onDemandPage(() => import('./public/Status'))
const Privacy = onDemandPage(() => import('./public/Privacy'))
const Terms = onDemandPage(() => import('./public/Terms'))
const Refunds = onDemandPage(() => import('./public/Refunds'))
const Withdraw = onDemandPage(() => import('./public/Withdraw'))
const Supporter = onDemandPage(() => import('./public/Supporter'))
const SupporterThanks = onDemandPage(() => import('./public/SupporterThanks'))
const Discord = onDemandPage(() => import('./public/Discord'))
const Changelog = onDemandPage(() => import('./public/Changelog'))
const BrainChat = onDemandPage(() => import('./public/BrainChat'))
const NotFound = onDemandPage(() => import('./public/NotFound'))

type LocalizedModule = typeof import('./public/localized/es')

/** One language's home page and two guides, at /es, /es/guides/… and so on. Each language is one chunk. */
function localizedRoutes(prefix: string, load: () => Promise<LocalizedModule>): [string, ReturnType<typeof onDemandPage>][] {
  return [
    [prefix, onDemandPage(() => load().then((module) => ({ default: module.Landing })))],
    [`${prefix}/guides/twitch-vod-timestamps`, onDemandPage(() => load().then((module) => ({ default: module.TimestampsGuide })))],
    [`${prefix}/guides/find-twitch-moments`, onDemandPage(() => load().then((module) => ({ default: module.MomentsGuide })))],
  ]
}

const LOCALIZED_ROUTES = [
  ...localizedRoutes('/es', () => import('./public/localized/es')),
  ...localizedRoutes('/pt-br', () => import('./public/localized/pt-br')),
  ...localizedRoutes('/ja', () => import('./public/localized/ja')),
  ...localizedRoutes('/zh-tw', () => import('./public/localized/zh-tw')),
]

/**
 * Set by vite.config.ts when this build was prepared with these pages. Without them their route, code and data stay
 * out of the bundle and the addresses get the ordinary 404.
 */
const DATA_PAGES_BUILT = typeof __DATA_PAGES__ !== 'undefined' && __DATA_PAGES__
/** One emote, the emote ranking, stream times and the busiest chats: one component, one small data file per address. */
const DATA_PAGE_PATH = /^\/(?:emotes(?:\/[a-z0-9-]+)?|stream-times|chat-report)$/
const dataPages = new Map<string, ReturnType<typeof onDemandPage>>()
function dataPageAt(path: string) {
  let page = dataPages.get(path)
  if (!page) {
    page = onDemandPage(() => import('./public/DataPageRoute').then((module) => module.loadDataPage(path)))
    dataPages.set(path, page)
  }
  return page
}
function DataPageRoute() {
  const path = useLocation().pathname.replace(/\/+$/, '').toLowerCase()
  const Page = dataPageAt(path)
  return <Page key={path} />
}

const OPENING_PAGES: Record<string, { preload: () => Promise<void> }> = {
  '/': Landing,
  '/analytics': AnalyticsHubV5Page,
  ...(AnalyticsEmotesPage ? { '/analytics/emotes': AnalyticsEmotesPage } : {}),
  // The builder's old address opens the guide it now sits in.
  '/tools/twitch-vod-timestamp-link': TwitchVodTimestampsGuide,
  '/guides/find-twitch-moments': FindTwitchMomentsGuide,
  '/guides/twitch-vod-timestamps': TwitchVodTimestampsGuide,
  '/guides': GuidesIndex,
  '/guides/save-twitch-streams': SaveTwitchStreamsGuide,
  '/guides/watch-old-twitch-streams': WatchOldTwitchStreamsGuide,
  '/guides/rewind-twitch-stream': RewindTwitchStreamGuide,
  '/guides/twitch-chat-history': TwitchChatHistoryGuide,
  '/recaps': Recaps,
  '/help': Help,
  '/docs': DocsHome,
  '/docs/api': ApiReference,
  '/docs/connector': Connector,
  // The old help pages open a section of Help.
  '/support': Help,
  '/feedback': Help,
  '/status': Status,
  '/privacy': Privacy,
  '/terms': Terms,
  '/refunds': Refunds,
  '/withdraw': Withdraw,
  '/supporter': Supporter,
  '/supporter/thanks': SupporterThanks,
  '/discord': Discord,
  '/changelog': Changelog,
  '/brainchat': BrainChat,
  '/account/sign-in': AccountPage,
  '/account/confirm': AccountPage,
  '/account/link-device': AccountPage,
  '/account/settings': AccountSettings,
  '/account/restore': AccountRestore,
  '/account/billing': BillingPage,
  '/account/billing/return': BillingPage,
  ...Object.fromEntries(LOCALIZED_ROUTES),
}

/** An account page loads under its own card, not the analytics skeleton. */
function accountPage(Page: ComponentType) {
  return <Suspense fallback={<AnalyticsRouteFallback variant="account" />}><Page /></Suspense>
}

/** Load the public page a visit opens on, before the first render. Other paths resolve at once. */
export function preloadOpeningPage(pathname: string): Promise<void> {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const page = DATA_PAGES_BUILT && DATA_PAGE_PATH.test(path) ? dataPageAt(path) : OPENING_PAGES[path]
    // An address no page has is served the 404 document, whatever it is.
    ?? (document.querySelector('#root [data-testid="not-found"]') ? NotFound : undefined)
  return page?.preload() ?? Promise.resolve()
}

/**
 * Backcompat alias: /analytics/:login/s/:streamId → /analytics/:login/:streamId.
 * The `/s/` form is no longer canonical; it only exists so old links/bookmarks
 * resolve to the single canonical channel-session route.
 */
function SessionAliasRedirect() {
  const { login = '', streamId = '' } = useParams<{ login: string; streamId: string }>()
  const { search, hash } = useLocation()
  if (!validShareRouteParams(login, streamId)) return <Navigate to="/analytics" replace />
  return <Navigate to={`/analytics/${encodeURIComponent(login)}/${encodeURIComponent(streamId)}${search}${hash}`} replace />
}

/** Short `/s/:login` and `/s/:login/:streamId` → canonical analytics (preserve query/hash). */
function ShortSessionRedirect() {
  const { login = '', streamId } = useParams<{ login: string; streamId?: string }>()
  const { search, hash } = useLocation()
  if (!validShareRouteParams(login, streamId)) return <Navigate to="/analytics" replace />
  const target = streamId
    ? `/analytics/${encodeURIComponent(login)}/${encodeURIComponent(streamId)}${search}${hash}`
    : `/analytics/${encodeURIComponent(login)}${search}${hash}`
  return <Navigate to={target} replace />
}

function validShareRouteParams(login: string, streamId?: string) {
  return /^[a-z0-9_]{1,25}$/i.test(login) && (streamId === undefined || /^[a-z0-9_-]{1,128}$/i.test(streamId))
}

/** Fixed compatibility aliases preserve useful selection/search fragments too. */
function AnalyticsAliasRedirect() {
  const { search, hash } = useLocation()
  return <Navigate to={`/analytics${search}${hash}`} replace />
}

/**
 * The old help pages are sections of /help now. Each keeps its query and maps
 * its old anchors to the same place on Help, so links from the extension,
 * other sites and bookmarks still land on the right part.
 */
function HelpRedirect({ section, anchors = {} }: { section: string; anchors?: Record<string, string> }) {
  const { search, hash } = useLocation()
  return <Navigate to={`/help${search}#${helpSection(hash, section, anchors)}`} replace />
}

function helpSection(hash: string, section: string, anchors: Record<string, string>) {
  const anchor = hash.slice(1)
  return Object.prototype.hasOwnProperty.call(anchors, anchor) ? anchors[anchor] : section
}

/** /docs was a help page once: an old link that names one of its sections goes on to where that section is now. */
function DocsEntry() {
  const { search, hash } = useLocation()
  const navigate = useNavigate()
  const anchor = hash.slice(1)
  const moved = Object.prototype.hasOwnProperty.call(DOCS_ANCHORS, anchor)
    ? anchor === 'api' ? `/docs/api${search}` : `/help${search}#${DOCS_ANCHORS[anchor as keyof typeof DOCS_ANCHORS]}` : null
  // An effect, not a <Navigate>: the served page is this one, so the first render has to match it.
  useEffect(() => { if (moved) navigate(moved, { replace: true, state: routeScrollState('top') }) }, [moved, navigate])
  return <DocsHome />
}

const DOCS_ANCHORS = { extension: 'install', analytics: 'hub', coverage: 'coverage', api: 'api', help: 'ask' }
const SUPPORT_ANCHORS = { install: 'install', 'send-feedback': 'feedback', 'billing-email': 'billing-email', contact: 'contact', security: 'security' }

/**
 * The edge 301s /support to /help?from=support (public/_redirects), and sent
 * /docs to /help?from=docs until it was a page again, which browsers remember. The browser carries the link's anchor over, and Help
 * maps it as HelpRedirect does, then drops the from.
 */
const EDGE_HELP_ALIASES: Record<string, { section: string; anchors: Record<string, string> }> = {
  docs: { section: 'install', anchors: DOCS_ANCHORS },
  support: { section: 'fix', anchors: SUPPORT_ANCHORS },
}

function HelpEntry() {
  const { search, hash } = useLocation()
  const params = new URLSearchParams(search)
  const from = params.get('from') ?? ''
  if (!Object.prototype.hasOwnProperty.call(EDGE_HELP_ALIASES, from)) return <Help />
  const { section, anchors } = EDGE_HELP_ALIASES[from]
  params.delete('from')
  const rest = params.toString()
  // `top`: the #target may be the one the first address named, and dropping the from must still land it.
  return <Navigate to={`/help${rest ? `?${rest}` : ''}#${helpSection(hash, section, anchors)}`} replace state={routeScrollState('top')} />
}

function TimestampToolRedirect() {
  const { search } = useLocation()
  return <Navigate to={`/guides/twitch-vod-timestamps${search}`} replace />
}

/** Pulse Explorer and the older Newsroom are retired: a broadcast opens its stream page, the rest open Moments. */
function RetiredExplorerRedirect() {
  const { broadcastId, storyId } = useParams<{ broadcastId?: string; storyId?: string }>()
  return <Navigate to={retiredExplorerPath(broadcastId ?? storyId)} replace />
}

/**
 * For a page that throws before its own layout renders. Each layout also
 * catches errors inside its content, so its header stays mounted. Analytics
 * pages keep the analytics top navigation; a failed module load uses the site
 * header, which is always loaded.
 */
function routeErrorShell(pathname: string, panel: ReactNode, moduleLoadFailed: boolean) {
  if (moduleLoadFailed || !(pathname === '/analytics' || pathname.startsWith('/analytics/'))) {
    return <PublicLayout>{panel}</PublicLayout>
  }
  return (
    <Suspense fallback={<AnalyticsRouteFallback />}>
      <AnalyticsShell hideSidebar>
        <main id="analytics-main" className="figma-analytics__main" tabIndex={-1}>{panel}</main>
      </AnalyticsShell>
    </Suspense>
  )
}

export function AppRoutes() {
  const { pathname } = useLocation()
  return (
    <PageErrorBoundary shell={(panel, moduleLoadFailed) => routeErrorShell(pathname, panel, moduleLoadFailed)}>
      <PortalRoutes />
      {AccountSync && accountMomentsEnabled() ? <Suspense fallback={null}><AccountSync /></Suspense> : null}
    </PageErrorBoundary>
  )
}

/** The page's outline on screen first, then the page, which can take a slow phone seconds to draw. */
function Arrive({ outline, children }: { outline: boolean; children: ReactNode }) {
  const [drawPage, setDrawPage] = useState(!outline)
  // A link to a #section waits for the page that has it.
  useHashScrollHold(!drawPage)
  useEffect(retellFailedPictures, [])
  useEffect(() => {
    if (drawPage) return undefined
    // After the frame that shows the outline; a hidden tab has no frames, so a timer stands in.
    let timer = window.setTimeout(draw, 250)
    const frame = requestAnimationFrame(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(draw, 0)
    })
    function draw() {
      cancelAnimationFrame(frame)
      startTransition(() => setDrawPage(true))
    }
    return () => {
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
    }
  }, [drawPage])
  return drawPage ? children : <AnalyticsRouteFallback />
}

/**
 * Counts the moves to a big page (the Hub, Moments, Emotes, a stream). The router keeps the page a reader
 * is leaving on screen until the next one is ready, so a tap looks ignored for as long as that takes; a
 * new count gives the next page a boundary of its own, whose outline shows at once. Back and Forward
 * keep the old way: the browser puts the reader back in their place, which an outline is too short for.
 */
function useArrivals(): number {
  const { pathname } = useLocation()
  const back = useNavigationType() === NavigationType.Pop
  const kind = pageKind(pathname)
  const [seen, setSeen] = useState({ kind, arrivals: 0 })
  if (seen.kind === kind) return seen.arrivals
  const arrivals = kind === 'other' || back ? seen.arrivals : seen.arrivals + 1
  setSeen({ kind, arrivals })
  return arrivals
}

function PortalRoutes() {
  const arrivals = useArrivals()
  return (
    <Suspense key={arrivals} fallback={<AnalyticsRouteFallback />}>
      <Arrive outline={arrivals > 0}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/setup" element={<AnalyticsAliasRedirect />} />
        {/* The timestamp builder now sits at the top of its guide. */}
        <Route path="/tools/twitch-vod-timestamp-link" element={<TimestampToolRedirect />} />
        <Route path="/guides" element={<GuidesIndex />} />
        <Route path="/guides/save-twitch-streams" element={<SaveTwitchStreamsGuide />} />
        <Route path="/guides/watch-old-twitch-streams" element={<WatchOldTwitchStreamsGuide />} />
        <Route path="/guides/rewind-twitch-stream" element={<RewindTwitchStreamGuide />} />
        <Route path="/guides/twitch-chat-history" element={<TwitchChatHistoryGuide />} />
        <Route path="/guides/find-twitch-moments" element={<FindTwitchMomentsGuide />} />
        <Route path="/guides/twitch-vod-timestamps" element={<TwitchVodTimestampsGuide />} />
        <Route path="/recaps" element={<Recaps />} />
        {DATA_PAGES_BUILT && ['/emotes', '/emotes/:slug', '/stream-times', '/chat-report'].map((path) => <Route key={path} path={path} element={<DataPageRoute />} />)}
        {KickPage && <Route path="/kick" element={<KickPage />} />}
        {KickChannelPage && <Route path="/kick/:slug" element={<KickChannelPage />} />}
        {LOCALIZED_ROUTES.map(([path, Page]) => <Route key={path} path={path} element={<Page />} />)}
        <Route path="/help" element={<HelpEntry />} />
        {/* Install, Support and Feedback are sections of Help. */}
        <Route path="/docs" element={<DocsEntry />} />
        <Route path="/docs/api" element={<ApiReference />} />
        <Route path="/docs/connector" element={<Connector />} />
        <Route path="/install" element={<HelpRedirect section="install" />} />
        <Route path="/docs/getting-started" element={<HelpRedirect section="install" />} />
        <Route path="/docs/coverage" element={<HelpRedirect section="coverage" />} />
        <Route path="/docs/*" element={<NotFound />} />
        <Route path="/status" element={<Status />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/refunds" element={<Refunds />} />
        <Route path="/withdraw" element={<Withdraw />} />
        {/* Public offer page. The extension's Supporter card links here, so it
            must stay a real route — never a redirect into a gated surface. */}
        <Route path="/supporter" element={<Supporter />} />
        <Route path="/supporter/thanks" element={<SupporterThanks />} />
        <Route path="/support" element={<HelpRedirect section="fix" anchors={SUPPORT_ANCHORS} />} />
        {/* The extension's "Send feedback" opens the form on Help. */}
        <Route path="/feedback" element={<HelpRedirect section="feedback" />} />
        {/* The extension's "Join Discord" opens this page; it forwards to the
            build-time invite, or says the server is not open yet. */}
        <Route path="/discord" element={<Discord />} />
        {/* The extension's "Release details" links open this page. */}
        <Route path="/changelog" element={<Changelog />} />
        {/* The extension's BrainChat card links here. BrainChat is not out, so the page says so. */}
        <Route path="/brainchat" element={<BrainChat />} />
        <Route path="/account/sign-in" element={accountPage(AccountPage)} />
        <Route path="/account/settings" element={accountPage(AccountSettings)} />
        <Route path="/account/confirm" element={accountPage(AccountPage)} />
        <Route path="/account/restore" element={accountPage(AccountRestore)} />
        <Route path="/account/link-device" element={accountPage(AccountPage)} />
        <Route path="/account/billing" element={accountPage(BillingPage)} />
        <Route path="/account/billing/return" element={accountPage(BillingPage)} />
        {/* Sign in with Twitch (VITE_TWITCH_SIGNIN=1). While off, the path is
            the ordinary 404; main.tsx still strips any token from its URL.
            Show my Twitch follows returns here too, and main.tsx moves that
            return back to the page that asked before the routes render. */}
        {AccountTwitchCallback && twitchSignInEnabled() ? <Route path="/account/twitch/callback" element={<AccountTwitchCallback />} /> : null}
        {/* My Moments (VITE_ACCOUNT_MOMENTS=1); while off, the ordinary 404. */}
        {AccountMoments && accountMomentsEnabled() ? <Route path="/account/moments" element={<AccountMoments />} /> : null}
        {/* The one Account page and My Moments' short address, with My Moments on. */}
        {AccountHome && accountMomentsEnabled() ? <Route path="/account" element={<AccountHome />} /> : null}
        {AccountMoments && accountMomentsEnabled() ? <Route path="/moments" element={<Navigate to="/account/moments" replace />} /> : null}

        {/* Public analytics is a no-login surface. The legacy beta-key /login
            screen is gone — point old links at the public analytics hub. */}
        <Route path="/login" element={<AnalyticsAliasRedirect />} />

        {/* Public aggregate analytics — single landing. /hub kept as a permanent
            redirect so old links/bookmarks resolve to the one analytics page. */}
        <Route path="/analytics" element={<AnalyticsHubV5Page />} />
        <Route path="/analytics/hub" element={<AnalyticsAliasRedirect />} />
        {/* The Emotes page in a build that has it; otherwise the old alias, which opens the Hub. */}
        <Route path="/analytics/emotes" element={AnalyticsEmotesPage ? <AnalyticsEmotesPage /> : <AnalyticsAliasRedirect />} />
        <Route path="/atlas" element={<AnalyticsAliasRedirect />} />
        <Route path="/analytics/streams" element={<AnalyticsAliasRedirect />} />

        {/* Fixed discovery routes must precede dynamic channel routes. */}
        <Route path="/analytics/moments" element={<AnalyticsMomentsPage />} />
        {/* Without the clip page, a clip address is a 404, never a channel named "clips". */}
        {NativeClipWatchPage ? <Route path="/analytics/clips/:clipId" element={<NativeClipWatchPage />} /> : <Route path="/analytics/clips/*" element={<NotFound />} />}
        {MomentWatchPage ? <Route path="/analytics/moments/:streamId/:momentAt" element={<MomentWatchRoute />} /> : <Route path="/analytics/moments/:streamId/:momentAt" element={<NotFound />} />}
        <Route path="/analytics/newsroom" element={<RetiredExplorerRedirect />} />
        <Route path="/analytics/newsroom/:storyId" element={<RetiredExplorerRedirect />} />
        <Route path="/analytics/explore" element={<RetiredExplorerRedirect />} />
        <Route path="/analytics/explore/:broadcastId" element={<RetiredExplorerRedirect />} />

        {/* Public read-only channel analytics — one console; legacy ?figma flags do not select another product. */}
        <Route path="/analytics/:login" element={<ChannelAnalyticsPage />} />
        <Route path="/analytics/:login/:streamId" element={<ChannelAnalyticsPage />} />
        {/* Backcompat: redirect the old /s/ session form to the canonical route. */}
        <Route path="/analytics/:login/s/:streamId" element={<SessionAliasRedirect />} />
        {/* Short public aliases used by extension/share links. */}
        <Route path="/s/:login" element={<ShortSessionRedirect />} />
        <Route path="/s/:login/:streamId" element={<ShortSessionRedirect />} />

        {/* /admin is not a public operator console. Cloudflare Access for API
            /v1/admin/* remains an external ops/promotion blocker. */}
        <Route path="/admin/*" element={<NotFound />} />

        <Route path="*" element={<NotFound />} />
      </Routes>
      </Arrive>
    </Suspense>
  )
}
