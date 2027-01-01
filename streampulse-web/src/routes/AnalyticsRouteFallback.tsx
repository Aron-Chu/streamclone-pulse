import { useContext } from 'react'
import { useLocation } from 'react-router-dom'
import { PublicLayout } from '../ui/components/PublicLayout'
import { SiteHeader } from '../ui/components/SiteHeader'
import { BootRecapShown } from '../ui/ReviewedRecapBoot'
import { openingLabel } from '../lib/openingPage'
import { twitchSignInEnabled } from '../lib/twitchSignInFlag'

/**
 * Which account page the waiting card stands in for, when that page's first
 * render is taller than the room the layout keeps under the header: the card
 * then holds that height (account.css, [data-account-wait]) so the footer stays
 * put when the page replaces it. Confirm and restore open on cards that mostly
 * fit that room; link-device opens on its own short "Checking your account…"
 * card, and so does sign-in when Twitch sign-in is on. None of those hold any.
 */
export function accountWaitFor(pathname: string): string | undefined {
  const page = pathname.replace(/\/+$/, '').replace(/^\/account\//, '')
  if (page === 'sign-in') return twitchSignInEnabled() ? undefined : page
  if (page === 'billing/return') return 'billing'
  return page === 'settings' || page === 'billing' ? page : undefined
}

function AccountWaitingCard() {
  const { pathname } = useLocation()
  return (
    <PublicLayout>
      <section className="pulse-account" data-account-wait={accountWaitFor(pathname)} aria-label="StreamPulse account">
        <p role="status" className="pulse-account-waiting"><span className="pulse-account-spinner" aria-hidden="true" />Checking your account…</p>
      </section>
    </PublicLayout>
  )
}

/** The page's outline: what is opening, over grey rows where its content will be. */
function Outline({ label }: { label: string }) {
  return (
    <>
      <p role="status" className="muted analytics-route-fallback">
        <span className="analytics-route-fallback__spinner" aria-hidden="true" />
        {label}
      </p>
      <div className="analytics-route-fallback__skeleton" aria-hidden="true">
        <div className="analytics-route-fallback__skeleton-line analytics-route-fallback__skeleton-line--wide" />
        <div className="analytics-route-fallback__skeleton-line" />
        <div className="analytics-route-fallback__skeleton-chart">
          <span />
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>
    </>
  )
}

/**
 * What shows while a page loads: the site header in its own place, and the page's outline under it. An
 * account page opens in its own card, which is also the account shell scripts/prerender.mjs writes for
 * the account documents; it shows no account data. `part` is for a wait inside a page that already has
 * its header; so has the document of a reviewed recap, whose summary is on screen above this.
 */
export function AnalyticsRouteFallback({ variant = 'page' }: { variant?: 'page' | 'part' | 'account' } = {}) {
  const { pathname } = useLocation()
  const recapShown = useContext(BootRecapShown)
  if (variant === 'account') return <AccountWaitingCard />
  if (variant === 'part' || recapShown) {
    return <div className="app-main" data-analytics-route-skeleton><Outline label="Loading the stream" /></div>
  }
  return (
    <div className="app-shell" data-analytics-route-skeleton>
      <SiteHeader mainId="opening-main" variant="analytics" />
      <main className="app-main" id="opening-main" tabIndex={-1}><Outline label={openingLabel(pathname)} /></main>
    </div>
  )
}
