/**
 * The measured pages scripts/data-pages.mjs prepares: an emote, the emote ranking, usual stream times and the
 * busiest chats. Every number and sentence comes from the page's own totals, so the served HTML is the whole page.
 * The dates sit right under the title and sentences stay in the past tense: a served page can outlive its numbers.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { dataPageListed } from '../../lib/dataPageLinks'
import { clockWords, onDaysWords, onUsualExpiry, usualFreshUntil, usualIsFresh, usualStartIn, viewerTimeZone, zonePlace } from '../../lib/usualLocalTime'
import { PublicLayout } from '../../ui/components/PublicLayout'
import { count, day, dayText, fullDay, Measure, minuteAt, Name, NoPageYet, shortDays, type DataPagePayload, type Minute, type ReportPayload, type TimesPayload } from './dataPageParts'
import { EmotePage, EmotesPage } from './EmotePages'
import './data-page.css'

export type { DataPagePayload } from './dataPageParts'

// The prerender has no reader, so it keeps the reference clock, and a layout effect there would only warn.
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

function Times({ page }: { page: TimesPayload }) {
  const [reader, setReader] = useState<{ now: number; zone: string | null } | null>(null)
  const freshUntil = page.rows.filter((row) => row.fresh).map((row) => usualFreshUntil(row.lastEnd)).sort((a, b) => a - b)
  const expiries = useRef(freshUntil)
  useClientLayoutEffect(() => {
    const check = () => setReader({ now: Date.now(), zone: viewerTimeZone() })
    check()
    return onUsualExpiry(() => expiries.current.find((at) => at >= Date.now()) ?? null, check)
  }, [])
  // The build decided which rows are current; the reader's clock can only take more of them away.
  const current = page.rows.filter((row) => row.fresh && (!reader || usualIsFresh(row.lastEnd, reader.now)))
  const old = page.rows.filter((row) => !current.includes(row))
  const steady = current.filter((row) => row.steady)
  const kept = page.rows.filter((row) => row.steady).length
  const lastDay = steady.length > 0 ? new Date(Math.max(...steady.map((row) => usualFreshUntil(row.lastEnd)))).toISOString() : ''
  const samples = [Math.min(...page.hourSamples), Math.max(...page.hourSamples)]
  const loose = current.filter((row) => !row.steady)
  const zone = reader?.zone ?? null
  const there = (row: TimesPayload['rows'][number]) => zone ? usualStartIn({ minute: row.usualMinute, days: row.usualDays, timeZone: page.timeZone }, zone, Date.parse(row.lastStart)) : null
  const highest = Math.max(...page.hours)
  const busiest = page.hours.indexOf(highest)
  const quiet = page.hours.indexOf(Math.min(...page.hours))
  const hour = (value: number) => `${value % 12 || 12} ${value < 12 ? 'AM' : 'PM'}`
  const [home, ...away] = page.places
  // The served page keeps its table for good, so its words describe the dates measured and never promise to change.
  const [start, days] = zone ? ['Your time', 'Days, your time'] : [home, `Days in ${home}`]
  return <>
    <p className="data-answer"><strong>{kept} of these {page.rows.length} streamers usually went live within an hour of the same time.</strong>{kept < page.rows.length && ` The other ${page.rows.length - kept} moved around.`}{current.length === 0 && ' All of these patterns are now over 14 days old, so we don’t give a time for any of them.'}</p>
    {steady.length > 0 && <section aria-labelledby="steady-start-times"><h2 id="steady-start-times">Consistent start times</h2>
      <p>These are times from {page.period}, not a schedule. {zone ? `The first time is on your clock (${zonePlace(zone)}).` : `The first time is on the clock in ${home} (Eastern Time).`} If a streamer posts a schedule, trust that over this.</p>
      <div className="recap-table-wrap"><table className="recap-table data-table"><caption className="usual-sr">Typical start times, {page.period}</caption><thead><tr><th scope="col">Streamer</th><th scope="col">{start}</th>{away.map((place) => <th key={place} scope="col">{place}</th>)}<th scope="col">{days}</th><th scope="col">Streams that fit</th></tr></thead>
        <tbody>{steady.map((row) => { const local = there(row); return <tr key={row.login}><th scope="row" data-label="Streamer"><Name chat={row} /></th>
          <td data-label={start} data-unit={zone ? 'your time' : `in ${home}`} className="is-nowrap is-main">{local ? clockWords(local.minute) : row.clocks[0]}</td>
          {row.clocks.slice(1).map((clock, index) => <td key={away[index]} data-label={away[index]} className="is-nowrap">{clock}</td>)}
          <td data-label={days}>{local ? sentence(shortDays(onDaysWords(local.days).replace(/^mostly /, ''))) : dayText(row.days)}</td><td data-label="Streams that fit" className="is-nowrap">{row.within} of {row.total}</td></tr> })}</tbody></table></div>
      <p className="recap-section-note">Times are converted on the date of each streamer’s last measured stream. In another city, a late start can fall on the next day. We only treat a time as current for 14 days after that stream. For the last one here, that ends on <time dateTime={lastDay}>{fullDay(lastDay)}</time>.</p>
    </section>}
    <section aria-labelledby="busiest-hours"><h2 id="busiest-hours">Busiest hours of the day</h2>
      <p>The busiest hour was {hour(busiest)} in New York, when {highest.toFixed(1)} of the {page.tracked} streamers were live on average. The quietest was {hour(quiet)}, with {page.hours[quiet].toFixed(1)}. We looked once an hour, at half past, on {samples[0] === samples[1] ? samples[0] : `${samples[0]} to ${samples[1]}`} days.</p>
      <figure className="data-days"><figcaption>Streamers live at once, by hour in New York</figcaption>
        <div className="data-days__plot data-days__plot--hours" aria-hidden="true">{page.hours.map((value, index) => <span key={index} className={index === busiest ? 'is-top' : undefined} style={{ height: `${Math.max(2, value / highest * 100).toFixed(1)}%` }} />)}</div>
        <div className="data-days__axis data-days__axis--hours" aria-hidden="true">{[0, 6, 12, 18].map((value) => <span key={value}>{hour(value)}</span>)}</div>
      </figure>
    </section>
    {loose.length > 0 && <section aria-labelledby="no-steady-start"><h2 id="no-steady-start">No consistent start time</h2>
      <p>Their streams moved around too much to give one.</p>
      <div className="recap-table-wrap"><table className="recap-table data-table"><thead><tr><th scope="col">Streamer</th><th scope="col">Usual days in {home}</th><th scope="col">Usual length</th><th scope="col">Closest pattern</th></tr></thead>
        <tbody>{loose.map((row) => <tr key={row.login}><th scope="row" data-label="Streamer"><Name chat={row} /></th><td data-label="Usual days">{dayText(row.days)}</td><td data-label="Usual length" className="is-nowrap">{row.length}</td><td data-label="Closest pattern" className="is-main">{row.within} of {row.total} within an hour</td></tr>)}</tbody></table></div>
    </section>}
    {old.length > 0 && <section aria-labelledby="not-current"><h2 id="not-current">Not measured lately</h2>
      <p>Their last measured stream ended over 14 days ago, so we don’t give a time.</p>
      <div className="recap-table-wrap"><table className="recap-table data-table"><thead><tr><th scope="col">Streamer</th><th scope="col">Last measured stream ended</th></tr></thead>
        <tbody>{old.map((row) => <tr key={row.login}><th scope="row" data-label="Streamer"><Name chat={row} /></th><td data-label="Last measured stream ended" className="is-nowrap is-main"><time dateTime={row.lastEnd}>{day(row.lastEnd)}</time></td></tr>)}</tbody></table></div>
    </section>}
  </>
}

/** The busiest minutes open with this many; the rest sit behind one control. */
const MINUTES_SHOWN = 10
function Report({ page }: { page: ReportPayload }) {
  const [first, second] = page.rows
  const keen = [...page.rows].filter((row) => row.perThousandViewers != null).sort((a, b) => b.perThousandViewers! - a.perThousandViewers!)[0]
  const outliers = page.excluded.filter((item) => item.from === 'minutes')
  const viewers = page.excluded.filter((item) => item.from === 'viewers')
  const row = (item: Minute, ranked = true) => <tr key={item.login} className={ranked ? undefined : 'is-outlier'}><th scope="row" data-label="Streamer"><Name chat={item} />{!ranked && <span className="data-table__rate"> not ranked</span>}</th>
    <td data-label="Messages in the minute" data-unit="messages" className="is-number is-main">{count(item.messages)}</td><td data-label="When" className="is-nowrap"><time dateTime={item.at}>{minuteAt(item.at)}</time></td>
    <td data-label="Emotes">{item.emotes == null ? 'Not counted' : `${count(item.emotes)}${item.emote ? `, most often “${item.emote.code}”` : ''}`}</td></tr>
  const minutes = (rows: Minute[], caption: string, apart: Minute[] = []) => <div className="recap-table-wrap"><table className="recap-table data-table"><caption className="usual-sr">{caption}</caption><thead><tr><th scope="col">Streamer</th><th scope="col" className="is-number">Messages in the minute</th><th scope="col">When</th><th scope="col">Emotes counted in it</th></tr></thead>
    <tbody>{rows.map((item) => row(item))}</tbody>{apart.length > 0 && <tbody>{apart.map((item) => row(item, false))}</tbody>}</table></div>
  const rest = page.minutes.slice(MINUTES_SHOWN)
  return <>
    <p className="data-answer"><strong>{first.name} had the fastest chat</strong>, at about {count(first.rate)} messages a minute. {second.name} was next at {count(second.rate)}.</p>
    <nav className="public-toc" aria-label="On this page"><a href="#fastest-chats">Chat speed</a><a href="#busiest-minutes">Busiest minutes</a>{viewers.length > 0 && <a href="#viewer-peaks">Viewer peaks</a>}<a href="#method">How we counted</a></nav>
    <section aria-labelledby="fastest-chats"><h2 id="fastest-chats">Chat speed</h2>
      <p>Bigger audiences usually send more messages, but not always. For every 1,000 viewers, {keen.name}’s chat sent the most: {keen.perThousandViewers!.toFixed(1)} a minute.</p>
      <div className="recap-table-wrap"><table className="recap-table data-table"><caption className="usual-sr">Chat speed by streamer, {page.period}</caption><thead><tr><th scope="col">Streamer</th><th scope="col">Messages a minute</th><th scope="col" className="is-number">Per 1,000 viewers</th><th scope="col" className="is-number">Viewers</th><th scope="col" className="is-number">Stream hours</th><th scope="col" className="is-number">Messages</th></tr></thead>
        <tbody>{page.rows.map((row, index) => <tr key={row.login}><th scope="row" data-label="Streamer"><span className="data-table__place">{index + 1}</span> <Name chat={row} /></th>
          <td data-label="Messages a minute" data-unit="a minute" className="is-main is-measure"><Measure share={row.rate / first.rate}>{count(row.rate)}</Measure></td><td data-label="Per 1,000 viewers" className="is-number">{row.perThousandViewers == null ? '—' : row.perThousandViewers.toFixed(1)}</td>
          <td data-label="Viewers" className="is-number">{row.viewers == null ? '—' : count(row.viewers)}</td><td data-label="Stream hours" className="is-number">{count(row.hours)}</td><td data-label="Messages" className="is-number">{count(row.messages)}</td></tr>)}</tbody></table></div>
      <p className="recap-section-note">Speed and viewers are the middle value across that streamer’s broadcasts. A streamer’s own page covers only their last four weeks, so its numbers can differ.</p>
    </section>
    <section aria-labelledby="busiest-minutes"><h2 id="busiest-minutes">Busiest minutes</h2>
      <p>The most messages each chat sent in one minute. The count alone can’t say why a minute was busy.</p>
      {minutes(page.minutes.slice(0, MINUTES_SHOWN), `Each chat’s busiest minute, ${page.period}`, outliers)}
      {outliers.map((item) => <p key={item.login} className="recap-section-note">We don’t rank {item.name}’s minute because it is far above every other and we don’t know the cause. Ranked, it would come first. Without it, {page.minutes[0].name}’s {count(page.minutes[0].messages)} leads. Its messages still count in every total.</p>)}
      {page.minutes.filter((item) => viewers.some((bad) => bad.login === item.login && bad.at.slice(0, 10) === item.at.slice(0, 10))).map((item) => <p key={item.login} className="recap-section-note">{item.name}’s minute is from {day(item.at)}, the same day as the viewer readings we don’t trust. <a href="#viewer-peaks">See viewer peaks</a>.</p>)}
      {rest.length > 0 && <details className="data-more"><summary>Show the other {rest.length} chats</summary>{minutes(rest, 'Each chat’s busiest minute, continued')}</details>}
    </section>
    {viewers.length > 0 && <section aria-labelledby="viewer-peaks"><h2 id="viewer-peaks">Why we don’t rank viewer peaks</h2>
      {viewers.map((item) => <p key={item.login}>In {item.name}’s {day(item.at)} broadcast, the viewer readings climbed to {count(item.viewers)}. The highest in any of their other streams was {count(item.nextHighest)}. We don’t know the cause. With that whole broadcast left out, {item.name}’s middle value is {count(item.medianWithout)} viewers{(() => { const shown = page.rows.find((other) => other.login === item.login)?.viewers; return shown == null ? '' : ` instead of the ${count(shown)} shown above` })()}.</p>)}
    </section>}
  </>
}

