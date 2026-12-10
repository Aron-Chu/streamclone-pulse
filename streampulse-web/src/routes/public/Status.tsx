import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiClient, getBackendUrl } from '../../lib/apiClient'
import { resolveBackendSource } from '../../lib/backendSource'
import { portalReleaseShort } from '../../lib/portalRelease'
import { clock, dayWord, OVERALL_WORD, readStatusFeed, STATE_WORD, STATUS_POLL_MS, statusView, when, type DayBar, type StatusFeed } from '../../lib/statusFeed'
import { PublicLayout } from '../../ui/components/PublicLayout'
import './status.css'

/* /status (board status-page-20261207, ★1E, 8 Dec): a headline, one banner, the five parts, then a
   check log, 90 days and the incidents. Everything comes from the status probe's snapshot, which
   checks once a minute from outside our servers; this browser's own check of the API is one line. */

type BrowserCheck = 'checking' | 'ok' | 'errors' | 'unreachable'
const BROWSER_LINE: Record<BrowserCheck, string> = {
  checking: 'checking the API…',
  ok: 'the API answered just now.',
  errors: 'the API answered with an error.',
  unreachable: "the API can't be reached.",
}
const PORTAL_VERSION_DISPLAY = portalReleaseShort()
/** Times on the page move on while it stays open. */
const TICK_MS = 15_000
/** A tab that comes back reads again at once, unless it read moments ago. */
const RETURN_GAP_MS = 15_000

async function checkFromBrowser(backendUrl: string, signal: AbortSignal): Promise<BrowserCheck | null> {
  try {
    const { data } = await apiClient<{ ok?: boolean }>(`${backendUrl}/v1/extension/health`, { signal, timeoutMs: 8_000, maxResponseBytes: 64 * 1024 })
    return data?.ok === false ? 'errors' : 'ok'
  } catch (error) {
    if (signal.aborted) return null
    const kind = (error as { kind?: unknown } | null)?.kind
    return kind === 'timeout' || kind === 'unreachable' ? 'unreachable' : 'errors'
  }
}

const iso = (ms: number) => new Date(ms).toISOString()

function daysSummary(days: DayBar[]): string {
  const down = days.filter(day => day.down).length
  const unknown = days.filter(day => !day.down && day.unknown).length
  const counted = days.filter(day => !day.none).length
  if (!counted) return 'Last 90 days: no checks yet.'
  const parts = [down ? `${down} with Down time` : '', unknown ? `${unknown} with Unknown time` : ''].filter(Boolean)
  return `Last 90 days: ${counted} days checked${parts.length ? `, ${parts.join(', ')}` : ', no problems'}.`
}

