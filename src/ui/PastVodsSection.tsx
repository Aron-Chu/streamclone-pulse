import { useEffect, useId, useState } from 'react'
import { t } from './uiText.ts'
import type { PastVodRow } from '../shared/messages.ts'
import { buildHubAnalyticsUrl, defaultWebAnalyticsBaseUrlForApi, resolveStreamAnalyticsHref } from '../shared/analyticsLinks.ts'
import { sendBackgroundMessage } from '../content/bridge.ts'
import {
  buildTwitchVodUrl,
  formatPastVodDate,
  formatPastVodDuration,
  vodThumbnailUrl,
} from '../shared/pastVods.ts'
import { safeImageUrl } from '../shared/safeUrl.ts'
import { MAX_PAST_STREAM_ROWS } from './chatActivityEmotes.ts'
import { OutLink, PastVodsCard, PastVodsEmpty, PastVodsLoading } from './pastVodsCard.tsx'

export interface PastVodsSectionProps {
  login: string
  /** The page's VOD id on a growing live VOD, so the worker accepts the /videos/{id} tab. */
  vodId?: string | null
  backendUrl: string
  liveStreamId?: string
  isLive?: boolean
  channelOffline?: boolean
  onOpenFromStart?: () => void
  /** When set, skip background fetch and render these rows (landing demo). */
  demoRows?: PastVodRow[]
  demoMode?: boolean
}

export function PastVodsSection({
  login,
  vodId,
  backendUrl,
  liveStreamId,
  isLive,
  channelOffline = false,
  onOpenFromStart,
  demoRows,
  demoMode = false,
}: PastVodsSectionProps) {
  const [rows, setRows] = useState<PastVodRow[]>(demoRows ?? [])
  const [loading, setLoading] = useState(!demoRows)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  // One row open at a time; a second row's toggle closes the first.
  const [openRow, setOpenRow] = useState<string | null>(null)
  const [requestNonce, setRequestNonce] = useState(0)

  useEffect(() => {
    if (demoRows) {
      setRows(demoRows)
      setLoading(false)
      setError(null)
      return
    }
    let mounted = true
    setLoading(true)
    setError(null)
    setExpanded(false)
    void (async () => {
      try {
        const res = await sendBackgroundMessage({
          type: 'LIST_PAST_VODS',
          login,
          liveStreamId,
          isLive,
          contextVodId: vodId ?? undefined,
        })
        if (!mounted) return
        // A refused or dead request is a failed load, never "no stream history".
        if (!('type' in res) || res.type !== 'PAST_VODS') throw new Error('past_vods_failed')
        setRows(res.items)
        setError(res.error ?? null)
      } catch (err) {
        if (!mounted) return
        setRows([])
        setError(err instanceof Error ? err.message : 'past_vods_failed')
      } finally {
        if (mounted) setLoading(false)
      }
    })()
    return () => {
      mounted = false
    }
  }, [login, vodId, liveStreamId, isLive, demoRows, requestNonce])

  const visibleRows = expanded ? rows : rows.slice(0, MAX_PAST_STREAM_ROWS)
  const hiddenCount = Math.max(0, rows.length - MAX_PAST_STREAM_ROWS)

  // D2: rows, Watch, Stats and the history footer are real links (hover shows
  // the address, middle click opens a background tab). The landing demo keeps
  // inert buttons, since its rows are samples with nowhere to go.
  const hubHref = demoMode ? null : buildHubAnalyticsUrl(defaultWebAnalyticsBaseUrlForApi(backendUrl))
  function analyticsHref(streamId: string): string | null {
    return demoMode ? null : resolveStreamAnalyticsHref({ apiBaseUrl: backendUrl, channelLogin: login, streamId })
  }

  return (
    <PastVodsCard channelOffline={channelOffline} meta={loading ? '…' : String(rows.length)}>
      {loading ? <PastVodsLoading /> : null}

      {!loading && rows.length === 0 ? (
        <PastVodsEmpty error={!!error} hubHref={hubHref} demoMode={demoMode} onRetry={() => setRequestNonce(value => value + 1)} />
      ) : null}

      {!loading && rows.length > 0 ? (
        <div className="pulse-past-vod-shell" data-past-vods-state="ready">
          <div role="list" className="pulse-pv-list">
            {visibleRows.map(row => (
              <PastVodRowCard
                key={row.streamId}
                row={row}
                login={login}
                backendUrl={backendUrl}
                analyticsHref={analyticsHref(row.streamId)}
                vodHref={!demoMode && row.videoId ? buildTwitchVodUrl(row.videoId) : null}
                open={openRow === row.streamId}
                onToggle={() => setOpenRow(id => (id === row.streamId ? null : row.streamId))}
                onFromStart={row.analyticsStatus === 'current-live' ? onOpenFromStart : undefined}
              />
            ))}
          </div>
          {hiddenCount > 0 && !expanded ? (
            <button type="button" className="pulse-past-vod-footer" disabled={demoMode} onClick={demoMode ? undefined : () => setExpanded(true)}>
              View all ({rows.length}) →
            </button>
          ) : (
            <OutLink href={hubHref} className="pulse-past-vod-footer" disabled={demoMode}>
              Open all stream history →
            </OutLink>
          )}
        </div>
      ) : null}
    </PastVodsCard>
  )
}

