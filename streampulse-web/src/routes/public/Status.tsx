import { useEffect, useState } from 'react'
import { measurementTimeMs } from '@streampulse/pulse-core'
import { Link } from 'react-router-dom'
import { apiClient, getBackendUrl } from '../../lib/apiClient'
import { backendSourceHost, resolveBackendSource } from '../../lib/backendSource'
import { portalReleaseShort } from '../../lib/portalRelease'
import { PublicLayout } from '../../ui/components/PublicLayout'
import './status.css'

interface PublicStatusPayload {
  status?: string; api?: string; degraded?: boolean; incident?: string | null; updatedAt?: string
  components?: { api?: string; coverage?: string; corpus?: string }
}
interface ExtensionHealthPayload { ok?: boolean; version?: string }
type ProbeResult<T> = { data: T | null; error: string | null; unchecked?: boolean }
/** The verdict when the service runs and only coverage or chat tracking is behind: a word, then a line under it. */
export const QUIET_ONLY_WORD = 'Running'
export const QUIET_ONLY_LINE = 'A few channels are quiet.'
/** The verdict when nothing is reported wrong but a part gave no answer; the line under it names the parts. */
export const PARTLY_CHECKED_WORD = 'Partly checked'
/** What a row's state means for the reader (board site-pages-30nov, Status ★A, 30 Nov); only these were approved.
 *  Website says only what its check measures: the API answers. The board's "Pages and the Hub load." claimed the Hub
 *  without checking it (review, 30 Nov; Aron approved this line the same day). */
const ROW_MEANING: Readonly<Record<string, Partial<Record<State, string>>>> = {
  Website: { operational: 'The StreamPulse API is answering.' },
  'Live chat tracking': { degraded: 'Live charts may run a little behind.' },
  'Twitch panel data': { degraded: 'The panel on Twitch may fill in slowly.' },
}

// 'unchecked' is this browser failing to ask (timeout, no network, asked too often), not the service being down.
type State = 'operational' | 'degraded' | 'unavailable' | 'unchecked' | 'unknown'

const PORTAL_VERSION_DISPLAY = portalReleaseShort()

function normalizedState(value: unknown): State {
  if (typeof value !== 'string') return 'unknown'
  const state = value.trim().toLowerCase()
  if (['up', 'ok', 'healthy', 'active', 'operational'].includes(state)) return 'operational'
  if (['down', 'offline', 'failed', 'unavailable'].includes(state)) return 'unavailable'
  if (['degraded', 'partial', 'stale'].includes(state)) return 'degraded'
  return 'unknown'
}
function stateLabel(state: State) {
  return state === 'operational' ? 'Working' : state === 'degraded' ? 'Slow' : state === 'unavailable' ? 'Down' : state === 'unchecked' ? "Couldn't check" : 'Unknown'
}
/** The worst of several states; an unknown one is never read as working. */
function worstState(states: State[]): State {
  for (const state of ['unavailable', 'unchecked', 'degraded', 'unknown'] as const) if (states.includes(state)) return state
  return 'operational'
}
function safeDataTime(value?: string): string {
  const timestamp = measurementTimeMs(value)
  return timestamp != null ? new Date(timestamp).toLocaleString() : 'Unknown'
}
function versionLabel(value?: unknown): string {
  const clean = typeof value === 'string' ? value.trim().replace(/^v+/i, '') : ''
  return clean ? `v${clean}` : 'Unknown'
}
async function probeJson<T>(url: string, signal: AbortSignal): Promise<ProbeResult<T>> {
  try {
    const response = await apiClient<T>(url, { signal, timeoutMs: 8_000, maxResponseBytes: 64 * 1024 })
    return { data: response.data, error: null }
  } catch (error) {
    const kind = (error as { kind?: unknown } | null)?.kind
    const unchecked = signal.aborted || kind === 'timeout' || kind === 'unreachable' || kind === 'aborted' || kind === 'rate_limited'
    return { data: null, error: signal.aborted ? 'Status probe timed out' : error instanceof Error ? error.message : 'Status probe failed', unchecked }
  }
}

