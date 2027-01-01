import { useState } from 'react'
import { AlertTriangle, ChevronDown, ChevronRight, Info, RefreshCw } from 'lucide-react'
import type { PublicHubLoadSource } from '../../../lib/publicHub'
import { backendSourceCaption, resolveBackendSource } from '../../../lib/backendSource'
import type { ActivitySummary } from '../../../lib/hubActivitySummary'
import { HUB_TIMEOUT_MESSAGE } from '../../../lib/hubReadWords'
import './hub-public-audit.css'

export interface HubDataHealthBannerProps {
  loadSource?: PublicHubLoadSource | null
  hubEndpointOk: boolean
  activitySummary: ActivitySummary
  /** Coverage from the displayed hub copy; omitted when no hub data is available. */
  coverageState?: string
  /** Database check from the same displayed copy, not a current health probe. */
  coverageDatabaseOk?: boolean
  liveRosterCount: number
  error?: string | null
  backendUrl?: string
  /** When true, suppress coverage/gap noise until the first hub payload settles. */
  loading?: boolean
  /** Re-requests the hub now instead of waiting for the next poll. */
  onRetry?: () => void
  /** The server asked for a pause: no Try again yet, and the next read starts by itself. */
  retryPaused?: boolean
  /** A hub request is already in flight; Try again stays in place but cannot restart it. */
  retryDisabled?: boolean
  /** The hub read still runs with no answer on screen. */
  pending?: boolean
  /** The read has missed its deadline. */
  late?: boolean
  /** The page's own chart says when it has gaps or is still empty, so these rows stay out. */
  chartSaysGaps?: boolean
}

/** A degraded coverage row stays hidden while fewer than this share of the window's minutes are missing. */
export const COVERAGE_QUIET_MISSING_SHARE = 0.01

type HealthMessage = { tone: 'warn' | 'info'; text: string; detail?: string }

export function formatCoveragePercent(pointCount: number, expectedBuckets: number): string {
  const expected = Math.max(0, Math.floor(expectedBuckets))
  const measured = Math.max(0, Math.floor(pointCount))
  if (expected === 0) return '0%'
  if (measured >= expected) return '100%'
  return `${(Math.floor((measured / expected) * 1_000) / 10).toFixed(1)}%`
}

