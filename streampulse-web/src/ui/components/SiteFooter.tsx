import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { BrandMark } from './BrandMark'
import { AnalyticsPreferences } from './AnalyticsPreferences'
import { SiteLanguagePicker } from './SiteLanguagePicker'
import { capturePublicCta } from '../../lib/productAnalytics'
import { SITE_FOOTER_ITEMS, SITE_NAV_ITEMS } from '../../lib/siteNav'
import { SUPPORTER_WITHDRAWAL_PATH, supporterWithdrawalEnabled } from '../../lib/supporterWithdrawal'
import { navLabel, useSiteChrome } from '../../lib/siteChrome'
import { hubLinkState } from '../../lib/siteLocales'

/**
 * The one footer on every page: the home page, the site pages and the
 * analytics pages. The brand row has the language button under it; the first
 * link row repeats the header's destinations; the second holds site
 * information and the analytics choice.
 */
export function SiteFooter() {
  const chrome = useSiteChrome()
  const { pathname, state } = useLocation()
  return (
    <footer className="app-footer">
      <div className="app-footer__inner">
        {/* Footer classes, not utilities: the site's utilities exist only
            inside .app-shell, and the home and analytics pages have none. */}
        <div className="app-footer__start">
          <div className="app-footer__lead">
            <Link to={chrome.homePath} className="app-footer__brand" aria-label={chrome.homeLabel}>
              <BrandMark size={20} />
              <span className="app-footer__name">StreamPulse</span>
            </Link>
            <span className="app-footer__sep" aria-hidden="true">·</span>
            <span className="app-footer__tagline">{chrome.tagline}</span>
          </div>
          <SiteLanguagePicker />
        </div>
        {/* Two rows: where to go, then site information. Both rows keep the same
            colour and size — dimming the second would drop it below the
            contrast floor for small text. */}
        <nav className="app-footer__nav" aria-label={chrome.footerNavLabel}>
          <div className="app-footer__links">
            {SITE_NAV_ITEMS.map((item) => (
              <Link key={item.to} to={item.to}
                state={hubLinkState(pathname, state)}
                onClick={item.to === '/analytics' ? () => capturePublicCta('open_analytics') : undefined}>
                {navLabel(chrome, item)}
              </Link>
            ))}
          </div>
          <div className="app-footer__links">
            {SITE_FOOTER_ITEMS.map((item) => <Link key={item.to} to={item.to} state={hubLinkState(pathname, state)}>{navLabel(chrome, item)}</Link>)}
            {supporterWithdrawalEnabled() ? <Link to={SUPPORTER_WITHDRAWAL_PATH}>Withdraw from contract here</Link> : null}
            {pathname === '/' || pathname === '/analytics' ? <CalmBackgrounds /> : null}
            <AnalyticsPreferences />
          </div>
        </nav>
      </div>
    </footer>
  )
}

/** Only this document. A reload resets the override and the OS setting always wins. */
function CalmBackgrounds() {
  const [calm, setCalm] = useState(() => typeof document !== 'undefined' && document.documentElement.hasAttribute('data-calm'))
  return <button type="button" className="app-footer__calm" aria-pressed={calm} onClick={() => {
    document.documentElement.toggleAttribute('data-calm', !calm)
    setCalm(!calm)
    window.dispatchEvent(new Event('sp:motion'))
  }}>Calm backgrounds{calm ? ' ✓' : ''}</button>
}
