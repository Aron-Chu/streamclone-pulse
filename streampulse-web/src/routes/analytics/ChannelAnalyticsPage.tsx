import { lazy, Suspense } from 'react'
import { useParams } from 'react-router-dom'
import { isChannelRouteLogin } from '../../lib/channelRoute'
import { resolvePageMetadata } from '../../lib/pageMetadata'
import { hasReviewedChannelStats } from '../../ui/reviewedChannelStatsLoader'
import NotFound from '../public/NotFound'
import { AnalyticsRouteFallback } from '../AnalyticsRouteFallback'

function shouldPreloadConsole(): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false
  if (document.getElementById('reviewed-recap-summary')) return false
  const meta = resolvePageMetadata(window.location.pathname, window.location.search)
  return !(meta.robots === 'index,follow' && hasReviewedChannelStats(meta.canonicalPath))
}

// The console's code starts with this page's view, not after it: every page but a reviewed recap
// (its summary template is in the document, or it is a reviewed channel profile) mounts the console at once.
const ConsoleChannelView = lazy(() => {
  if (shouldPreloadConsole()) import('@streampulse/analytics-console').catch(() => {})
  return import('./ConsoleChannelView')
})

/**
 * Public, no-login channel analytics for a Twitch channel.
 *
 * The Streamclone analytics console is the only supported channel surface.
 * Legacy preview query parameters are deliberately ignored so bookmarked links
 * cannot reactivate a retired analytics stack.
 */
export default function ChannelAnalyticsPage() {
  const { login = '' } = useParams<{ login: string }>()
  return isChannelRouteLogin(login) ? <ValidChannelAnalyticsPage /> : <NotFound />
}

function ValidChannelAnalyticsPage() {
  return (
    <Suspense fallback={<AnalyticsRouteFallback />}>
      <ConsoleChannelView />
    </Suspense>
  )
}
