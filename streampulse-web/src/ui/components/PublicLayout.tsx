import { SiteLanguageSuggestion } from './SiteLanguageSuggestion'
import { SiteHeader } from './SiteHeader'
import { SiteFooter } from './SiteFooter'
import { HeaderSearch } from './analytics/HeaderSearch'
import { sessionLayoutEnabled } from '../../lib/sessionLayoutFlag'
import { PageErrorBoundary } from '../PortalErrorBoundary'

export function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-shell">
      <SiteHeader mainId="public-main" variant="public" dock={sessionLayoutEnabled() ? <HeaderSearch /> : undefined} />
      <SiteLanguageSuggestion />
      <main className="app-main" id="public-main" tabIndex={-1}><PageErrorBoundary>{children}</PageErrorBoundary></main>
      <SiteFooter />
    </div>
  )
}
