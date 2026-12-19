import { useContext, useEffect, useLayoutEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import reviewedMetadata from '../generated/recap-page-metadata.json'
import { resolvePageMetadata } from '../lib/pageMetadata'
import { PlacedInPage, readPrerenderedRecapTemplate, ReviewedRecapBoot, ServedSummary } from './ReviewedRecapBoot'
import {
  getCachedReviewedChannelHtml,
  hasReviewedChannelStats,
  loadReviewedChannelHtml,
  seedReviewedChannelHtml,
} from './reviewedChannelStatsLoader'
import { staleBuildReloadStarted } from './staleBuildReload'

export { ReviewedRecapBoot }

function resolveReviewedTarget(pathname: string, search: string): { canonicalPath: string; syncHtml: string | null; canLoadChannel: boolean } | null {
  const metadata = resolvePageMetadata(pathname, search)
  if (metadata.robots !== 'index,follow' || !Object.prototype.hasOwnProperty.call(reviewedMetadata, metadata.canonicalPath)) return null
  const template = readPrerenderedRecapTemplate(pathname, search)
  if (template) {
    seedReviewedChannelHtml(template.canonicalPath, template.html)
    return { canonicalPath: template.canonicalPath, syncHtml: template.html, canLoadChannel: false }
  }
  const cached = getCachedReviewedChannelHtml(metadata.canonicalPath)
  if (cached) return { canonicalPath: metadata.canonicalPath, syncHtml: cached, canLoadChannel: false }
  if (hasReviewedChannelStats(metadata.canonicalPath)) {
    return { canonicalPath: metadata.canonicalPath, syncHtml: null, canLoadChannel: true }
  }
  return null
}

/** True when this page shows a reviewed summary (synchronously from document template or on-demand channel chunk). */
export function useReviewedRecapShown(): boolean {
  const { pathname, search } = useLocation()
  return resolveReviewedTarget(pathname, search) !== null
}

/** How long a page that already asked for its one stale-build reload waits for it before saying so. */
export const RELOAD_GRACE_MS = 4000

type ChannelLoadState =
  | { path: string; status: 'loaded'; html: string }
  | { path: string; status: 'failed'; offline: boolean }

/** The page title without the site name, so a failed profile keeps its own h1. */
function reviewedPageHeading(canonicalPath: string): string {
  const entry = (reviewedMetadata as Record<string, { title?: string }>)[canonicalPath]
  const title = typeof entry?.title === 'string' ? entry.title : ''
  return title.replace(/\s+[—-]\s+StreamPulse$/, '') || 'Twitch chat stats'
}

/**
 * Shown when a profile's summary chunk did not arrive and no automatic reload is coming. The
 * reload link is a plain anchor, not a router Link: a document load gets the server's saved
 * summary and asks for the current build, which an in-page retry cannot (the browser keeps a
 * failed module fetch for the life of the document).
 */
function ReviewedSummaryUnavailable({ canonicalPath, offline }: { canonicalPath: string; offline: boolean }) {
  return <section aria-label="Reviewed reaction summary" data-reviewed-recap-failed className="panel public-document">
    <h1>{reviewedPageHeading(canonicalPath)}</h1>
    <p className="muted" role="alert">{offline
      ? 'You’re offline, so this summary didn’t load. Reconnect, then reload the profile.'
      : 'This summary didn’t load. Reloading the profile fetches the saved version from the server.'}</p>
    <p className="public-document__actions">
      <a href={canonicalPath}>Reload this profile</a>
      <Link to="/recaps">Browse all recaps</Link>
    </p>
  </section>
}

/**
 * Keep the reviewed initial summary useful after the interactive app boots, and load per-channel
 * reviewed HTML on demand during in-app navigation without inflating the shared entry bundle.
 * Both sources are produced only by the escaped, strict build-time renderer. Every result is keyed
 * by its page, so a late answer for one creator never shows on another.
 */
export function ReviewedRecapSummary() {
  const { pathname, search } = useLocation()
  const target = resolveReviewedTarget(pathname, search)
  const [load, setLoad] = useState<ChannelLoadState | null>(null)

  useEffect(() => {
    if (!target || target.syncHtml || !target.canLoadChannel) return undefined
    const path = target.canonicalPath
    let active = true
    let graceTimer: ReturnType<typeof setTimeout> | undefined
    // Coming back to a page that failed before: ask again, showing the loading state meanwhile.
    setLoad(previous => (previous?.path === path && previous.status === 'failed' ? null : previous))
    void loadReviewedChannelHtml(path).then(result => {
      if (!active) return
      if (result.ok) {
        setLoad({ path, status: 'loaded', html: result.html })
        return
      }
      const fail = () => {
        if (active) setLoad({ path, status: 'failed', offline: typeof navigator !== 'undefined' && navigator.onLine === false })
      }
      // A missing chunk may have started this tab's one stale-build reload, whose new document
      // carries the summary; say it failed only if that reload has not replaced the page by then.
      if (result.reason === 'unavailable' && staleBuildReloadStarted()) graceTimer = setTimeout(fail, RELOAD_GRACE_MS)
      else fail()
    })
    return () => {
      active = false
      if (graceTimer !== undefined) clearTimeout(graceTimer)
    }
  }, [target?.canonicalPath, target?.syncHtml, target?.canLoadChannel])

  if (!target) return null
  const current = load?.path === target.canonicalPath ? load : null
  const html = target.syncHtml ?? (current?.status === 'loaded' ? current.html : null)
  if (html) {
    // The summary ends with the install guide link; the site header has Add to Chrome and the footer
    // has Analytics preferences, so no second install card follows it.
    return <section aria-label="Reviewed reaction summary" data-reviewed-recap-mounted>
      <ServedSummary canonicalPath={target.canonicalPath} html={html} />
    </section>
  }
  if (current?.status === 'failed') return <ReviewedSummaryUnavailable canonicalPath={target.canonicalPath} offline={current.offline} />
  return <section aria-label="Reviewed reaction summary" data-reviewed-recap-loading aria-busy="true" />
}

/** The summary in the page, under the site header. It takes over from the boot copy before the next paint. */
export function PlacedReviewedRecapSummary() {
  const setPlaced = useContext(PlacedInPage)
  useLayoutEffect(() => {
    setPlaced(true)
    return () => setPlaced(false)
  }, [setPlaced])
  return <ReviewedRecapSummary />
}
