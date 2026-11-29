import { useLocation } from 'react-router-dom'
import reviewedMetadata from '../generated/recap-page-metadata.json'
import channelStats from '../generated/reviewed-channel-stats.json'
import { resolvePageMetadata } from '../lib/pageMetadata'
import { InstallCta } from './components/InstallCta'
import { AnalyticsPreferences } from './components/AnalyticsPreferences'

const reviewedChannels: Record<string, string> = channelStats

/** Both sources contain only the markup rendered by the reviewed snapshot build. */
function reviewedSummaryHtml(pathname: string, search: string): string | null {
  const metadata = resolvePageMetadata(pathname, search)
  if (metadata.robots !== 'index,follow' || !Object.prototype.hasOwnProperty.call(reviewedMetadata, metadata.canonicalPath)) return null
  const template = document.getElementById('reviewed-recap-summary')
  if (template instanceof HTMLTemplateElement && template.dataset.canonicalPath === metadata.canonicalPath) return template.innerHTML
  return reviewedChannels[metadata.canonicalPath] ?? null
}

/** True when this page shows the reviewed summary, whose h1 is then the page's heading. */
export function useReviewedRecapShown(): boolean {
  const { pathname, search } = useLocation()
  return reviewedSummaryHtml(pathname, search) !== null
}

/** Keep the reviewed initial summary useful after the interactive app boots.
 * The inert template is produced only by the escaped, strict build-time renderer.
 * It is never populated from a URL, API response or arbitrary client HTML.
 */
export function ReviewedRecapSummary() {
  const { pathname, search } = useLocation()
  const html = reviewedSummaryHtml(pathname, search)
  if (!html) return null
  return <section aria-label="Reviewed reaction summary" data-reviewed-recap-mounted>
    <div dangerouslySetInnerHTML={{ __html: html }} />
    <div className="public-document panel">
      <InstallCta />
      <AnalyticsPreferences />
    </div>
  </section>
}
