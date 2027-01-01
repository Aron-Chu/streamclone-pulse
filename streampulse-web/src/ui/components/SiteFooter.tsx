import { useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { BrandMark } from './BrandMark'
import { AnalyticsPreferences } from './AnalyticsPreferences'
import { InstallCta } from './InstallCta'
import { SiteLanguagePicker } from './SiteLanguagePicker'
import { HELP_PATH, PRIVACY_PATH, TERMS_PATH } from '../../lib/externalLinks'
import { capturePublicCta } from '../../lib/productAnalytics'
import { SITE_FOOTER_ITEMS, SITE_NAV_ITEMS } from '../../lib/siteNav'
import { SUPPORTER_WITHDRAWAL_PATH, supporterWithdrawalEnabled } from '../../lib/supporterWithdrawal'
import { navLabel, useSiteChrome } from '../../lib/siteChrome'
import { hubLinkState } from '../../lib/siteLocales'

/**
 * The one footer on every page: the home page, the site pages and the
 * analytics pages. The brand has the language button under it; beside it sit
 * four short groups: where to go, the stores, help, and legal and settings.
 */
export function SiteFooter() {
  const chrome = useSiteChrome()
  const { pathname } = useLocation()
  const info = (...paths: string[]) => paths.map((path) => SITE_FOOTER_ITEMS.find((item) => item.to === path)!)
    .map((item) => <Link key={item.to} to={item.to}>{navLabel(chrome, item)}</Link>)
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
        <nav className="app-footer__nav" aria-label={chrome.footerNavLabel}>
          <Group title={chrome.footerGroups.explore}>
            {SITE_NAV_ITEMS.filter((item) => item.to !== HELP_PATH).map((item) => (
              <Link key={item.to} to={item.to}
                state={item.to === '/analytics' ? hubLinkState(pathname) : undefined}
                onClick={item.to === '/analytics' ? () => capturePublicCta('open_analytics') : undefined}>
                {navLabel(chrome, item)}
              </Link>
            ))}
            {info('/recaps')}
          </Group>
          <Group title={chrome.footerGroups.extension}>
            {(['chrome', 'edge', 'firefox'] as const).map((store) => <InstallCta key={store} store={store} label="name" className="app-footer__store" data-cta={`${store}-install-footer`} />)}
          </Group>
          <Group title={chrome.footerGroups.help}>
            {SITE_NAV_ITEMS.filter((item) => item.to === HELP_PATH).map((item) => <Link key={item.to} to={item.to}>{navLabel(chrome, item)}</Link>)}
            {info('/guides', '/docs', '/changelog', '/status')}
          </Group>
          <Group title={chrome.footerGroups.legal}>
            {info(PRIVACY_PATH, TERMS_PATH)}
            {supporterWithdrawalEnabled() ? <Link to={SUPPORTER_WITHDRAWAL_PATH}>Withdraw from contract here</Link> : null}
            {pathname === '/' || pathname === '/analytics' ? <CalmBackgrounds /> : null}
            <AnalyticsPreferences />
          </Group>
        </nav>
      </div>
    </footer>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <div className="app-footer__group"><p className="app-footer__title">{title}</p><div className="app-footer__links">{children}</div></div>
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
