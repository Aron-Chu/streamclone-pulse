/** What the Kick list and a Kick channel's page share. */
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { kickChannelHref } from '../../lib/hubBusiest'
import type { QuarterBar } from '../../lib/kickPages'
import { count } from './dataPageParts'
import { Bars, type Bar } from './wideParts'

/**
 * One read, again for each new `name`. The last answer stays while the next one loads (`busy`) and if it fails, so
 * `data` can be another name's. An answer already here is shown at once. `failed` is this name's read only.
 */
export function useKickRead<T>(name: string, read: (signal: AbortSignal) => Promise<T>) {
  const kept = useRef(new Map<string, T>())
  const reader = useRef(read)
  reader.current = read
  const [state, setState] = useState<{ name: string; data?: T; failed?: boolean }>({ name: '' })
  const [tries, setTries] = useState(0)
  useEffect(() => {
    const before = kept.current.get(name)
    if (before !== undefined) { setState({ name, data: before }); return }
    const stop = new AbortController()
    reader.current(stop.signal).then(
      (data) => { if (!stop.signal.aborted) { kept.current.set(name, data); setState({ name, data }) } },
      () => { if (!stop.signal.aborted) setState((last) => ({ name, data: last.data, failed: true })) },
    )
    return () => stop.abort()
  }, [name, tries])
  const again = useCallback(() => { setState((last) => ({ name: '', data: last.data })); setTries((value) => value + 1) }, [])
  const mine = state.name === name
  return { data: state.data, busy: !mine, failed: mine && state.failed === true, again }
}

const clockFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
const nearDay = new Intl.DateTimeFormat('en-US', { weekday: 'short' })
/** "Fri at 12:05", in the reader's own time: the last 24 hours always cross midnight. */
export const dayAndTime = (at: number) => `${nearDay.format(at)} at ${clockFormat.format(at)}`
const dayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })
/** "Sat 26", from a UTC date. */
export const weekday = (day: string) => {
  const parts = dayFormat.formatToParts(Date.parse(`${day}T00:00:00Z`))
  return ['weekday', 'day'].map((type) => parts.find((part) => part.type === type)!.value).join(' ')
}

/** "1st", "12th". */
export const ordinal = (place: number) => `${count(place)}${['th', 'st', 'nd', 'rd'][place % 100 > 10 && place % 100 < 14 ? 0 : place % 10] ?? 'th'}`

export const KickMark = () => <p className="wp-site"><i aria-hidden="true" />Kick</p>
export const KickLink = ({ slug, name }: { slug: string; name: string }) => <b><Link to={kickChannelHref(slug)}>{name}</Link></b>

/** Instead of a list or graph that is on its way, or that could not be read. `room` keeps the space it will take. */
export function Waiting({ read, what, room }: { read: { failed: boolean; again: () => void }; what: string; room?: 'rank' | 'graph' | 'list' }) {
  const again = (event: MouseEvent) => {
    // The button goes away with the press, so the keyboard moves to the box's heading.
    const heading = event.currentTarget.closest('section')?.querySelector('h2')
    read.again()
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }) }
  }
  return read.failed
    ? <div className="wp-wait" role="status"><p>We couldn’t load {what}.</p><button type="button" className="wp-more" onClick={again}>Try again</button></div>
    : <div className={`wp-wait${room ? ` wp-wait--${room}` : ''}`} role="status"><p>Loading…</p></div>
}

/** `gap` is what a bar with no count means here: a whole site is never quiet, one channel often is. */
export function DayGraph({ bars, label, gap, note, quiet }: { bars: QuarterBar[]; label: string; gap: string; note?: ReactNode; quiet?: boolean }) {
  const counted = bars.filter((bar) => bar.perMin !== null)
  if (!counted.length) return <p className="wp-note">No chat counted in the last 24 hours.</p>
  const top = counted.reduce((best, bar) => bar.perMin! > best.perMin! ? bar : best)
  const from = bars[0]!.at, to = bars[bars.length - 1]!.at + 15 * 60_000
  return <>
    <Bars className={`wp-bars--many${quiet ? ' wp-bars--quiet' : ''}`} label={label} bars={bars.map((bar): Bar => ({ value: bar.perMin, when: dayAndTime(bar.at) }))}
      say={(bar) => bar.value === null ? [gap, `on ${bar.when}`] : [count(Math.round(bar.value)), `messages a minute on ${bar.when}`]}
      idle={<>Busiest 15 minutes: <b>{count(Math.round(top.perMin!))}</b> a minute on {dayAndTime(top.at)}</>}
      axis={[0, 0.25, 0.5, 0.75, 1].map((part) => { const at = from + (to - from) * part; return part % 1 ? clockFormat.format(at) : `${nearDay.format(at)} ${clockFormat.format(at)}` })} />
    <p className="wp-key"><span><i className="is-count" />Chat messages a minute, averaged over 15 minutes</span>{counted.length < bars.length && <span><i />{gap}</span>}{note && <span>{note}</span>}<span>Your time</span></p>
  </>
}
