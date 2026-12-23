// Must stay the first import: it strips a Twitch ID token from the callback URL
// before any other module (Sentry, analytics, the router) is evaluated.
import './lib/twitchCallbackBoot'
import { StrictMode, useLayoutEffect } from 'react'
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
import './ui/portal-fonts.css'
import './ui/public-utilities.css'
import './ui/global.css'
import { captureAccountConfirmation } from './lib/accountConfirmation'
import { captureAccountDeviceCode } from './lib/accountDeviceCode'
import { captureAccountRestore, isPrivateSupporterRoute } from './lib/accountRestore'
import { setProductAnalyticsRoute } from './lib/productAnalytics'
import { primePublicHub } from './lib/hubEarlyFetch'
import { captureTwitchFollowsCallback } from './lib/twitchFollowsCallback'

// Read before the captures: the Twitch follows return leaves its private route for the hub,
// and a load that started on a private route still gets no diagnostics.
const privateLoad = isPrivateSupporterRoute(window.location.pathname)
// A tab opened before a deploy reloads onto the new build when its next lazy page is gone.
installStaleBuildReload()
captureAccountConfirmation()
captureAccountDeviceCode()
captureAccountRestore()
captureTwitchFollowsCallback()
// Start the first hub read while the analytics chunk downloads, before Sentry's setup: the read is
// the hub's slowest step, and it need not wait for error reporting to start (S1, 11-19).
primePublicHub()
if (!privateLoad) initPortalSentry()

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
  await preloadOpeningPage(window.location.pathname).catch(() => undefined)
  const style = document.createElement('style')
  style.textContent = shadowStyles
  document.head.appendChild(style)

  const root = document.getElementById('root')
  if (!root) throw new Error('Missing #root')
  keepPrerenderedRecapSummary(root)
  // Only the Recaps directory has matching server markup for the route boundary.
  // Hydrate it in place so focused links, the open legend and the first paint survive startup.
  const hydrateRecaps = window.location.pathname === '/recaps' && root.hasAttribute('data-prerendered') &&
    root.querySelector('.recaps-page') !== null
  root.removeAttribute('data-prerendered')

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
  if (hydrateRecaps) hydrateRoot(root, app)
  else createRoot(root).render(app)
}

void bootstrap()
