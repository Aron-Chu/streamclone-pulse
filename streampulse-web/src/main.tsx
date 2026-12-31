// Must stay the first import: it strips a Twitch ID token from the callback URL
// before any other module (Sentry, analytics, the router) is evaluated.
import './lib/twitchCallbackBoot'
import { StrictMode, useEffect, useLayoutEffect } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, useLocation } from 'react-router-dom'
import { AppRoutes, preloadOpeningPage } from './routes/index'
import {
  clearRemovedSiteKeys,
  clearStaleLocalBackendOverride,
  isAllowedDevBackendQueryOverride,
  setBackendUrlOverride,
} from './lib/auth'
import { initPortalSentry } from './lib/sentry'
import { PortalErrorBoundary } from './ui/PortalErrorBoundary'
import { installStaleBuildReload } from './ui/staleBuildReload'
import { PageMetadata } from './ui/PageMetadata'
import { ReviewedRecapBoot } from './ui/ReviewedRecapBoot'
import { RouteScrollManager } from './ui/RouteScrollManager'
import { shadowStyles } from './ui/theme'
import { keepPrerenderedRecapSummary } from './ui/reviewedRecapTemplate'
import './ui/public-utilities.css'
import './ui/global.css'
import './ui/recap-show.css'
import { captureAccountConfirmation } from './lib/accountConfirmation'
import { captureAccountDeviceCode } from './lib/accountDeviceCode'
import { captureAccountRestore, isPrivateSupporterRoute } from './lib/accountRestore'
import { setProductAnalyticsRoute } from './lib/productAnalytics'
import { primePublicHub } from './lib/hubEarlyFetch'
import { captureTwitchFollowsCallback } from './lib/twitchFollowsCallback'
import { earlySearchIdle, keepEarlyFields, watchEarlySearch } from './lib/earlySearch'
import { keepEarlyFocus, keepEarlyOpenLists } from './lib/earlyFocus'
import { watchEarlyMenu } from './lib/earlyMenu'
import { firstFrameShown, worthSeeing } from './lib/firstFrame'
import { turnOnFullStyles } from './lib/fullStyles'
import { noteServedPictures } from './lib/servedPictures'
import { loadUsualClock } from './lib/usualSummary'

// First, so a lazy import finds its sheets already in the page.
const fullStyles = turnOnFullStyles()
// Read before the captures: the Twitch follows return leaves its private route for the hub,
// and a load that started on a private route still gets no diagnostics.
const privateLoad = isPrivateSupporterRoute(window.location.pathname)
// A tab opened before a deploy reloads onto the new build when its next lazy page is gone.
installStaleBuildReload()
captureAccountConfirmation()
captureAccountDeviceCode()
captureAccountRestore()
captureTwitchFollowsCallback()
// Words typed into the prerendered search are kept for the box that replaces it, and a ?q= comes off the address.
watchEarlySearch()
watchEarlyMenu()
// Start the first hub read while the analytics chunk downloads, before Sentry's setup: the read is
// the hub's slowest step, and it need not wait for error reporting to start (S1, 11-19).
primePublicHub()
if (!privateLoad) initPortalSentry()
// A followed link starts its page's first read too, once per page: after that the page has its own copy to show.
const read = new Set([window.location.pathname])
// Loaded on its own, so the script every page waits for stays small.
const pageLinks = import('./lib/pageLinks').then(({ loadPageFiles, watchPageLinks }) => watchPageLinks({
  load: loadPageFiles,
  followed: (url) => {
    if (!read.has(url.pathname) && primePublicHub(url) !== null) read.add(url.pathname)
  },
}), () => undefined)

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: false,
    },
  },
})

function ProductAnalyticsRouteObserver() {
  const { pathname } = useLocation()
  useLayoutEffect(() => { setProductAnalyticsRoute() }, [pathname])
  useEffect(() => { void pageLinks.then((links) => links?.routeShown()) }, [pathname])
  return null
}

/**
 * Dev-only: `?spBackend=<origin>` sets the session backend override so a local
 * shim (e.g. scripts/dev-discovery-fixture.mjs) is reachable from a single
 * shareable URL instead of a console incantation. `setBackendUrlOverride`
 * itself refuses a localhost origin unless VITE_ALLOW_LOCAL_BACKEND=1, and this
 * whole branch is compiled out of production by `import.meta.env.DEV`.
 */
function applyDevBackendQueryOverride(): void {
  if (!import.meta.env.DEV) return
  const requested = new URLSearchParams(window.location.search).get('spBackend')
  if (requested == null) return
  setBackendUrlOverride(isAllowedDevBackendQueryOverride(requested) ? requested : null)
  // Drop the parameter so it does not ride along on shared links or reloads.
  const url = new URL(window.location.href)
  url.searchParams.delete('spBackend')
  window.history.replaceState(window.history.state, '', url.toString())
}

async function bootstrap() {
  applyDevBackendQueryOverride()
  clearStaleLocalBackendOverride()
  clearRemovedSiteKeys()
  // A failed load of the opening page is left to the route, which retries and
  // shows its own error.
  // Two helpers few readers need come with it, so nobody else's entry carries them: the still emotes for
  // less motion, and the reader's own clock for a streamer page's usual start time.
  const [, still] = await Promise.all([
    preloadOpeningPage(window.location.pathname).catch(() => undefined),
    matchMedia('(prefers-reduced-motion: reduce)').matches ? import('./lib/emoteAssetUrl').catch(() => undefined) : undefined,
    document.querySelector('[data-usual]') ? loadUsualClock().catch(() => undefined) : undefined,
    fullStyles,
  ])
  const style = document.createElement('style')
  style.textContent = shadowStyles
  document.head.appendChild(style)

  const root = document.getElementById('root')
  if (!root) throw new Error('Missing #root')
  keepPrerenderedRecapSummary(root)
  still?.keepEmotesStill()
  // The build marks a page it rendered as its route does (scripts/prerender.mjs). Hydrate it in place, so focused
  // links, open lists and the first paint survive startup: the same text drawn anew in Geist, a little larger
  // than its stand-in, counts as a second, later largest paint. Help's old addresses (?from=) redirect instead.
  // The mark names the page it was made for: a host that answers another address with it gets a fresh start.
  const hydrate = root.dataset.hydrate === (window.location.pathname.replace(/\/+$/, '') || '/')
    && !new URLSearchParams(window.location.search).has('from')
  if (!hydrate && worthSeeing(root)) await firstFrameShown()
  // An input method part-way through a word finishes it first.
  await earlySearchIdle()
  root.removeAttribute('data-prerendered')
  root.removeAttribute('data-hydrate')

  const app = (
    <StrictMode>
      <PortalErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <PageMetadata />
            <ReviewedRecapBoot>
              <RouteScrollManager />
              <ProductAnalyticsRouteObserver />
              <AppRoutes />
            </ReviewedRecapBoot>
          </BrowserRouter>
        </QueryClientProvider>
      </PortalErrorBoundary>
    </StrictMode>
  )
  if (hydrate) {
    noteServedPictures(root)
    hydrateRoot(root, app)
  } else {
    keepEarlyFields(root)
    keepEarlyFocus(root)
    keepEarlyOpenLists(root)
    createRoot(root).render(app)
  }
}

void bootstrap()
