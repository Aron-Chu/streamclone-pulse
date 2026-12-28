/**
 * The measured pages scripts/data-pages.mjs prepares: an emote, the emote ranking, usual stream times and the
 * busiest chats. Every number and sentence comes from the page's own totals, so the served HTML is the whole page.
 * The dates sit right under the title and sentences stay in the past tense: a served page can outlive its numbers.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { dataPageListed } from '../../lib/dataPageLinks'
import { emoteSrcSet, emoteUrlForScale } from '../../lib/emoteAssetUrl'
import { EMOTES_PATH, emotesPageEnabled } from '../../lib/emotesPageFlag'
import { hashTargetId } from '../../lib/routeScroll'
import { clockWords, onDaysWords, onUsualExpiry, usualFreshUntil, usualIsFresh, usualStartIn, viewerTimeZone, zonePlace } from '../../lib/usualLocalTime'
import { PublicLayout } from '../../ui/components/PublicLayout'
import './data-page.css'

type Chat = { login: string; name: string; path?: string }
type Window = { from: string; to: string; streams: number; chats: number; messages: number; measuredMinutes: number; spanMinutes: number; leftOutStreams: number; unusableStreams: number; channels?: Chat[] }
type Base = { path: string; heading: string; period: string; window: Window; reviewedAt: string; revision: { number: number; date: string; note?: string }; localOnly?: boolean }
/** Of the names in the saved minutes, how many we left out because the save held the same count twice. */
type Counting = { names: number; leftOut: number }
type Use = Chat & { uses: number; perThousand: number }
type Peak = Chat & { at: string; offsetSeconds: number; uses: number; messages: number }
type EmotePayload = Base & {
  kind: 'emote'; code: string; meaning?: { text: string; sourceUrl: string }; uses: number | null; chats: number; allChats: number; pace: number
  /** Without a total no service has one either. */
  services: { provider: string; uses?: number; imageUrl: string }[]
  rows: Use[]
  /** Uses each day, or null without a total. */
  days: number[] | null
  /** The chats whose saved counts for this code can't be trusted: there is no total while one is here. */
  unsettled?: Chat[]
  counting: Counting
  peak: Peak
  with: { code: string; path?: string; share: number; imageUrl?: string }[]
}
type EmoteRow = {
  code: string; path?: string; provider: string; providers: string[]; imageUrl: string; uses: number; chats: number; allChats: number
  /** The chat with the highest rate, and the one with the most uses: often two different chats. */
  top: Use; topCount: Use
  detail?: { slug: string; pace: number; rows: Use[]; peak: Peak; with: { code: string; share: number }[] }
}
type LeftOut = { code: string; path?: string; chats: Chat[] }
type EmotesPayload = Base & { kind: 'emotes'; rows: EmoteRow[]; leftOut: LeftOut[]; counting: Counting }
type TimesPayload = Base & {
  kind: 'times'; hours: number[]; hourSamples: number[]; tracked: number; timeZone: string
  rows: (Chat & { steady: boolean; fresh: boolean; lastStart: string; lastEnd: string; within: number; total: number; days: string | null; usualDays: number[]; usualMinute: number; length: string; clocks: string[] })[]
  places: string[]
}
type Minute = Chat & { at: string; messages: number; emotes: number | null; emote?: { code: string; uses: number } }
type ReportPayload = Base & {
  kind: 'report'
  rows: (Chat & { rate: number; messages: number; viewers: number | null; perThousandViewers: number | null; hours: number })[]
  minutes: Minute[]
  excluded: ((Minute & { from: 'minutes' }) | (Chat & { from: 'viewers'; at: string; viewers: number; nextHighest: number; medianWithout: number }))[]
}
export type DataPagePayload = EmotePayload | EmotesPayload | TimesPayload | ReportPayload