export default function Status() {
  const backendUrl = getBackendUrl().replace(/\/+$/, '')
  const customApi = resolveBackendSource(backendUrl) !== 'hosted'
  const [feed, setFeed] = useState<StatusFeed | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [reading, setReading] = useState(true)
  const [pressed, setPressed] = useState(false)
  const [browser, setBrowser] = useState<BrowserCheck>('checking')
  const [now, setNow] = useState(() => Date.now())
  const [attempt, setAttempt] = useState(0)
  const lastRead = useRef(0)

  // One read: the latest snapshot, and this browser's own check of the API.
  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false
    lastRead.current = Date.now()
    void Promise.all([readStatusFeed(controller.signal), checkFromBrowser(backendUrl, controller.signal)]).then(([next, mine]) => {
      if (cancelled) return
      // A failed re-read keeps the last snapshot; once it is three minutes old every part reads Unknown.
      setFeed(previous => next ?? previous)
      if (mine) setBrowser(mine)
      setNow(Date.now()); setLoaded(true); setReading(false); setPressed(false)
    })
    return () => { cancelled = true; controller.abort() }
  }, [backendUrl, attempt])

  // Read again every minute while the page is in view, and at once when the tab comes back.
  useEffect(() => {
    const reread = () => { setReading(true); setAttempt(value => value + 1) }
    const visible = () => document.visibilityState === 'visible'
    const poll = window.setInterval(() => { if (visible()) reread() }, STATUS_POLL_MS)
    const tick = window.setInterval(() => { if (visible()) setNow(Date.now()) }, TICK_MS)
    const onVisible = () => {
      if (!visible()) return
      setNow(Date.now())
      if (Date.now() - lastRead.current >= RETURN_GAP_MS) reread()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => { window.clearInterval(poll); window.clearInterval(tick); document.removeEventListener('visibilitychange', onVisible) }
  }, [])

  const view = loaded ? statusView(feed, now) : null
  const rows = view?.parts ?? statusView(null, now).parts
  const tone = view?.banner.tone ?? 'unknown'
  const headline = view ? `${OVERALL_WORD[view.overall]}.` : 'Checking systems…'

  return <PublicLayout><section className="status-page" data-testid="status-page">
    <h1 className="status-head" data-testid="status-overall" data-overall={view?.overall ?? 'checking'}>
      <span className="sr-only">System Status: </span>{headline}{view?.sub ? <span className="status-head__sub">{view.sub}</span> : null}
    </h1>
    {/* Says the state out loud only when it changes, not on every minute's read. */}
    <p className="sr-only" aria-live="polite">{view ? `${headline} ${view.sub}` : ''}</p>

    <div className={`status-banner status-banner--${tone}`} data-testid="status-banner">
      <span className="status-banner__dot" aria-hidden="true"><i /></span>
      <div className="status-banner__text">
        {view ? <>
          <p><b>{view.banner.head}</b>{view.banner.duration}</p>
          {view.banner.data ? <p>{view.banner.data.label ? <span className="status-banner__key">{view.banner.data.label}</span> : null}{view.banner.data.text}</p> : null}
        </> : <p className="status-banner__probing" data-testid="status-probing"><span className="analytics-route-fallback__spinner" aria-hidden="true" /><span>Reading our checks…</span></p>}
      </div>
      <div className="status-banner__check">
        {view ? <p data-testid="status-checked">{view.checked}</p> : null}
        {/* aria-disabled, not disabled, so keyboard focus stays on the button while a read runs. */}
        <button type="button" className="btn btn-secondary status-banner__again" aria-disabled={reading || undefined}
          onClick={() => { if (reading) return; setReading(true); setPressed(true); setAttempt(value => value + 1) }}>{pressed ? 'Checking…' : 'Check again'}</button>
      </div>
    </div>

    <div className="status-parts" data-testid="status-parts">
      {rows.map(row => <div className="status-row" key={row.id} data-part={row.id} data-state={view ? row.state : 'checking'}>
        <span className="status-row__label">{row.label}</span>
        {view ? <p className="status-row__meaning">{row.note}</p> : null}
        <span className={`status-row__state status-row__state--${view ? row.state : 'unknown'}`}><i aria-hidden="true" />{view ? STATE_WORD[row.state] : 'Checking…'}</span>
      </div>)}
    </div>

    {view && view.log.length ? <section className="status-log" aria-labelledby="status-log-h" data-testid="status-log">
      <div className="status-sec-h"><h2 id="status-log-h">Check log</h2><span>One check a minute, from outside our servers. Newest first.</span></div>
      <ol>{view.log.map((line, index) => <li key={`${line.at}-${index}`} className={line.fold ? 'status-log__fold' : undefined}>
        <time dateTime={iso(line.at)}>{clock(line.at)}{line.from != null ? <small>from {when(line.from, now)}</small>
          : dayWord(line.at, now) ? <small>{dayWord(line.at, now)}</small> : null}</time>
        <i className={`status-log__dot status-log__dot--${line.state}`} aria-hidden="true" />
        <span>{line.text}</span>
      </li>)}</ol>
    </section> : null}

    {view && view.days.length ? <section className="status-days" aria-labelledby="status-days-h" data-testid="status-days">
      <div className="status-sec-h"><h2 id="status-days-h">Last 90 days</h2></div>
      <div className="status-days__bars" role="img" aria-label={daysSummary(view.days)}>
        {view.days.map(day => <span key={day.day} title={day.label} className={day.none ? 'status-days__none' : undefined}>
          {day.down ? <b className="status-days__down" style={{ flexGrow: day.down }} /> : null}
          {day.unknown ? <b className="status-days__unknown" style={{ flexGrow: day.unknown }} /> : null}
          {day.up ? <b className="status-days__up" style={{ flexGrow: day.up }} /> : null}
        </span>)}
      </div>
      <p className="status-days__legend" aria-hidden="true">
        <span><i className="status-days__up" />Working</span><span><i className="status-days__down" />Down</span>
        <span><i className="status-days__unknown" />Unknown</span><span><i className="status-days__none" />No check</span>
        <span className="status-days__axis">90 days ago · today</span>
      </p>
    </section> : null}

    {view && feed ? <section className="status-incidents" aria-labelledby="status-incidents-h" data-testid="status-incidents">
      <div className="status-sec-h"><h2 id="status-incidents-h">Incidents</h2><span>Newest first · written by the check, not by hand</span></div>
      {view.incidents.length ? <div className="status-incidents__list">
        {view.incidents.map(card => <article key={card.id} className={`status-incident${card.ongoing ? ` status-incident--${card.tone}` : ''}`}>
          <header><h3>{card.title}</h3><span className={`status-incident__tag status-incident__tag--${card.tone}`}>{card.tag}</span><time>{card.date}</time></header>
          <ol>{card.events.map((event, index) => <li key={`${event.at}-${index}`} className={`status-incident__event status-incident__event--${event.tone}`}>
            <p><b>{event.label}</b><time dateTime={iso(event.at)}>{when(event.at, now)}</time></p><p>{event.text}</p>
          </li>)}</ol>
        </article>)}
      </div> : <p className="status-incidents__none">No incidents in this history.</p>}
    </section> : null}

    {view ? <p className="status-you" data-testid="status-browser"><i className={`status-you__dot status-you__dot--${browser}`} aria-hidden="true" />
      <span><b>From your browser:</b> {BROWSER_LINE[browser]}</span></p> : null}

    <section className="status-details" aria-label="Details" data-testid="status-details">
      <dl>
        <div><dt>How we check</dt><dd>Every minute, from outside our servers</dd></div>
        <div><dt>History</dt><dd>Check log · incidents · 90 days</dd></div>
        <div><dt>Website build</dt><dd>{PORTAL_VERSION_DISPLAY}</dd></div>
      </dl>
      {customApi ? <p className="status-details__note">Local or custom API — the line from your browser checks that backend, not necessarily production.</p> : null}
    </section>
    <p className="status-page__foot">Only broken for you? Try <Link to="/help#fix">Help → Fix problems</Link>. For coverage of a channel, open the <Link to="/analytics">Hub</Link>.</p>
  </section></PublicLayout>
}
