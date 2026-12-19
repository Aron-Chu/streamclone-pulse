/**
 * Per-channel reviewed summary chunks, loaded on demand during in-app SPA navigation.
 * Direct document loads already carry the prerendered summary inside #reviewed-recap-summary
 * and seed this in-memory cache so Back/Forward stays synchronous with zero extra fetches.
 */
interface ChannelStatsPayload {
  path: string
  html: string
}

type ChannelStatsLoader = () => Promise<{ default: ChannelStatsPayload }>

const rawLoaders = import.meta.glob<{ default: ChannelStatsPayload }>('../generated/reviewed-channel-stats/*.json')

const loadersByPath = new Map<string, ChannelStatsLoader>()
for (const [key, loader] of Object.entries(rawLoaders)) {
  const match = /\/([a-z0-9_]+)\.json$/i.exec(key)
  if (match) loadersByPath.set(`/analytics/${match[1].toLowerCase()}`, loader)
}

const cachedChannelHtml = new Map<string, string>()
const inflightChannelLoads = new Map<string, Promise<ReviewedChannelLoadResult>>()

export function hasReviewedChannelStats(canonicalPath: string): boolean {
  return cachedChannelHtml.has(canonicalPath) || loadersByPath.has(canonicalPath)
}

export function getCachedReviewedChannelHtml(canonicalPath: string): string | null {
  return cachedChannelHtml.get(canonicalPath) ?? null
}

export function seedReviewedChannelHtml(canonicalPath: string, html: string): void {
  if (!canonicalPath || !html) return
  cachedChannelHtml.set(canonicalPath, html)
}

/**
 * Why an on-demand summary is missing: `unavailable` when its chunk did not arrive (offline, a dropped
 * request, or a deploy that removed it), `invalid` when the chunk arrived without this page's summary.
 * Failures are not cached, so a later visit asks again; note that browsers keep a failed module fetch
 * for the life of the document, so only a document load (the canonical link) truly retries the chunk.
 */
export type ReviewedChannelLoadResult =
  | { ok: true; html: string }
  | { ok: false; reason: 'unavailable' | 'invalid' }

export function loadReviewedChannelHtml(canonicalPath: string): Promise<ReviewedChannelLoadResult> {
  const cached = cachedChannelHtml.get(canonicalPath)
  if (cached !== undefined) return Promise.resolve({ ok: true, html: cached })
  const existing = inflightChannelLoads.get(canonicalPath)
  if (existing) return existing
  const loader = loadersByPath.get(canonicalPath)
  if (!loader) return Promise.resolve({ ok: false, reason: 'invalid' })
  const promise = loader()
    .then((mod): ReviewedChannelLoadResult => {
      const payload = mod?.default
      if (payload && payload.path === canonicalPath && typeof payload.html === 'string' && payload.html) {
        cachedChannelHtml.set(canonicalPath, payload.html)
        return { ok: true, html: payload.html }
      }
      return { ok: false, reason: 'invalid' }
    }, (): ReviewedChannelLoadResult => ({ ok: false, reason: 'unavailable' }))
    .finally(() => {
      inflightChannelLoads.delete(canonicalPath)
    })
  inflightChannelLoads.set(canonicalPath, promise)
  return promise
}

export function resetReviewedChannelHtmlCache(): void {
  cachedChannelHtml.clear()
  inflightChannelLoads.clear()
}
