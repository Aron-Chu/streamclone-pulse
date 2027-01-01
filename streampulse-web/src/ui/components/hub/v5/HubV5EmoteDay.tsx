/**
 * The day in emotes, under the map row on the Emotes page (mock e-emotes): one
 * bar per closed hour of the window, stacked by provider, its height the
 * hour's uses (hubV5EmoteDayModel). Picking an hour (click, Enter or Space)
 * cuts the map to it; arrow keys move between hours, and while an hour is
 * shown the map follows them. Play the day steps the map through the hours,
 * oldest first. While it plays, a small hour bar is pinned to the map (call 24:
 * at 1440×900 the strip sits about 900 px under it), so the map can be watched
 * with the hour on it; Play pauses while the tab is hidden or neither the strip
 * nor that bar is on screen.
 *
 * Motion: the bars rise once, the first time the strip is seen, never on a
 * poll; reduced motion skips the rise (hub-v5-emotes-page.css). Play still
 * steps: the hours are content, the map's re-flow is the map's own. The hour
 * bar comes and goes without motion; its fill glides only without reduced motion.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useMatchMedia } from '../../../hooks/useMatchMedia'
import type { EmoteMapRange } from './HubV5EmoteMap'
import type { HubEmoteMapData } from './hubV5EmoteMapModel'
import {
  DAY_PROVIDERS, DAY_RISE_MS, DAY_STAGGER_MS, DAY_STEP_MS, dayBackLabel, dayHourLabel, dayHourWords, dayLabelStep, dayRiseDelay,
  dayStatus, emoteDayHours, type EmoteDayHour,
} from './hubV5EmoteDayModel'
import { hubClockRange } from './hubV5Model'
import './hub-v5-emotes-page.css'

export const DAY_HEADING_ID = 'hv5-day-h'
export const DAY_UNAVAILABLE = 'Unavailable right now.'
export const DAY_NO_COUNTS = 'No emote counts in this window yet.'
export const DAY_NO_HOURS = 'No closed hour in this window yet.'
/** Under the heading: what a bar is, and that its count is a floor. */
export const DAY_CAPTION = 'Uses each hour by provider, summed from each interval’s top 10, so at least this many'
export const DAY_PLAY = 'Play the day'
export const DAY_STOP = 'Stop'

const rangeOf = (h: Pick<EmoteDayHour, 'from' | 'to'>): EmoteMapRange => ({ from: h.from, to: h.to, label: hubClockRange(h.from, h.to) })

/** False while the tab is hidden. */
function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden)
  useEffect(() => {
    const sync = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [])
  return visible
}

/**
 * How much of the element is on screen: 0 off it, 1 wholly on it, 0 with no element. Without IntersectionObserver it
 * counts as seen.
 */
function useOnScreen(el: HTMLElement | null): number {
  const [ratio, setRatio] = useState(0)
  useEffect(() => {
    if (!el) return undefined
    if (typeof IntersectionObserver === 'undefined') {
      setRatio(1)
      return undefined
    }
    const io = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1]
      if (entry) setRatio(entry.isIntersecting ? Math.max(entry.intersectionRatio, 0.001) : 0)
    }, { threshold: [0, 0.4] })
    io.observe(el)
    return () => io.disconnect()
  }, [el])
  return el ? ratio : 0
}

const PLAY_ICON = <path d="M2.5 1.2v9.6L10.5 6z" />
const STOP_ICON = <rect x="2" y="2" width="8" height="8" rx="1" />

export interface HubV5EmoteDayProps {
  /** The map's aggregates for the answer on screen; null while there is none. */
  data: HubEmoteMapData | null
  loading?: boolean
  /** The hub read gave up: the empty line says so. */
  unavailable?: boolean
  /** The start of the hour the map shows, or null while it shows the whole window. */
  pinned: number | null
  /** Show this hour on the map, or the whole window again (null). */
  onPin: (range: EmoteMapRange | null) => void
  /** The map's place for the hour bar while Play runs (HubV5EmoteMap's hourSlot); none, no bar. */
  barSlot?: HTMLElement | null
}