const sentence = (words: string) => words ? words[0].toUpperCase() + words.slice(1) : 'No fixed days'
const RELATED: [string, string][] = [['/emotes', 'Most used shared emotes'], ['/stream-times', 'When streamers go live'], ['/chat-report', 'The busiest of 25 big Twitch chats']]

/** The line to quote, ready to copy. Without a clipboard the line is selected instead, so the usual shortcut copies it. */
function SourceLine({ text }: { text: string }) {
  const line = useRef<HTMLElement>(null)
  const [note, setNote] = useState('')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setNote('Copied.')
    } catch {
      const range = document.createRange()
      range.selectNodeContents(line.current!)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      setNote('Selected. Copy it with your keyboard or menu.')
    }
  }
  return <div className="data-cite"><cite ref={line}>{text}</cite><button type="button" className="btn btn-secondary" onClick={() => void copy()}>Copy source line</button><span role="status">{note}</span></div>
}

/** How the numbers were counted, which chats they cover, how to quote them, and the other measured pages. */
function Method({ page }: { page: DataPagePayload }) {
  const { window: span } = page
  const emotes = page.kind === 'emote' || page.kind === 'emotes'
  const related = RELATED.filter(([path]) => path !== page.path && dataPageListed(path))
  return <>
    <h2 id="method">How we counted</h2>
    <p>We have {count(span.measuredMinutes)} of the {count(span.spanMinutes)} minutes between each stream’s start and its last saved minute, about {Math.floor(span.measuredMinutes / span.spanMinutes * 100)}%.{span.leftOutStreams > 0 && ` We left out ${count(span.leftOutStreams)} more streams by hand because we didn’t trust their saved times.`}{span.unusableStreams > 0 && ` Another ${count(span.unusableStreams)} had no usable minutes.`} {emotes
      && 'Each saved minute holds only its most used emotes, so uses outside them aren’t in these numbers. '}{(page.kind === 'emote' || page.kind === 'emotes') && page.counting.leftOut > 0 && `Of the ${count(page.counting.names)} emote counts in those minutes, we left out ${count(page.counting.leftOut)}, because the save held the same name twice with the same count. `}{page.kind === 'times' && page.tracked > page.rows.length && `${page.tracked - page.rows.length} of the ${page.tracked} channels had under 10 streams in four weeks, or too many missed minutes, so they aren’t listed. `}{page.kind === 'times' && 'A start counts as consistent when at least 80% of a streamer’s streams began within an hour of the same time, and the newer half still matched the older half. Each one comes from their last four measured weeks. It describes the sample and doesn’t predict the next stream. '}We keep totals and never publish chat messages.</p>
    {span.channels && page.kind !== 'emote' && <>
      <p>These are {span.chats} channels StreamPulse was already measuring, so the numbers describe them and not Twitch as a whole. No earlier month was counted the same way, so there is nothing to compare it with yet.</p>
      <h3 id="sample">The {span.chats} channels</h3>
      <ul className="data-sample">{span.channels.map((channel) => <li key={channel.login}><Name chat={channel} /></li>)}</ul>
      <NoPageYet rows={span.channels} />
      <h2 id="cite">Use these numbers</h2>
      <p>Keep the dates with any number you quote.</p>
      <SourceLine text={`StreamPulse, “${page.heading}”, ${page.period}, revision ${page.revision.number}, https://streampulse.stream${page.path}`} />
      <p>Revision {page.revision.number}, <time dateTime={page.revision.date}>{fullDay(page.revision.date)}</time>.{page.revision.note ? ` ${page.revision.note}` : ' No corrections so far.'} <a href="/help#contact">Report a mistake</a></p>
    </>}
    <nav className="data-related" aria-label="More Twitch chat numbers"><h2>More from Twitch chat</h2><ul>{related.map(([path, label]) => <li key={path}><a href={path}>{label}</a></li>)}<li><a href="/analytics">Live chat activity now</a></li></ul></nav>
  </>
}

export default function DataPage({ page }: { page: DataPagePayload }) {
  const draft = page.localOnly && <p className="alert alert-warning" data-local-candidate=""><span><strong>Local draft, not published.</strong> Measured numbers, waiting for a person to check them.</span></p>
  if (page.kind === 'emote') return <PublicLayout><EmotePage page={page} draft={draft} method={<Method page={page} />} /></PublicLayout>
  if (page.kind === 'emotes') return <PublicLayout><EmotesPage page={page} draft={draft} method={<Method page={page} />} /></PublicLayout>
  const { window: span } = page
  return <PublicLayout><article className="public-document panel data-page">
    <nav className="muted public-document__back recap-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span className="recap-breadcrumb__sep" aria-hidden="true">›</span><span aria-current="page">{page.heading}</span></nav>
    {draft}
    <header className="data-head"><h1>{page.heading}</h1></header>
    <p className="data-dateline">Measured {page.period}: {span.chats} big Twitch channels, {count(span.streams)} streams, {count(span.messages)} messages</p>
    {page.kind === 'times' ? <Times page={page} /> : <Report page={page} />}
    <Method page={page} />
  </article></PublicLayout>
}