export function HubDataHealthBanner({
  loadSource,
  hubEndpointOk,
  activitySummary,
  coverageState,
  coverageDatabaseOk,
  liveRosterCount: _liveRosterCount,
  error,
  backendUrl,
  loading = false,
  onRetry,
  retryPaused = false,
  retryDisabled = false,
  pending = false,
  late = false,
  chartSaysGaps = false,
}: HubDataHealthBannerProps) {
  const [expanded, setExpanded] = useState(false)
  // Preserve the slow-read behavior when no snapshot is available. A known
  // snapshot must still expose its coverage while its refresh is pending.
  if (coverageState == null && pending && !error && loadSource !== 'stats-fallback') return null
  if (coverageState == null && pending && late) {
    return (
      <div className="hx-health-banner" role="status" aria-live="polite">
        <div className="hx-health-banner__row hx-health-banner__row--info">
          <Info aria-hidden="true" size={16} />
          <div className="hx-health-banner__body"><span>Live data is slow — still loading…</span></div>
        </div>
      </div>
    )
  }
  const messages: HealthMessage[] = []
  const slowPending = pending && late
  if (coverageState != null && slowPending) messages.push({ tone: 'info', text: 'Live data is slow — still loading…' })

  // Batch 3 suppresses an earlier error while the current slow read is still
  // in flight. Keep that read-status behavior alongside snapshot warnings.
  if (error && !slowPending) {
    messages.push({
      tone: 'warn',
      text: loadSource == null || loadSource === 'stats-fallback'
        ? 'Live data is unavailable right now.'
        : 'Could not refresh hub data. Showing the last loaded snapshot.',
      // Only a slow answer adds something for a visitor; a server's own words ("HTTP 503") don't.
      detail: retryPaused ? 'This page tries again by itself soon.' : error === HUB_TIMEOUT_MESSAGE ? error : undefined,
    })
  }

  if (!slowPending && loadSource === 'stats-fallback' && !error) {
    // The hub page draws no aggregate stats, so this row never claims to show them. Top today
    // reads its own feed and can still load, so the row names only what the hub read feeds.
    messages.push({
      tone: 'warn',
      text: 'Hub temporarily unavailable — live channels and activity could not load.',
    })
  } else if (!slowPending && !loading && loadSource !== 'stats-fallback' && hubEndpointOk && !chartSaysGaps && activitySummary.pointCount < 2) {
    messages.push({
      tone: 'info',
      text: 'Hub connected but no activity yet — the chart fills as tracked channels send chat and emotes.',
    })
  }

  // Wait for the first snapshot before reporting gaps.
  if (!loading && !slowPending) {
    if (activitySummary.gapCount > 0 && !chartSaysGaps) {
      messages.push({
        tone: 'info',
        text: `${activitySummary.gapCount} gap${activitySummary.gapCount === 1 ? '' : 's'} in this window (minutes with no stored activity).`,
        detail:
          'Chat may still have been active during those gaps.',
      })
    }

    // Missing buckets have no row here. The chart says so itself, in one grey line under it
    // (showsMinutesMissingNote), and only below 95%.
  }

  // Keep coverage visible even when another warning occupies the primary row.
  // Operational coverage needs no row: the chart's own grey line already says when
  // minutes are missing (below 95%). A degraded snapshot with under 1% of the
  // window's minutes missing stays quiet too; critical always shows.
  const nearlyComplete = activitySummary.expectedBuckets > 0 &&
    activitySummary.missingBuckets < activitySummary.expectedBuckets * COVERAGE_QUIET_MISSING_SHARE
  const coverageText = !loading && coverageState != null
    ? coverageState === 'critical'
      ? 'Live tracking is limited in this snapshot. Charts and moments may be missing some channels.'
      : coverageState === 'degraded'
        ? nearlyComplete
          ? null
          : 'Some data is missing from this snapshot, so numbers may be incomplete.'
        : coverageState === 'operational'
          ? null
          : 'Coverage status is unknown in this snapshot, so numbers may be incomplete.'
    : null

  const databaseWarning = !loading && coverageState != null && coverageDatabaseOk === false

  if (messages.length === 0 && !coverageText && !databaseWarning) return null

  const showBackendCaption = backendUrl && resolveBackendSource(backendUrl) !== 'hosted'
  const caption = showBackendCaption ? backendSourceCaption(backendUrl) : null
  const primary = messages[0]!
  const extras = messages.slice(1)
  const PrimaryIcon = primary?.tone === 'warn' ? AlertTriangle : Info
  const canRetry = Boolean(onRetry && !slowPending && (error || loadSource === 'stats-fallback'))

  return (
    <div className="hx-health-banner" role="status" aria-live="polite">
      {databaseWarning ? (
        <div className="hx-health-banner__row hx-health-banner__row--warn">
          <AlertTriangle aria-hidden="true" size={16} />
          <div className="hx-health-banner__body"><span>Database check failed in this snapshot, so numbers may be incomplete.</span></div>
        </div>
      ) : null}
      {coverageText ? (
        <div className={`hx-health-banner__row hx-health-banner__row--${coverageState === 'operational' ? 'info' : 'warn'}`}>
          {coverageState === 'operational' ? <Info aria-hidden="true" size={16} /> : <AlertTriangle aria-hidden="true" size={16} />}
          <div className="hx-health-banner__body"><span>{coverageText}</span></div>
        </div>
      ) : null}
      {primary ? <div className={`hx-health-banner__row hx-health-banner__row--${primary.tone}`}>
        <PrimaryIcon aria-hidden="true" size={16} />
        <div className="hx-health-banner__body">
          <span>{primary.text}</span>
          {primary.detail ? (
            <span className="hx-health-banner__detail">{primary.detail}</span>
          ) : null}
        </div>
        {canRetry ? (
          <button type="button" className="hx-health-banner__toggle" onClick={onRetry} disabled={loading || retryDisabled}>
            <RefreshCw size={14} aria-hidden="true" />
            <span>Try again</span>
          </button>
        ) : null}
        {extras.length > 0 ? (
          <button
            type="button"
            className="hx-health-banner__toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
            <span>{expanded ? 'Less' : `${extras.length} more`}</span>
          </button>
        ) : null}
      </div> : null}
      {expanded
        ? extras.map((message, index) => {
            const Icon = message.tone === 'warn' ? AlertTriangle : Info
            return (
              <div
                key={index}
                className={`hx-health-banner__row hx-health-banner__row--${message.tone}`}
              >
                <Icon aria-hidden="true" size={16} />
                <div className="hx-health-banner__body">
                  <span>{message.text}</span>
                  {message.detail ? (
                    <span className="hx-health-banner__detail">{message.detail}</span>
                  ) : null}
                </div>
              </div>
            )
          })
        : null}
      {caption ? <div className="hx-health-banner__caption muted">{caption}</div> : null}
    </div>
  )
}