const SERVICE: Record<string, string> = { twitch: 'Twitch', seventv: '7TV', ffz: 'FrankerFaceZ', bttv: 'BetterTTV' }
const count = (value: number) => value.toLocaleString('en-US')
const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const day = (iso: string) => DAY.format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso))
const fullDay = (iso: string) => `${day(iso)}, ${iso.slice(0, 4)}`
const minuteAt = (iso: string) => `${day(iso)}, ${iso.slice(11, 16)} UTC`
const perK = (value: number) => value < 0.1 ? 'under 0.1' : value.toFixed(1)
/** A code's rate in one chat, in words. */
const rateWords = (use: Use) => `${perK(use.perThousand)} in every 1,000 messages`
function paceWords(code: string, pace: number) {
  const change = Math.round((pace - 1) * 100)
  return Math.abs(change) < 5 ? `A typical minute with ${code} had about as many messages as that chat’s typical minute.`
    : `A typical minute with ${code} had about ${Math.abs(change)}% ${change > 0 ? 'more' : 'fewer'} messages than that chat’s typical minute.`
}
/** Emotes people also type as ordinary text, in lower case. Kept by hand: add one when it is, never guess it from the spelling. */
const ALSO_TYPED = new Set(['lol', 'lo', 'lmao', 'ez', 'hold', 'huh', 'yep', 'ww', 'gg', 'oooo', 'mhm', 'o7', 'd:', 'cinema', 'looking', 'classic', 'caught', 'aura', 'hi', 'clap'])
const alsoTyped = (code: string) => ALSO_TYPED.has(code.toLowerCase())
const TypedToo = ({ code }: { code: string }) => alsoTyped(code) ? <p className="data-proof">People also just type {code}, so this count can include more than the emote.</p> : null
const PeakWords = ({ peak }: { peak: Peak }) => <>The biggest minute was in <Name chat={peak} />’s chat at <time dateTime={peak.at}>{minuteAt(peak.at)}</time>, with {count(peak.uses)} uses in {count(peak.messages)} messages.</>
const list = (items: string[]) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
/** In a table a long list of days is cut short: "Tue, Wed, Fri, Sun". A run such as "Monday to Friday" stays whole. */
const shortDays = (days: string) => days.includes(',') ? days.replace(/\b(\w{3})\w*day\b/g, '$1').replace(' and ', ', ') : days
const dayText = (days: string | null) => days === 'every day' ? 'Nearly every day' : days ? shortDays(days) : 'No fixed days'
const NoPageYet = ({ rows }: { rows: Chat[] }) => rows.some((row) => !row.path) ? <p className="recap-section-note">Names without a link don’t have a page yet.</p> : null
const bar = (share: number) => ({ '--share': `${Math.max(1.5, share * 100).toFixed(1)}%` }) as CSSProperties
/** The build only writes a channel's own page here; anything else stays a plain name. */
const Name = ({ chat }: { chat: Chat }) => chat.path && /^\/analytics\/[a-z0-9_]{1,25}$/.test(chat.path) ? <a href={chat.path}>{chat.name}</a> : <>{chat.name}</>