export default function Status() {
  const backendUrl = getBackendUrl().replace(/\/+$/, '')
  const backendSource = resolveBackendSource(backendUrl)
  const [statusProbe, setStatusProbe] = useState<ProbeResult<PublicStatusPayload>>({ data: null, error: null })
  const [healthProbe, setHealthProbe] = useState<ProbeResult<ExtensionHealthPayload>>({ data: null, error: null })
  const [checkedAt, setCheckedAt] = useState<Date | null>(null)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 8_000)
    let cancelled = false
    void Promise.all([
      probeJson<PublicStatusPayload>(`${backendUrl}/v1/public/status`, controller.signal),
      probeJson<ExtensionHealthPayload>(`${backendUrl}/v1/extension/health`, controller.signal),
    ]).then(([status, health]) => {
      if (cancelled) return
      setStatusProbe(status); setHealthProbe(health); setCheckedAt(new Date()); setLoading(false)
    }).finally(() => window.clearTimeout(timeout))
    return () => { cancelled = true; window.clearTimeout(timeout); controller.abort() }
  }, [backendUrl, attempt])

  const probeState = (probe: ProbeResult<unknown>): State => probe.unchecked ? 'unchecked' : 'unavailable'
  const statusState: State = statusProbe.error ? probeState(statusProbe) : normalizedState(statusProbe.data?.status)
  const componentStates = Object.values(statusProbe.data?.components ?? {}).map(normalizedState)
  const probeFailures = [statusProbe, healthProbe].filter(probe => probe.error)
  // A check that could not run never hides a "down" the status answer already gave.
  const overall: State = loading ? 'unknown'
    : probeFailures.some(probe => !probe.unchecked) || componentStates.includes('unavailable') ||
      (probeFailures.length > 0 && statusState === 'unavailable') ? 'unavailable'
    : probeFailures.length ? 'unchecked'
    : statusProbe.data?.degraded || healthProbe.data?.ok === false || componentStates.includes('degraded') ? 'degraded'
    : statusState === 'operational' && healthProbe.data?.ok === true ? 'operational' : statusState === 'operational' ? 'unknown' : statusState
  // One plain sentence, whatever failed and however often.
  const problem = !probeFailures.length ? null
    : probeFailures.some(probe => !probe.unchecked) ? 'StreamPulse answered with an error. Try again in a minute.' : 'We couldn’t check right now. Try again in a minute.'
  // Only coverage or chat tracking is behind while the API and the panel answer: the service is
  // running and some channels are quiet. That reads neutral, not as an outage; amber stays for Down.
  const components = statusProbe.data?.components ?? {}
  // A top-level "down" still reads as Down, never as a quiet line.
  const quietOnly = overall === 'degraded' && statusState !== 'unavailable' && healthProbe.data?.ok === true &&
    normalizedState(components.api ?? statusProbe.data?.api ?? 'operational') === 'operational' &&
    (['coverage', 'corpus'] as const).some((key) => normalizedState(components[key]) === 'degraded') &&
    Object.entries(components).every(([key, value]) => key === 'coverage' || key === 'corpus' || normalizedState(value) === 'operational')
  const fromStatus = (value: unknown): State => loading ? 'unknown' : statusProbe.error ? probeState(statusProbe) : normalizedState(value)
  // This page is the website, so an API that answers with an error leaves it unchecked, never down.
  const websiteState = !loading && statusProbe.error ? 'unchecked' : fromStatus(statusProbe.data?.components?.api ?? statusProbe.data?.api)
  const chatTrackingState = fromStatus(statusProbe.data?.components?.corpus)
  // What the Twitch panel shows comes from the extension API and the coverage engine behind it.
  const panelState = worstState([
    loading ? 'unknown' : healthProbe.error ? probeState(healthProbe) : healthProbe.data?.ok === true ? 'operational' : healthProbe.data?.ok === false ? 'degraded' : 'unknown',
    fromStatus(statusProbe.data?.components?.coverage),
  ])
  // The summary can say all is well while a part of it gave no answer: that is not a whole check.
  const noAnswer = overall !== 'operational' ? [] : ([
    ['Website', websiteState], ['Live chat tracking', chatTrackingState], ['Twitch panel data', panelState],
  ] as const).filter(([, state]) => state === 'unknown').map(([label]) => label)
  const tone = (state: State) => state === 'operational' ? 'ok' : state === 'degraded' ? 'slow' : state === 'unavailable' ? 'down' : 'unknown'
  const row = (label: string, state: State) => {
    const meaning = loading ? undefined : ROW_MEANING[label]?.[state]
    return <div className="status-row">
      <span className="status-row__label">{label}</span>
      {meaning ? <p className="status-row__meaning">{meaning}</p> : null}
      <span className={`status-row__state status-row__state--${loading ? 'unknown' : tone(state)}`}><i aria-hidden="true" />{loading ? 'Checking…' : stateLabel(state)}</span>
    </div>
  }
  // Only coverage behind reads neutral, not amber: the service is running.
  const verdictTone = loading || quietOnly || noAnswer.length ? 'unknown' : tone(overall)
  // The build has no service probes. Name the page without publishing a transient check.
  const word = import.meta.env.SSR ? 'Service status' : loading ? 'Checking systems…' : quietOnly ? QUIET_ONLY_WORD : noAnswer.length ? PARTLY_CHECKED_WORD : stateLabel(overall)
  const line = loading ? null : quietOnly ? QUIET_ONLY_LINE
    : noAnswer.length ? `No answer yet for ${noAnswer.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : overall === 'unavailable' || overall === 'unchecked' ? null : 'Public service health.'
  const version = versionLabel(healthProbe.data?.version)

  return <PublicLayout><section className="status-page" data-testid="status-page">
    <header data-nosnippet="" className={`status-verdict status-verdict--${verdictTone}`} data-testid="status-overall" data-tone={verdictTone}>
      <span className="status-verdict__dot" aria-hidden="true"><i /></span>
      <div className="status-verdict__text">
        <h1>{!import.meta.env.SSR && <span className="sr-only">System Status: </span>}<span className="status-verdict__word">{word}</span></h1>
        {line ? <p>{line}</p> : null}
      </div>
      <div className="status-verdict__check">
        {/* The probe line holds the Checked line's place, so nothing moves when the checks answer. */}
        {loading ? <p className="status-verdict__when" data-testid="status-probing"><span className="analytics-route-fallback__spinner" aria-hidden="true" /><span>Probing StreamPulse services…</span></p>
          : checkedAt ? <p className="status-verdict__when" data-testid="status-checked">Checked {checkedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p> : null}
        {/* One button for the whole visit, so keyboard focus stays on it while a check runs; aria-disabled, not
            disabled, because a disabled button drops focus. It ignores presses until the check answers. */}
        <button type="button" className="btn btn-secondary status-verdict__again" aria-disabled={loading || undefined}
          onClick={() => { if (loading) return; setLoading(true); setAttempt(value => value + 1) }}>{loading ? 'Checking…' : 'Check again'}</button>
      </div>
    </header>
    {problem ? <div className="alert alert-error status-page__alert" role="alert">{problem}</div> : null}
    {typeof statusProbe.data?.incident === 'string' && statusProbe.data.incident ? <div className="alert alert-warning status-page__alert"><span><strong>Active incident:</strong> {statusProbe.data.incident}</span></div> : null}
    <div className="status-rows">
      {row('Website', websiteState)}
      {row('Live chat tracking', chatTrackingState)}
      {row('Twitch panel data', panelState)}
    </div>
    <section className="status-details" aria-label="Details" data-testid="status-details">
      <dl>
        <div><dt>Data as of</dt><dd>{safeDataTime(statusProbe.data?.updatedAt)}</dd></div>
        <div><dt>API</dt><dd>{`${backendSourceHost(backendUrl)} · ${version}`}</dd></div>
        {(!import.meta.env.SSR || PORTAL_VERSION_DISPLAY !== 'dev') && <div><dt>Website build</dt><dd>{PORTAL_VERSION_DISPLAY}</dd></div>}
        <div><dt>Checked at</dt><dd>{checkedAt ? checkedAt.toLocaleString() : 'Not checked yet'}</dd></div>
      </dl>
      {backendSource !== 'hosted' ? <p className="status-details__note">Local or custom API — status reflects that backend, not necessarily production.</p> : null}
    </section>
    <p className="status-page__foot">Only broken for you? Try <Link to="/help#fix">Help → Fix problems</Link>. For coverage of a channel, open the <Link to="/analytics">Hub</Link>.</p>
    <p className="status-page__fine">Public status does not expose fleet counts or packet loss</p>
  </section></PublicLayout>
}
