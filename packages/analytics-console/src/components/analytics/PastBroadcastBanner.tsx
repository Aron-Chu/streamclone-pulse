import type { AnalyticsStream } from '../../apiTypes.ts'
import { duration, formatDateTime } from '../../utils/consoleFormat.ts'
import { RelativeTimeText } from './RelativeTimeText.tsx'

/**
 * The session lifecycle facts prod showed as a row above the chart, as they
 * read in one sentence ("Past stream · Offline confirmed … · Started … ·
 * Measured span 1h 0m"). Null while the row would not show: live collection,
 * a sync in progress, or no chart data yet.
 */
export function sessionLifecycleSentence({
  isLiveRoute,
  isActiveLiveCollector,
  stream,
  syncing = false,
  hasChartData = false,
  ended = false,
}: {
  isLiveRoute: boolean
  isActiveLiveCollector: boolean
  stream?: AnalyticsStream
  syncing?: boolean
  hasChartData?: boolean
  /** The page's shared ended rule (sessionIsEnded) says this stream ended: no "lifecycle unknown" for it. */
  ended?: boolean
}): { phrase: string; sentence: string } | null {
  if (isActiveLiveCollector || syncing || !hasChartData) return null
  const startedLabel = stream?.startedAt ? formatDateTime(stream.startedAt) : null
  const durationLabel = duration(stream)
  const lifecycleKnown = stream?.lifecycleState === 'confirmed_ended' || ended
  const lifecycleUnknown = !stream?.lifecycleState || stream.lifecycleState === 'unknown'
  const parts = isLiveRoute
    ? lifecycleKnown ? ['Streamer offline', 'Showing the last stream']
      : lifecycleUnknown ? ['Not known if this stream has ended', 'Showing the measured stream'] : ['Showing the measured stream']
    : [lifecycleKnown ? 'Past stream' : lifecycleUnknown ? 'Not known if this stream has ended' : 'Measured stream']
  if (!isLiveRoute && stream?.lifecycleState === 'confirmed_ended') {
    parts.push(`Offline confirmed ${formatDateTime(stream?.lifecycleDetectedAt)} (exact end time unknown)`)
  }
  if (startedLabel) parts.push(`Started ${startedLabel}`)
  if (durationLabel && durationLabel !== '-') parts.push(`Measured span ${durationLabel}`)
  return { phrase: parts[0]!, sentence: parts.join(' · ') }
}

/**
 * d3-v2 session-original: the lifecycle row is merged into the meta line.
 * "Started 11h ago" is the visible item; the date and the lifecycle sentence
 * are its title, and the sentence stays in the page, visually hidden, for
 * screen readers. On the channel door ("live") route the row's "Open session
 * page" link becomes its own meta item.
 *
 * Keeps prod's hooks: `data-session-lifecycle-row` on the item that carries
 * the lifecycle words, `data-has-action` when the meta line holds the row's
 * link (Watch VOD or Open stream page).
 */
export function SessionLifecycleMeta({
  isLiveRoute,
  isActiveLiveCollector,
  stream,
  syncing = false,
  hasChartData = false,
  hasVodLink = false,
  sessionStreamId,
  channelLogin,
  buildSessionPath,
  streamedLine,
  ended = false,
  rangeLine = null,
}: {
  isLiveRoute: boolean
  isActiveLiveCollector: boolean
  stream?: AnalyticsStream
  syncing?: boolean
  hasChartData?: boolean
  /** The meta line shows "Watch VOD" (rendered by the page, after "Updated"). */
  hasVodLink?: boolean
  sessionStreamId?: string
  channelLogin: string
  buildSessionPath: (login: string, streamId: string) => string
  /** An ended stream: "Streamed Oct 29 · 4h" in place of "Started 3d ago". */
  streamedLine?: string | null
  /** The shared ended rule (sessionIsEnded): the hidden sentence says "Past stream", not "lifecycle unknown". */
  ended?: boolean
  /** Session layout v2: the header's one time range is the visible item in place of "Started …". It keeps the
   *  lifecycle sentence (its title and the hidden status), so an unknown lifecycle still says so. */
  rangeLine?: string | null
}) {
  const lifecycle = sessionLifecycleSentence({ isLiveRoute, isActiveLiveCollector, stream, syncing, hasChartData, ended })
  const sessionPath = lifecycle && isLiveRoute && sessionStreamId?.trim()
    ? buildSessionPath(channelLogin, sessionStreamId.trim())
    : null
  const startedAt = stream?.startedAt
  const lifecycleHooks = lifecycle
    ? {
        'data-session-lifecycle-row': '',
        'data-has-action': sessionPath || hasVodLink ? '' : undefined,
      }
    : {}
  // The range already reads the date and times, so its title is the lifecycle sentence alone.
  const title = rangeLine
    ? lifecycle?.sentence
    : [startedAt ? formatDateTime(startedAt) : null, lifecycle?.sentence].filter(Boolean).join(' · ') || undefined

  // "Dec 25, from 5:47 PM MST": beside a phone's Watch live picture the day goes (sp-session-page.css), as the
  // heading above says it.
  const fromAt = rangeLine?.indexOf('from ') ?? -1

  return (
    <>
      {startedAt ? (
        <span className="mi" title={title} {...lifecycleHooks}>
          {rangeLine
            ? <span data-session-time-range>{fromAt > 0 ? <><span className="ssp-range-day">{rangeLine.slice(0, fromAt)}</span>{rangeLine.slice(fromAt)}</> : rangeLine}</span>
            : streamedLine ? <span data-session-streamed>{streamedLine}</span> : <RelativeTimeText prefix="Started" value={startedAt} />}
          {lifecycle ? <span role="status" className={lifecycle.phrase === 'Not known if this stream has ended' ? 'ssp-unknown' : 'sr-only'}>
            {lifecycle.phrase === 'Not known if this stream has ended' ? '· ' + lifecycle.phrase : '. ' + lifecycle.sentence}
          </span> : null}
        </span>
      ) : lifecycle ? (
        // No start time to hang the facts on: the phrase itself is the item.
        <span className="mi" title={lifecycle.sentence} {...lifecycleHooks}>
          <span role="status">{lifecycle.phrase}</span>
        </span>
      ) : null}
      {sessionPath ? (
        <span className="mi">
          <a href={sessionPath}>Open stream page</a>
        </span>
      ) : null}
    </>
  )
}
