import { Link } from 'react-router-dom'
import list from '../../generated/recap-page-list.json'
import { DATA_PAGE_LINKS as across } from '../../lib/dataPageLinks'
import { PublicLayout } from '../../ui/components/PublicLayout'
import { InstallCta } from '../../ui/components/InstallCta'
import { formatStreamOffset as clock } from '../../lib/formatStreamOffset'
import { formatHubInt as count } from '../../lib/hubBusiest'
import './growth-guides.css'

/** One reviewed page, as scripts/recap-pilot.mjs recapIndex writes it at build time. */
type RecapMoment = { offsetSeconds: number; score: number; chatCount?: number; emoteCount?: number }
type RecapReplay = { url: string; vodSeconds: number; checkedAt: string; shiftSeconds: number; topEmotes: { code: string; count: number }[] }
type RecapEntry = {
  path: string; heading: string; description: string
  kind: 'channel' | 'stream'; login: string; name: string
  startedAt: string; reviewedAt: string; archived: boolean; game?: string; usual?: boolean
  coverage: 'complete' | 'partial'; measuredMinutes: number; messages: number; peakPerMinute: number
  strip: { lengthSeconds: number; recordedSeconds: number | null; measuredFromSeconds: number; measuredToSeconds: number; gapsKept: boolean; bins?: number[] }
  moments: RecapMoment[]
  replay?: RecapReplay
  related: string | null
}
type WatchableRecap = RecapEntry & { replay: RecapReplay }
const recaps = list as RecapEntry[]