/**
 * Twitch's live preview for a channel. A stream Twitch is still recording has
 * no VOD picture yet (or a "processing" one on a host we do not load), so the
 * live row shows this instead. 160x90 stays crisp at the 72 px thumb.
 */
export function twitchLivePreviewUrl(login: string, width = 160, height = 90): string | undefined {
  const name = login.trim().toLowerCase()
  if (!/^[a-z0-9_]{1,25}$/.test(name)) return undefined
  return `https://static-cdn.jtvnw.net/previews-ttv/live_user_${name}-${width}x${height}.jpg`
}

export function pastVodThumbSrc(row: PastVodRow, login: string, backendUrl: string): string | undefined {
  const vodThumb = safeImageUrl(vodThumbnailUrl(row.thumbnailUrl, 80, 45), backendUrl)
  if (vodThumb) return vodThumb
  if (row.analyticsStatus !== 'current-live') return undefined
  return safeImageUrl(twitchLivePreviewUrl(login), backendUrl)
}

/** A flag only when a stream's chart is missing or has gaps (board P1 + P7); a charted stream says nothing. */
const CHART_FLAG: Record<string, string> = { 'stats-only': 'No chart', 'sync-interrupted': 'Chart has gaps', unknown: 'Not charted' }

/**
 * Board P1: one compact line per stream (picture, title, then date or Live,
 * length, flag, No VOD and game; the end ellipsizes, so the first two survive). The row is a toggle; open, it shows the actions this stream
 * really has as quiet buttons: From start (the live row), Watch (a VOD) and Stats.
 */
function PastVodRowCard({
  row,
  login,
  backendUrl,
  analyticsHref,
  vodHref,
  open,
  onToggle,
  onFromStart,
}: {
  row: PastVodRow
  login: string
  backendUrl: string
  analyticsHref: string | null
  vodHref: string | null
  open: boolean
  onToggle: () => void
  onFromStart?: () => void
}) {
  const src = pastVodThumbSrc(row, login, backendUrl)
  // A picture that fails to load (an offline preview, a dead VOD thumb), or a
  // stream with none, leaves a plain tile, as the chart's game cards do: never a word or a broken image.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const thumb = src && src !== failedSrc ? src : undefined
  const id = useId()
  const live = row.analyticsStatus === 'current-live'
  const meta = [
    live ? t('Live') : formatPastVodDate(row.startedAt),
    // Length second, so it survives the end-of-line cut at the narrowest sidebar.
    formatPastVodDuration(row.durationMinutes),
    t(CHART_FLAG[row.analyticsStatus] ?? ''),
    // A live stream is not finished, so it has no VOD yet rather than none.
    live || row.videoId ? '' : t('No VOD'),
    row.category,
  ].filter(Boolean).join(' · ')

  return (
    <article className="pulse-past-vod-row pulse-pv-row" role="listitem" data-open={open || undefined}>
      <button type="button" className="pulse-past-vod-main pulse-pv-main" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className="pulse-pv-thumb-wrap">
          {thumb ? <img src={thumb} alt="" className="pulse-pv-thumb" loading="lazy" decoding="async" onError={() => setFailedSrc(thumb)} /> : null}
        </span>
        <span className="pulse-pv-copy">
          <strong className="pulse-past-vod-title pulse-pv-title">{row.title}</strong>
          <span className="pulse-pv-meta" data-live={live || undefined}>{meta}</span>
        </span>
        <span className="pulse-tm-chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {/* Always drawn so it can unfold; closed, it is hidden from focus and screen readers. */}
      <div id={id} className="pulse-pv-reveal">
        <div>
          <div className="pulse-past-vod-actions">
            {onFromStart ? (
              <button type="button" className="pulse-quiet-btn" onClick={onFromStart}>
                {t('From start')}
              </button>
            ) : null}
            {row.videoId ? (
              <OutLink href={vodHref} className="pulse-quiet-btn">
                <span aria-hidden="true" className="pulse-past-vod-play">▶</span>
                {t('Watch')}
              </OutLink>
            ) : null}
            <OutLink href={analyticsHref} className="pulse-quiet-btn">
              {t('Stats')}
            </OutLink>
          </div>
        </div>
      </div>
    </article>
  )
}