export function HubV5EmoteDay({ data, loading, unavailable, pinned, onPin, barSlot = null }: HubV5EmoteDayProps) {
  const hours = useMemo(() => emoteDayHours(data), [data])
  const max = useMemo(() => hours.reduce((m, h) => Math.max(m, h.total), 0), [hours])
  const at = pinned == null ? -1 : hours.findIndex((h) => h.from === pinned)
  const shown = at >= 0 ? hours[at]! : null
  const windowLabel = data?.windowLabel ?? '24 h'
  const reduce = useMatchMedia('(prefers-reduced-motion: reduce)')
  const [secEl, setSecEl] = useState<HTMLElement | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const playRef = useRef<HTMLButtonElement>(null)
  const onScreen = useOnScreen(secEl)
  // the hour bar on the map, while Play runs
  const [barEl, setBarEl] = useState<HTMLDivElement | null>(null)
  const barOnScreen = useOnScreen(barEl)
  const pageVisible = usePageVisible()
  const [playing, setPlaying] = useState(false)
  // the bar that holds the strip's one tab stop, by its hour
  const [focusFrom, setFocusFrom] = useState<number | null>(null)
  // wait: drawn at the foot, paused, until the strip is first seen; run: rising; done: never again, polls included
  const [rise, setRise] = useState<'wait' | 'run' | 'done'>('wait')

  useEffect(() => {
    if (rise === 'wait' && hours.length > 0 && onScreen >= 0.4) setRise(reduce ? 'done' : 'run')
  }, [rise, hours.length, onScreen, reduce])
  useEffect(() => {
    if (rise !== 'run') return undefined
    const id = window.setTimeout(() => setRise('done'), DAY_RISE_MS + DAY_STAGGER_MS + 80)
    return () => window.clearTimeout(id)
  }, [rise])

  // an hour shown that has left the window (a newer hour closed): the map goes back to the whole window
  useEffect(() => {
    if (pinned != null && hours.length > 0 && at < 0) {
      setPlaying(false)
      onPin(null)
    }
  }, [pinned, hours.length, at, onPin])

  // Play the day: one hour each step, oldest first; it waits while the tab is hidden or neither the strip nor its hour
  // bar on the map is on screen (so it plays on while the map is watched), and stops on the last hour, which stays
  // on the map with Back beside it. It stops one step after reaching that hour, so the hour bar shows the last hour
  // with its track full before it leaves.
  const hoursRef = useRef(hours)
  useEffect(() => {
    hoursRef.current = hours
  }, [hours])
  // the hour let go from outside (a window chip on the map) while playing: Play stops instead of starting over
  useEffect(() => {
    if (playing && pinned == null) setPlaying(false)
  }, [playing, pinned])
  useEffect(() => {
    if (!playing || !pageVisible || (onScreen === 0 && barOnScreen === 0) || pinned == null) return undefined
    const id = window.setTimeout(() => {
      const hs = hoursRef.current
      const i = hs.findIndex((h) => h.from === pinned)
      const next = hs[i + 1]
      if (!next) {
        setPlaying(false)
        return
      }
      onPin(rangeOf(next))
    }, DAY_STEP_MS)
    return () => window.clearTimeout(id)
  }, [playing, pageVisible, onScreen, barOnScreen, pinned, onPin])

  // on a phone the strip scrolls: it opens on the newest hours, once, and later the hour shown stays in sight
  const openedAtEnd = useRef(false)
  useLayoutEffect(() => {
    const box = boxRef.current
    if (openedAtEnd.current || !box || !hours.length) return
    openedAtEnd.current = true
    if (box.scrollWidth > box.clientWidth + 1) box.scrollLeft = box.scrollWidth
  }, [hours.length])
  useEffect(() => {
    const box = boxRef.current
    if (!box || at < 0 || box.scrollWidth <= box.clientWidth + 1) return
    const bar = box.querySelectorAll<HTMLElement>('.hv5-day-b')[at]
    if (!bar) return
    const l = bar.offsetLeft
    const r = l + bar.offsetWidth
    if (l >= box.scrollLeft && r <= box.scrollLeft + box.clientWidth) return
    box.scrollTo({ left: l - (box.clientWidth - bar.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' })
  }, [at, reduce])

  const pick = (h: EmoteDayHour) => {
    setPlaying(false)
    onPin(h.from === pinned ? null : rangeOf(h))
  }
  const back = () => {
    setPlaying(false)
    onPin(null)
    // Back leaves with the hour; focus goes to Play, beside it
    playRef.current?.focus()
  }
  const togglePlay = () => {
    if (playing) {
      setPlaying(false)
      return
    }
    const first = hours[0]
    if (!first) return
    onPin(rangeOf(first))
    setPlaying(hours.length > 1)
  }
  const tabAt = (() => {
    const f = focusFrom == null ? -1 : hours.findIndex((h) => h.from === focusFrom)
    return f >= 0 ? f : at >= 0 ? at : hours.length - 1
  })()
  const onBarKey = (event: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const to = event.key === 'ArrowRight' ? i + 1 : event.key === 'ArrowLeft' ? i - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? hours.length - 1 : null
    if (to == null) return
    event.preventDefault()
    const j = Math.max(0, Math.min(hours.length - 1, to))
    const h = hours[j]!
    setFocusFrom(h.from)
    boxRef.current?.querySelectorAll<HTMLElement>('.hv5-day-b')[j]?.focus()
    // while an hour is on the map, the map follows the keys
    if (shown && h.from !== pinned) {
      setPlaying(false)
      onPin(rangeOf(h))
    }
  }

  let body
  if (!data) {
    body = loading
      ? <div className="hv5-day-skel" aria-hidden="true" />
      : <p className="hv5-none">{unavailable ? DAY_UNAVAILABLE : DAY_NO_COUNTS}</p>
  } else if (!hours.length) {
    body = <p className="hv5-none">{DAY_NO_HOURS}</p>
  } else {
    body = (
      <div className="hv5-day-box" ref={boxRef}>
        <div className="hv5-day-in" role="toolbar" aria-label="Hours" style={{ '--n': hours.length } as CSSProperties}>
          {hours.map((h, i) => (
            <button
              key={h.from}
              type="button"
              className="hv5-day-b"
              tabIndex={i === tabAt ? 0 : -1}
              aria-pressed={i === at}
              aria-label={dayHourWords(h)}
              data-on={i === at || undefined}
              onClick={() => pick(h)}
              onKeyDown={(event) => onBarKey(event, i)}
              onFocus={() => setFocusFrom(h.from)}
            >
              <span
                className="hv5-day-stk"
                data-empty={h.total > 0 ? undefined : ''}
                style={{ height: `${max > 0 ? (h.total / max) * 100 : 0}%`, '--d': `${dayRiseDelay(i, hours.length)}ms` } as CSSProperties}
              >
                {DAY_PROVIDERS.map((p) => (h.by[p] > 0 ? <i key={p} data-prov={p} style={{ height: `${(h.by[p] / h.total) * 100}%` }} /> : null))}
              </span>
            </button>
          ))}
          {hours.map((h) => {
            const step = dayLabelStep(h.from)
            return <span key={`l${h.from}`} className="hv5-day-hl" data-step={step || undefined} aria-hidden="true">{step ? dayHourLabel(h.from) : ''}</span>
          })}
        </div>
      </div>
    )
  }

  // call 24: while Play runs, the hour on the map and how far through the day it is, pinned to the map; it only shows
  // what the strip's own line says, so screen readers hear that line (the slot is hidden from them)
  const bar = playing && shown && barSlot ? createPortal(
    <div ref={setBarEl} className="hv5-day-pin">
      <span className="hv5-day-pin-t">{hubClockRange(shown.from, shown.to)}</span>
      <span className="hv5-day-pin-tr"><i style={{ '--p': (at + 1) / hours.length } as CSSProperties} /></span>
    </div>,
    barSlot,
  ) : null

  return (
    <section
      ref={setSecEl}
      id="day"
      className="hv5-sec hv5-day"
      aria-labelledby={DAY_HEADING_ID}
      aria-busy={loading || undefined}
      data-rise={rise}
      data-shown={shown ? '' : undefined}
    >
      <div className="hv5-rh">
        <h2 id={DAY_HEADING_ID}>The day in emotes</h2>
        {/* quiet while playing: an hour every 1.2 s would talk over itself */}
        <span className="hv5-meta hv5-day-status" aria-live={playing ? 'off' : 'polite'}>{hours.length ? dayStatus(shown, windowLabel) : ''}</span>
        {hours.length ? (
          <span className="hv5-end">
            {shown ? <button type="button" className="hv5-btn" onClick={back}>{dayBackLabel(windowLabel)}</button> : null}
            <button ref={playRef} type="button" className="hv5-btn hv5-day-play" onClick={togglePlay}>
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">{playing ? STOP_ICON : PLAY_ICON}</svg>
              <span>{playing ? DAY_STOP : DAY_PLAY}</span>
            </button>
          </span>
        ) : null}
      </div>
      {/* what a bar is, while there are bars or their place is held; an empty line says enough on its own */}
      {hours.length || (!data && loading) ? <p className="hv5-day-cap">{DAY_CAPTION}</p> : null}
      {body}
      {bar}
    </section>
  )
}