const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const DAY_IN_YEAR = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const day = (iso: string) => DAY.format(new Date(iso))
// Nearest minute, the convention the recap pages use (shortDuration in scripts/recap-pilot.mjs).
function span(seconds: number) {
  const total = Math.round(seconds / 60)
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`
}
/** Whose stream it was. A channel can be named unlike its streamer (zackrawrr is Asmongold), and a recap's heading has the name people know. */
const streamer = (recap: RecapEntry) => recap.kind === 'stream' ? recap.heading.match(/^(.+?)(?::| Twitch )/)?.[1] ?? recap.name : recap.name
function initials(name: string) {
  const capitals = name.replace(/[^A-Z]/g, '')
  return capitals.length >= 2 ? capitals.slice(0, 2) : name.slice(0, 2).toUpperCase()
}

/** One broadcast from start to end: the measured stretch (with its chat rate, where saved), the gaps and the top three. */
function Strip({ recap }: { recap: RecapEntry }) {
  const { lengthSeconds, recordedSeconds, measuredFromSeconds, measuredToSeconds, gapsKept, bins } = recap.strip
  // One end for the bar, the axis and the label: the recorded end where known. A last chat minute
  // that runs past it stops at the end.
  const end = recordedSeconds ?? lengthSeconds
  const measuredEnd = Math.min(measuredToSeconds, end)
  const at = (seconds: number) => Math.max(0, Math.min(100, (seconds / (end || 1)) * 100))
  const from = at(measuredFromSeconds)
  const to = at(measuredEnd)
  const binPeak = bins ? Math.max(...bins) || 1 : 1
  let lastTick = -100
  let lowered = false
  const ticks = recap.moments.map((moment, index) => ({ moment, rank: index + 1 }))
    .sort((a, b) => a.moment.offsetSeconds - b.moment.offsetSeconds)
    .map(({ moment, rank }) => {
      const left = at(moment.offsetSeconds)
      // Neighbouring labels closer than 9% take turns sitting lower, so they never overlap.
      lowered = left - lastTick < 9 && !lowered
      lastTick = left
      return <span key={moment.offsetSeconds} className={`recap-strip__tick${lowered ? ' recap-strip__tick--low' : ''}`} style={{ left: `${left}%` }}><b>{rank}</b></span>
    })
  // Without kept gap positions the track stays neutral: one solid stretch would claim continuous coverage.
  const note = gapsKept ? null : `${count(recap.measuredMinutes)} of ${count(Math.ceil(end / 60))} minutes measured.`
  const range = gapsKept ? `Measured ${clock(measuredFromSeconds)} to ${clock(measuredEnd)} of ${clock(end)}.` : `Broadcast length ${clock(end)}.`
  const label = `${range} ${note ? note + ' ' : ''}Top reactions: ${recap.moments.map((moment, index) => `#${index + 1} at ${clock(moment.offsetSeconds)}`).join(', ')}.`
  return <div className="recap-strip">
    <div className="recap-strip__track" role="img" aria-label={label}>
      {gapsKept && from > 0 && <span className="recap-strip__gap" style={{ left: 0, width: `${from}%` }} />}
      {gapsKept && <span className={`recap-strip__measured${bins ? ' recap-strip__measured--bins' : ''}`} style={{ left: `${from}%`, width: `${to - from}%` }}>
        {bins?.map((bin, index) => <i key={index} style={{ height: `${Math.max(6, Math.round((bin / binPeak) * 100))}%` }} />)}
      </span>}
      {gapsKept && measuredEnd < end && <span className="recap-strip__gap" style={{ left: `${to}%`, width: `${100 - to}%` }} />}
      {ticks}
    </div>
    <div className="recap-strip__axis" aria-hidden="true"><span>0:00:00</span><span>{clock(end)}</span></div>
    {note && <p className="recap-strip__note" aria-hidden="true">{note}</p>}
  </div>
}

function Who({ recap, sub }: { recap: RecapEntry; sub: string }) {
  return <div className="recaps-who">
    <span className="recaps-avatar" aria-hidden="true">{initials(streamer(recap))}</span>
    {/* A plain anchor, a full page load: the reviewed summary ships only in the recap's own document. */}
    <div><a className="recaps-who__name" href={recap.path}>{recap.kind === 'stream' ? recap.heading : recap.name}</a><span className="recaps-who__sub">{sub}</span></div>
  </div>
}

function Row({ recap }: { recap: RecapEntry }) {
  const top = recap.moments[0]
  const related = recap.related ? recaps.find(other => other.path === recap.related) : undefined
  const recorded = recap.strip.recordedSeconds
  return <li className="recaps-row">
    <Who recap={recap} sub={`twitch.tv/${recap.login}`} />
    <div className="recaps-row__when">
      <span className="recaps-row__date"><time dateTime={recap.startedAt}>{day(recap.startedAt)}</time></span>
      <span>{recorded !== null ? `${span(recorded)} broadcast · ` : ''}{count(recap.measuredMinutes)} min measured</span>
      {recap.game && <span className="recaps-row__game" title={recap.game}>{recap.game}</span>}
    </div>
    <div className="recaps-row__strip">
      <Strip recap={recap} />
    </div>
    <div className="recaps-row__chat">
      <span><b>{count(recap.messages)}</b> messages</span>
      <span>busiest minute <b>{count(recap.peakPerMinute)}</b></span>
      {top && <span className="recaps-muted">#1 reaction {clock(top.offsetSeconds)}{top.chatCount !== undefined ? `: ${count(top.chatCount)} msgs` : ''}{top.emoteCount !== undefined ? `, ${count(top.emoteCount)} emotes` : ''}</span>}
    </div>
    <div className="recaps-row__state">
      {recap.archived && <span className="recaps-chip recaps-chip--archived">Archived · Reviewed {day(recap.reviewedAt)}</span>}
      {recap.replay
        ? <span className="recaps-chip recaps-chip--replay">Replay checked {day(recap.replay.checkedAt)}</span>
        : <span className="recaps-chip">No replay link</span>}
      {!recap.archived && <span className="recaps-chip recaps-chip--quiet">Reviewed {day(recap.reviewedAt)}</span>}
    </div>
    {related && <p className="recaps-row__link">
      {related.kind === 'channel'
        ? <>Streamer profile: <a href={related.path}>{related.name}, {day(related.startedAt)} broadcast</a></>
        : <>{Date.parse(related.startedAt) < Date.parse(recap.startedAt) ? 'Earlier' : 'Later'} reviewed broadcast: <a href={related.path}>{day(related.startedAt)}</a>{related.archived ? ' (archived recap)' : ''}</>}
    </p>}
  </li>
}

function WatchCard({ recap }: { recap: WatchableRecap }) {
  const top = recap.moments[0]
  const shift = recap.replay.shiftSeconds
  return <li className="recaps-watch__item">
    <Who recap={recap} sub={`Broadcast ${day(recap.startedAt)}`} />
    <p className="recaps-watch__time"><span className="recaps-watch__label">Stream time</span><span>{clock(top.offsetSeconds)}</span></p>
    {top.chatCount !== undefined && <p className="recaps-watch__stats">{count(top.chatCount)} messages{top.emoteCount !== undefined ? ` · ${count(top.emoteCount)} emote uses` : ''} in that minute</p>}
    <a className="btn btn-primary recaps-watch__go" href={recap.replay.url} rel="noopener noreferrer">Watch {clock(recap.replay.vodSeconds)} on Twitch</a>
    {recap.replay.topEmotes.length > 0 && <p className="recaps-watch__small">Led by {recap.replay.topEmotes.map((emote, index) => <span key={emote.code}>{index ? ', ' : ''}<code>{emote.code}</code> {count(emote.count)}</span>)}</p>}
    <p className="recaps-watch__small">Ranked #1 of this broadcast’s reactions</p>
    <p className="recaps-watch__small">Replay checked {day(recap.replay.checkedAt)}{shift ? ` · time shifted ${shift > 0 ? '+' : '−'}${Math.abs(shift)}\u00a0s to match the VOD` : ''}</p>
  </li>
}

/** Every reviewed page in content/recap-pilot.json: streamer profiles apart from single-broadcast recaps (S3, 12-19). */
export default function Recaps() {
  const profiles = recaps.filter(recap => recap.kind === 'channel')
  const broadcasts = recaps.filter(recap => recap.kind === 'stream')
  const fourWeeks = profiles.some(recap => recap.usual)
  const allArchived = broadcasts.length > 0 && broadcasts.every(recap => recap.archived)
  const watch = recaps.filter((recap): recap is WatchableRecap => Boolean(recap.replay))
    .sort((a, b) => (b.moments[0]?.chatCount ?? 0) - (a.moments[0]?.chatCount ?? 0))
  const months = new Map<string, RecapEntry[]>()
  for (const recap of broadcasts) {
    const month = MONTH.format(new Date(recap.startedAt))
    months.set(month, [...(months.get(month) ?? []), recap])
  }
  const busiest = [...recaps].sort((a, b) => b.peakPerMinute - a.peakPerMinute)
  const topPeak = busiest[0]?.peakPerMinute || 1
  const starts = recaps.map(recap => recap.startedAt).sort()
  // Said once above the rows, not under every flat bar.
  const flatNote = (items: typeof recaps) => items.some(recap => !recap.strip.bins) ? ' A flat bar means we kept the top reactions but not the chat rate.' : ''
  const legend = profiles.find(recap => recap.strip.bins) ?? recaps[0]
  return <PublicLayout><article className="panel public-document growth-guide recaps-page">
    <h1>Twitch chat recaps</h1>
    <p className="recaps-lede">See when chat peaked in {recaps.length === 1 ? 'one broadcast' : `${recaps.length} broadcasts`}{watch.length > 0 ? ', and watch the reactions whose replay was still up when we checked' : ''}.</p>
    {recaps.length === 0 ? <p>No reviewed recaps yet.</p> : <>
      <ul className="recaps-facts">
        <li><b>{recaps.length}</b> reviewed {recaps.length === 1 ? 'page' : 'pages'}</li>
        {profiles.length > 0 && <li><a href="#recaps-profiles"><b>{profiles.length}</b> streamer {profiles.length === 1 ? 'profile' : 'profiles'}</a></li>}
        {broadcasts.length > 0 && <li><a href="#recaps-broadcasts"><b>{broadcasts.length}</b> {allArchived ? 'archived ' : ''}broadcast {broadcasts.length === 1 ? 'recap' : 'recaps'}</a></li>}
        <li>Broadcasts {starts[0].slice(0, 4) === starts[starts.length - 1].slice(0, 4) ? DAY_IN_YEAR.format(new Date(starts[0])) : day(starts[0])} to {day(starts[starts.length - 1])}</li>
      </ul>

      {watch.length > 0 && <section className="recaps-block" aria-labelledby="recaps-watch">
        <div className="recaps-block__head"><h2 id="recaps-watch">Reactions you can still watch</h2>
          <p>Twitch can remove or restrict a replay after we check it.</p></div>
        <ol className="recaps-watch">{watch.map(recap => <WatchCard key={recap.path} recap={recap} />)}</ol>
      </section>}

      {across.length > 0 && <section className="recaps-block" aria-labelledby="recaps-across">
        <div className="recaps-block__head"><h2 id="recaps-across">Across 25 big chats</h2>
          <p>Counted over a month of streams, not one broadcast.</p></div>
        <ul className="recaps-across">{across.map(page => <li key={page.path}><a href={page.path}>{page.heading}</a><span>{page.description}</span></li>)}</ul>
      </section>}

      {profiles.length > 0 && <section className="recaps-block" aria-labelledby="recaps-profiles">
        <div className="recaps-block__head"><h2 id="recaps-profiles">Streamer profiles</h2>
          <p>{fourWeeks ? 'Most profiles cover the last four weeks. The row shows the newest broadcast.' : 'Each profile summarizes one reviewed broadcast, named in its row.'} Reactions are ranked by a score that compares a minute with the rest of its own broadcast, so the top one isn’t always the busiest minute.{flatNote(profiles)}</p></div>
        {/* The strip key sits where the strips start, closed until asked for (Aron, 12-19). */}
          <details className="recaps-legend">
            <summary>How to read a strip</summary>
            <p className="recaps-legend__example">{legend.name}, <time dateTime={legend.startedAt}>{day(legend.startedAt)}</time></p>
            <Strip recap={legend} />
            <ul className="recaps-legend__keys">
              <li><span className="recaps-key recaps-key--bins" />Chat rate per slice, scaled to that broadcast’s own busiest minute</li>
              <li><span className="recaps-key recaps-key--flat" />Measured, but we didn’t keep the chat rate</li>
              <li><span className="recaps-key recaps-key--gap" />Not measured</li>
              <li><span className="recaps-key recaps-key--tick" />Top three reactions, ranked within that broadcast</li>
            </ul>
          </details>
        <ol className="recaps-rows">{profiles.map(recap => <Row key={recap.path} recap={recap} />)}</ol>
      </section>}

      {broadcasts.length > 0 && <section className="recaps-block" aria-labelledby="recaps-broadcasts">
        <div className="recaps-block__head"><h2 id="recaps-broadcasts">{allArchived ? 'Archived broadcast recaps' : 'Broadcast recaps'}</h2>
          <p>{allArchived
            ? 'Single broadcasts kept after their review window ended. The measured summary stays; live timelines and replay links are removed.'
            : 'Single reviewed broadcasts. Once its review window ends, a recap stays as a dated archive without live timelines or replay links.'}{flatNote(broadcasts)}</p></div>
        <ol className="recaps-months">{[...months].map(([month, items]) => <li key={month} className="recaps-month">
          <h3>{month}</h3>
          <ol className="recaps-rows">{items.map(recap => <Row key={recap.path} recap={recap} />)}</ol>
        </li>)}</ol>
      </section>}

      <section className="recaps-block" aria-labelledby="recaps-busiest">
        <div className="recaps-block__head"><h2 id="recaps-busiest">Busiest measured minute in each reviewed broadcast</h2>
          <p>Chat messages in the single busiest measured minute. Bigger audiences usually send more messages, and a partial window (dimmer bar) can miss a busier minute, so this compares chat volume, not how good a broadcast was.</p></div>
        <ol className="recaps-bars">{busiest.map(recap => <li key={recap.path}>
          <span className="recaps-bars__label">{streamer(recap)} <span className="recaps-muted">· {day(recap.startedAt)} · {recap.kind === 'channel' ? 'profile' : recap.archived ? 'archived recap' : 'recap'}</span></span>
          <span className="recaps-bars__track" aria-hidden="true"><span className={`recaps-bars__fill${recap.coverage === 'partial' ? ' recaps-bars__fill--partial' : ''}`} style={{ width: `${(recap.peakPerMinute / topPeak) * 100}%` }} /></span>
          <span className="recaps-bars__value">{count(recap.peakPerMinute)}<span className="sr-only"> messages{recap.coverage === 'partial' ? ', partial window' : ''}</span></span>
        </li>)}</ol>
      </section>

      <section className="recaps-block" aria-labelledby="recaps-method">
        <h2 id="recaps-method">How recaps are made</h2>
        <ul className="recaps-method">
          <li>{fourWeeks ? 'A streamer profile can cover several broadcasts from the last four weeks. A broadcast recap covers one.' : 'Each page covers one broadcast.'} We count messages without quoting chat. Before publishing, each broadcast’s duration, measured minutes, message and emote totals and top three reactions were checked against StreamPulse’s minute measurements.</li>
          <li>Replay links appear only after the Twitch VOD, its length and its time offset were checked. They reflect our last check. We remove expired checks at the next site update. Twitch may restrict a video sooner.</li>
          <li>Minutes without measurements are left out, not counted as quiet.</li>
          <li>StreamPulse publishes a small reviewed set, not a page for every tracked channel.</li>
        </ul>
      </section>
    </>}
    <div className="public-document__actions"><InstallCta className="btn btn-primary" /><Link className="btn btn-secondary" to="/analytics">Browse the Hub</Link></div>
    <nav className="growth-guide__related" aria-label="Related guides"><Link to="/guides/find-twitch-moments">Find and bookmark tracked moments</Link><Link to="/guides/twitch-vod-timestamps">Why a VOD or timestamp may be unavailable</Link><Link to="/help">Get help with StreamPulse</Link></nav>
  </article></PublicLayout>
}