function Picture({ url, code, size, eager, label }: { url: string; code: string; size: number; eager?: boolean; label?: boolean }) {
  const [failed, setFailed] = useState(false)
  const small = emoteUrlForScale(url, size < 40 ? '1x' : '2x') ?? url
  // Beside its own name a missing picture needs no stand-in; `label` is for where the picture stands alone.
  if (failed) return label ? <span className="data-emote data-emote--missing">{code}</span> : null
  // An emote is drawn by its height; its own width can be more than a square.
  return <img className="data-emote" src={small} srcSet={emoteSrcSet(url, size)} alt={label ? code : ''} height={size} style={{ height: size, minWidth: size }} loading={eager ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
}

/** A number with its bar, so the table is also the chart. */
const Measure = ({ share, children }: { share: number; children: ReactNode }) =>
  <span className="data-measure"><span className="data-measure__bar" style={bar(share)} aria-hidden="true" /><span>{children}</span></span>

function Emote({ page }: { page: EmotePayload }) {
  const top = page.rows[0]
  const most = [...page.rows].sort((a, b) => b.uses - a.uses)[0]
  const services = page.services.map((service) => `${SERVICE[service.provider]}${page.services.length > 1 && service.uses != null ? ` (${count(service.uses)})` : ''}`)
  return <>
    {page.uses == null
      ? <p className="data-answer"><strong>We can’t give a total for {page.code}.</strong> In some saved minutes from {possessive(page.unsettled!)}, {page.code} has the same count twice, and we can’t tell if that is one emote or two. Of the chats we could count, {top.name}’s used it at the highest rate, {rateWords(top)}.</p>
      : <p className="data-answer"><strong>{top.name}’s chat used {page.code} at the highest rate</strong>, {rateWords(top)}. {page.allChats > page.chats ? `We counted ${count(page.uses)} uses in ${page.allChats} chats. The ${page.chats} with at least 50 are below.` : `We counted ${count(page.uses)} uses across the ${page.chats} of ${page.window.chats} chats that used it at least 50 times.`}{most.uses > page.uses / 2 && ` ${most.name}’s chat alone sent ${Math.round(most.uses / page.uses * 100)}% of all of them.`}</p>}
    <TypedToo code={page.code} />
    {page.meaning && <p className="data-proof">{page.meaning.text} <a href={page.meaning.sourceUrl} rel="noopener noreferrer">Source for the meaning</a></p>}
    <p className="data-proof">Counted under {list(services)}.</p>

    <section aria-labelledby="data-who"><h2 id="data-who">{page.code} by chat</h2>
      <div className="recap-table-wrap"><table className="recap-table data-table"><thead><tr><th scope="col">Streamer</th><th scope="col">Uses per 1,000 messages</th><th scope="col" className="is-number">Uses counted</th></tr></thead>
        <tbody>{page.rows.map((row) => <tr key={row.login}><th scope="row" data-label="Streamer"><Name chat={row} /></th>
          <td data-label="Uses per 1,000 messages" data-unit="per 1,000" className="is-main is-measure"><Measure share={row.perThousand / top.perThousand}>{perK(row.perThousand)}</Measure></td>
          <td data-label="Uses counted" className="is-number">{count(row.uses)}</td></tr>)}</tbody></table></div>
      <NoPageYet rows={page.rows} />
    </section>

    <section aria-labelledby="data-when"><h2 id="data-when">When chat sent it</h2>
      <p>{paceWords(page.code, page.pace)}{page.pace >= 1.05 && ' Busy minutes are also likelier to include any emote.'} <PeakWords peak={page.peak} /></p>
      {page.days && <Days days={page.days} from={page.window.from} />}
    </section>

    {page.with.length > 0 && <section aria-labelledby="data-with"><h2 id="data-with">Emotes used in the same minutes</h2>
      <p>The share of {page.code}’s minutes that had each one too. It doesn’t mean they were in the same message.</p>
      <ul className="data-chips">{page.with.map((other) => <li key={other.code}>{other.imageUrl && <Picture url={other.imageUrl} code={other.code} size={24} />}{other.path ? <a href={other.path}>{other.code}</a> : <span>{other.code}</span>} <span className="data-chips__share">{other.share}%</span></li>)}</ul>
    </section>}
  </>
}

function Days({ days, from }: { days: number[]; from: string }) {
  const busiest = Math.max(1, ...days)
  const best = days.indexOf(busiest)
  const dayAt = (index: number) => day(new Date(Date.parse(`${from}T00:00:00Z`) + index * 86_400_000).toISOString())
  return <figure className="data-days"><figcaption>Uses each day, UTC. The first and last are part days. The most was {count(busiest)} on {dayAt(best)}.</figcaption>
    <div className="data-days__plot" aria-hidden="true">{days.map((value, index) => <span key={index} className={index === best ? 'is-top' : undefined} style={{ height: `${Math.max(2, value / busiest * 100).toFixed(1)}%` }} />)}</div>
    <div className="data-days__axis" aria-hidden="true"><span>{dayAt(0)}</span><span>{dayAt(days.length - 1)}</span></div>
  </figure>
}

function EmoteDetail({ row }: { row: EmoteRow }) {
  const { slug, rows, pace, peak, with: others } = row.detail!
  const best = rows[0].perThousand
  return <details className="data-detail" id={`emote-${slug}`}>
    <summary><h3>{row.code}</h3></summary>
    <div className="data-detail__body">
      <div className="recap-table-wrap"><table className="recap-table data-table"><caption className="usual-sr">{row.code} by chat, highest rate first</caption><thead><tr><th scope="col">Streamer</th><th scope="col">Uses per 1,000 messages</th><th scope="col" className="is-number">Uses counted</th></tr></thead>
        <tbody>{rows.map((use) => <tr key={use.login}><th scope="row" data-label="Streamer"><Name chat={use} /></th>
          <td data-label="Uses per 1,000 messages" data-unit="per 1,000" className="is-main is-measure"><Measure share={use.perThousand / best}>{perK(use.perThousand)}</Measure></td>
          <td data-label="Uses counted" className="is-number">{count(use.uses)}</td></tr>)}</tbody></table></div>
      <p>{paceWords(row.code, pace)} <PeakWords peak={peak} /></p>
      {row.topCount.login !== row.top.login && <p>{row.topCount.name}’s chat sent it the most times, {count(row.topCount.uses)}.</p>}
      {others.length > 0 && <p>Often in the same minutes: {list(others.map((other) => `${other.code} (${other.share}%)`))}.</p>}
      <p>{row.allChats > row.chats ? `We counted ${count(row.uses)} uses in ${row.allChats} chats, ${row.chats} of them with at least 50.` : `${row.chats} chats used it at least 50 times.`}{row.path && <> <a href={row.path}>Daily totals and chats with 50+ uses for {row.code}</a></>}</p>
    </div>
  </details>
}

/** Opens the section the address names. Following a link to it moves the keyboard there too. */
function openFromHash(event?: { type: string }) {
  const id = hashTargetId(location.hash)
  const target = id?.startsWith('emote-') ? document.getElementById(id) : null
  if (!(target instanceof HTMLDetailsElement)) return
  if (!target.open) {
    target.open = true
    target.scrollIntoView({ block: 'start' })
  }
  if (event) target.querySelector('summary')?.focus({ preventScroll: true })
}
/** A link to one emote opens its section, on arrival and later. Without a script the link still lands on it, closed. */
function useOpenFromHash() {
  useEffect(() => {
    const open = openFromHash
    open()
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [])
}

function Emotes({ page }: { page: EmotesPayload }) {
  useOpenFromHash()
  const [first, second] = page.rows
  const detailed = page.rows.filter((row) => row.detail)
  // The names most of these chats share come first: a reader looks for those.
  const missing = [...page.leftOut].sort((a, b) => b.chats.length - a.chats.length)
  const typed = page.rows.filter((row) => alsoTyped(row.code)).map((row) => row.code)
  const place = (row: EmoteRow) => page.rows.findIndex((other) => other.uses === row.uses) + 1
  // A phone shows the answer, what it leaves out and the first row together. Everything else waits under the table.
  return <>
    <p className="data-answer"><strong>{first.uses === second.uses ? `${first.code} and ${second.code} were used most` : `${first.code} was used most`}</strong>{missing.length > 0 && ', of the emotes we could count'}: {count(first.uses)} times{first.uses === second.uses ? ' each' : ` in ${first.allChats} chats`}.</p>
    {missing.length > 0 && <p className="data-proof">{missing.length > 3 ? `${missing[0].code}, ${missing[1].code} and ${missing.length - 2} more aren’t` : `${list(missing.map((item) => item.code))} ${missing.length > 1 ? 'aren’t' : 'isn’t'}`} ranked. <a href="#left-out">We can’t trust some of their counts</a>.</p>}
    <TypedToo code={first.code} />
    <section aria-labelledby="ranking"><h2 id="ranking">The top {page.rows.length}</h2>
      <div className="recap-table-wrap"><table className="recap-table data-table data-table--ranking"><caption className="usual-sr">Emotes by uses, {page.period}</caption><thead><tr><th scope="col">Emote</th><th scope="col">Counted under</th><th scope="col" className="is-number">Uses counted</th><th scope="col" className="is-number">Chats with at least 50 uses</th><th scope="col">Highest rate per 1,000 messages</th></tr></thead>
        <tbody>{page.rows.map((row, index) => <tr key={row.code}>
          <th scope="row" data-label="Emote"><span className="data-table__emote"><span className="data-table__place">{place(row)}</span><Picture url={row.imageUrl} code={row.code} size={28} eager={index < 8} />{row.detail ? <a href={`#emote-${row.detail.slug}`} onClick={(event) => { if (location.hash === event.currentTarget.hash) openFromHash(event) }}>{row.code}</a> : row.code}</span></th>
          <td data-label="Counted under">{list(row.providers.map((provider) => SERVICE[provider]))}</td>
          <td data-label="Uses counted" data-unit="uses" className="is-number is-main">{count(row.uses)}</td>
          <td data-label="Chats with at least 50 uses" className="is-number">{row.chats} of {page.window.chats}</td>
          <td data-label="Highest rate per 1,000"><Name chat={row.top} /> <span className="data-table__rate">{perK(row.top.perThousand)}</span></td>
        </tr>)}</tbody></table></div>
      <p className="recap-section-note">To be listed, an emote needs at least 50 uses in at least four of the chats, and at least one letter from A to Z in its name. So we don’t rank names like &lt;3 or ???, however often they’re used. Uses of one name count together, whichever service it came from and however it’s capitalized.</p>
      {typed.length > 0 && <p className="recap-section-note">People also just type {list(typed)}, so those counts can include more than the emote.</p>}
      <p className="recap-section-note">These counts are fixed to {page.period}.{emotesPageEnabled() && <> <a href={EMOTES_PATH}>The live Emotes page</a> covers the last 24 hours.</>}</p>
    </section>
    {missing.length > 0 && <section aria-labelledby="left-out"><h2 id="left-out">Emotes we left out</h2>
      <p>Each of these reached 50 uses in at least four chats. But some saved minutes from the chats below hold its name twice with the same count, and we can’t tell if that is one emote or two. So we don’t give it a total or a place.</p>
      <ul className="data-left">{missing.map((item) => <li key={item.code}>{item.path ? <a href={item.path}>{item.code}</a> : <span>{item.code}</span>} <span className="data-chips__share">{list(item.chats.map((chat) => chat.name))}</span></li>)}</ul>
    </section>}
    {detailed.length > 0 && <section aria-labelledby="by-code"><h2 id="by-code">Who used each one</h2>
      <p>The five chats with the highest rate for {detailed.length} of the emotes above. Busy minutes are likelier to include any emote, so one can turn up in them without being the reason.</p>
      <div className="data-details">{detailed.map((row) => <EmoteDetail key={row.code} row={row} />)}</div>
    </section>}
  </>
}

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

/** "HasanAbi’s chat", "Asmongold’s and Kamet0’s chats". */
const possessive = (chats: Chat[]) => `${list(chats.map((chat) => `${chat.name}’s`))} chat${chats.length > 1 ? 's' : ''}`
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

export default function DataPage({ page }: { page: DataPagePayload }) {
  const { window: span } = page
  const crumb = (path: string, label: string) => <><a href={path}>{label}</a><span className="recap-breadcrumb__sep" aria-hidden="true">›</span></>
  const body: ReactNode = page.kind === 'emote' ? <Emote page={page} /> : page.kind === 'emotes' ? <Emotes page={page} /> : page.kind === 'times' ? <Times page={page} /> : <Report page={page} />
  const related = RELATED.filter(([path]) => path !== page.path && dataPageListed(path))
  const emotes = page.kind === 'emote' || page.kind === 'emotes'
  return <PublicLayout><article className="public-document panel data-page">
    <nav className="muted public-document__back recap-breadcrumb" aria-label="Breadcrumb">{crumb('/', 'Home')}{page.kind === 'emote' && crumb('/emotes', 'Most used emotes')}<span aria-current="page">{page.kind === 'emote' ? page.code : page.heading}</span></nav>
    {page.localOnly && <p className="alert alert-warning" data-local-candidate=""><span><strong>Local draft, not published.</strong> Measured numbers, waiting for a person to check them.</span></p>}
    <header className="data-head">{page.kind === 'emote' && <Picture url={page.services[0].imageUrl} code={page.code} size={56} eager />}<h1>{page.heading}</h1></header>
    <p className="data-dateline">Measured {page.period}: {span.chats} big Twitch channels, {count(span.streams)} streams, {count(span.messages)} messages</p>
    {body}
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
  </article></PublicLayout>
}
