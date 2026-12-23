/**
 * The live wire beside the activity graph (VITE_PUBLIC_HUB_WIRE; BUILD-PLAN slices 3 and 4, ported from
 * f-hub.html). One list of the day's moments and the channels picking up now, newest first, on one ruler from 0
 * to 8× each channel's own usual, in place of Top moments today and Picking up now (hubV5WireModel says what is
 * listed and when a row lands).
 *
 * - The wire stays expanded beside the graph from 1200 px and below it on smaller screens.
 *   Pause holds incoming rows without hiding the wire. Older saved collapse choices are ignored.
 * - A row's hover or focus outlines its bar on the graph; a click locks that bar, so the bar card opens
 *   (toggleHubBucket, 'latest', which pans to it). On the 30 min window an older moment switches to 24 h first.
 * - A new row from 3× lands: the rows slide down a row's height and it fades in, its emote (or a dot) drops
 *   onto the newest bar and one ring opens there, and it keeps a tint for 8 s. A moment from 6× also counts up
 *   and shows one line over the plot for 8 s. Pause keeps the list still and counts what came in; Resume shows
 *   it. Transform and opacity only, nothing runs between polls, nothing moves under reduced motion.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'
import { Link } from 'react-router-dom'
import { emoteDisplaySrc } from '../../../../lib/emoteAssetUrl'
import { getHubChartBridge, toggleHubBucket, type HubBucketSelectionValue } from '../../../../lib/hubBucketSelection'
import { useMatchMedia } from '../../../hooks/useMatchMedia'
import './hub-v5-wire.css'
import { HubV5Avatar } from './HubV5Avatar'
import { isFeed, TOP_NONE, type TopToday } from './HubV5TopMoments'
import { formatHubInt, hubSavedClock } from './hubV5Model'
import { TOP_KEEP_MS } from './hubV5TopModel'
import type { WireMarkStore } from './HubV5WireMarks'
import {
  WIRE_ANIMATE_MIN,
  WIRE_BIG_MS,
  WIRE_FILL_TO,
  WIRE_RULE,
  WIRE_RULER_MAX,
  wireAdd,
  wireAria,
  wireArrivals,
  wireAsOf,
  wireBigAria,
  wireCount,
  wireCountAt,
  wireEmpty,
  wireFiltered,
  wirePicksLeft,
  wireFresh,
  wireLead,
  wireNewCount,
  wireOlderAria,
  wireOlderRows,
  wireRows,
  wireRuler,
  wireStale,
  wireWhat,
  wireWhen,
  wireX,
  type WireFilter,
  type WireOlderRow,
  type WireRow,
} from './hubV5WireModel'

/** A row's height (hub-v5-wire.css --hw-rh). */
export const WIRE_ROW_PX = 56
/** Rows under 1200 px, and on a phone. */
export const WIRE_ROWS = 6
export const WIRE_ROWS_PHONE = 5
/** Beside the graph it never shows fewer than this. */
const WIRE_ROWS_MIN = 3
const SHIFT_MS = 300
const COUNT_MS = 600
const BIG_OUT_MS = 220
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'

const FILTERS: ReadonlyArray<{ key: WireFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'mom', label: 'Moments' },
  { key: 'pick', label: 'Picking up' },
]
const SEP = <span className="hv5-fd-sep" aria-hidden="true">·</span>

const reduced = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** A row the list shows: one of the wire's, or a moment with no × after them. */
type Listed = WireRow | WireOlderRow
const domId = (row: Pick<Listed, 'id'>) => `hw-${row.id.replace(/[^A-Za-z0-9_-]/g, '_')}`

/**
 * The chart's bar holding `ms` at its settled level, from the chart's own stepper (the bar after it, one back;
 * or at the end the bar before it, one on). A pick's time can sit just past the newest bar: it takes the newest.
 */
export function wireBarFor(ms: number, pick: boolean): Pick<HubBucketSelectionValue, 't' | 'endT' | 'barMinutes'> | null {
  const bridge = getHubChartBridge()
  if (!bridge?.stepBar) return null
  const after = bridge.stepBar(ms, 1)
  if (after) return bridge.stepBar(after.t, -1)
  const before = bridge.stepBar(ms, -1)
  const bar = before ? bridge.stepBar(before.t, 1) : null
  return bar ?? (pick ? before : null)
}

interface Big { row: WireRow; key: number; out: boolean }

export interface HubV5WireStageProps {
  top: TopToday
  nowMs: number
  marks: WireMarkStore
  /** The chart's points: a lock waiting for the 24 h window tries again when they change. */
  points: unknown
  /** The chart's window ('30m' cannot hold the day's moments). */
  windowKey: string
  /** Switch the chart to 24 h. */
  onWider: () => void
  /** The activity block (#activity). */
  children: ReactNode
}

/** An emote picture that failed to load takes no room on its line. */
const hideBroken = (event: SyntheticEvent<HTMLImageElement>) => { event.currentTarget.hidden = true }

/** The activity graph and permanently expanded wire share one responsive stage. */
export function HubV5WireStage({ top, nowMs, marks, points, windowKey, onWider, children }: HubV5WireStageProps) {
  const { shown, up, upAsOf, upSaved, avatars } = top
  const upOld = upAsOf != null && nowMs - upAsOf > TOP_KEEP_MS
  const live = useMemo(
    () => wireRows({ shown, up: upOld ? [] : up.up, upAsOf: upOld ? null : upAsOf, avatars }),
    [shown, up, upAsOf, upOld, avatars],
  )

  const [filter, setFilter] = useState<WireFilter>('all')
  // Pause keeps the wire's rows and the list the older ones come from
  const [frozen, setFrozen] = useState<{ rows: WireRow[]; shown: TopToday['shown']; upAsOf: number | null } | null>(null)
  const paused = frozen != null
  const rows = frozen?.rows ?? live
  const held = frozen ? wireNewCount(frozen.rows, live) : 0

  /* ---------- how many rows fit ---------- */
  const wide = useMatchMedia('(min-width: 1200px)')
  const phone = useMatchMedia('(max-width: 719px)')
  const graphRef = useRef<HTMLDivElement>(null)
  const wireRef = useRef<HTMLElement>(null)
  const listRef = useRef<HTMLOListElement>(null)
  const [fitWide, setFitWide] = useState(WIRE_ROWS)
  useEffect(() => {
    const graph = graphRef.current
    const wire = wireRef.current
    if (!wide || !graph || !wire || typeof ResizeObserver === 'undefined') return undefined
    const measure = () => {
      const chrome = Array.from(wire.children).reduce((sum, el) => sum + (el === listRef.current ? 0 : (el as HTMLElement).offsetHeight), 0)
      const margin = parseFloat(getComputedStyle(wire).marginTop) || 0
      const next = Math.max(WIRE_ROWS_MIN, Math.floor((graph.offsetHeight - margin - chrome) / WIRE_ROW_PX))
      setFitWide((prev) => (prev === next ? prev : next))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(graph)
    // the wire too: its line with no rows to list comes and goes with the polls (the list's own height is left out)
    observer.observe(wire)
    measure()
    return () => observer.disconnect()
  }, [wide])
  const fit = wide ? fitWide : phone ? WIRE_ROWS_PHONE : WIRE_ROWS
  const vis = wireFiltered(rows, filter)
  const listed = vis.slice(0, fit)
  // beside the graph, when few rows have a ×, the day's moments with none follow them, up to the board's 8 (call 27)
  const room = wide && filter !== 'pick' ? Math.min(fit, WIRE_FILL_TO) - listed.length : 0
  const olderFrom = frozen ? frozen.shown : shown
  const older = useMemo(() => wireOlderRows(olderFrom, room, avatars), [olderFrom, room, avatars])
  // Below 1200 px the day's rows with no × are not listed; the foot must not call that "Nothing yet".
  const olderHidden = useMemo(() => !wide && filter !== 'pick' && wireOlderRows(olderFrom, 1, avatars).length > 0, [wide, filter, olderFrom, avatars])

  /* ---------- arrivals ---------- */
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set())
  const [shift, setShift] = useState<{ key: number; ids: ReadonlySet<string> } | null>(null)
  const [big, setBig] = useState<Big | null>(null)
  const seq = useRef(0)
  // what the last diff saw, per source: moments by the list they came from (the Moments list's ids are not the
  // hub's), picks by whether they were a saved copy's
  const base = useRef<{ sig: string | null; mom: Set<string> | null; momFrom: string | null; pick: Set<string> | null; pickSaved: boolean }>({ sig: null, mom: null, momFrom: null, pick: null, pickSaved: false })
  // an arrival's tint and its mark on the graph last 8 s (one timer per arrival, nothing between polls)
  const settle = useRef(0)
  useEffect(() => () => window.clearTimeout(settle.current), [])
  useEffect(() => {
    if (paused) return
    const b = base.current
    const momFrom = shown == null || shown.source === 'none' ? null : isFeed(shown) ? 'feed' : 'hub'
    const sig = `${momFrom}|${upSaved}|${live.map((r) => r.id).join(',')}`
    if (sig === b.sig) return
    b.sig = sig
    const momPrev = momFrom != null && b.momFrom === momFrom ? b.mom : null
    const picksOn = upAsOf != null && !upOld
    const pickPrev = picksOn && b.pickSaved === upSaved ? b.pick : null
    const prev = new Set<string>([...(momPrev ?? []), ...(pickPrev ?? [])])
    const judged = live.filter((r) => (r.type === 'mom' ? momPrev != null : pickPrev != null))
    const arrivals = momPrev || pickPrev ? wireArrivals(prev, judged, Date.now()) : []
    b.mom = momFrom ? new Set(live.filter((r) => r.type === 'mom').map((r) => r.id)) : null
    b.momFrom = momFrom
    b.pick = picksOn ? new Set(live.filter((r) => r.type === 'pick').map((r) => r.id)) : null
    b.pickSaved = upSaved
    const lead = wireLead(arrivals)
    if (!lead) return
    seq.current += 1
    const still = reduced()
    setFresh(new Set(arrivals.map((a) => a.row.id)))
    marks.set({ ev: { key: seq.current, img: lead.row.emote?.imageUrl ?? null, animate: !still } })
    if (!still) setShift({ key: seq.current, ids: new Set(arrivals.map((a) => a.row.id)) })
    if (lead.level === 'big') setBig({ row: lead.row, key: seq.current, out: false })
    window.clearTimeout(settle.current)
    settle.current = window.setTimeout(() => {
      setFresh(new Set())
      marks.set({ ev: null })
    }, WIRE_BIG_MS)
  }, [live, paused, shown, upAsOf, upOld, upSaved, marks])

  // the rows slide down as many rows' height as arrived, and each new one fades in (transform and opacity, once per
  // poll that brought any); only the rows the list shows count (board call 47: one fade and a one-row slide before)
  useLayoutEffect(() => {
    const list = listRef.current
    if (!shift || !list) return undefined
    const played: Animation[] = []
    const items = Array.from(list.children) as HTMLElement[]
    const came = items.filter((li) => shift.ids.has(li.dataset.wireId ?? '')).length
    if (!came) return undefined
    const from = `translateY(-${came * WIRE_ROW_PX}px)`
    for (const li of items) {
      if (typeof li.animate !== 'function') continue
      played.push(li.animate(
        shift.ids.has(li.dataset.wireId ?? '')
          ? [{ transform: from, opacity: 0 }, { transform: 'none', opacity: 1 }]
          : [{ transform: from }, { transform: 'none' }],
        { duration: SHIFT_MS, easing: EASE },
      ))
    }
    return () => { for (const a of played) a.cancel() }
  }, [shift])

  // a big one counts up from 1× (600 ms), on its row and its line
  const stageRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const stage = stageRef.current
    if (!big || big.out || !stage || reduced() || typeof requestAnimationFrame !== 'function') return undefined
    const els = Array.from(stage.querySelectorAll<HTMLElement>('[data-hw-count]')).filter((el) => el.dataset.hwCount === big.row.id)
    if (!els.length) return undefined
    const t0 = performance.now()
    let frame = 0
    const step = (now: number) => {
      const q = Math.min(1, (now - t0) / COUNT_MS)
      const text = wireX(wireCountAt(big.row.x, q))
      for (const el of els) el.textContent = text
      if (q < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      for (const el of els) el.textContent = wireX(big.row.x)
    }
    // once per big arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [big?.key])

  // the line stays 8 s, then leaves (its 200 ms fade; at once under reduced motion)
  useEffect(() => {
    if (!big) return undefined
    const timer = window.setTimeout(() => {
      if (big.out || reduced()) setBig(null)
      else setBig({ ...big, out: true })
    }, big.out ? BIG_OUT_MS : WIRE_BIG_MS)
    return () => window.clearTimeout(timer)
  }, [big])

  // the line sits over the top of the plot, 20 px in
  const bigRef = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const el = bigRef.current
    const graph = graphRef.current
    const plot = getHubChartBridge()?.plotElement()
    if (!el || !graph) return
    if (!plot) {
      el.style.top = '0px'
      el.style.left = '20px'
      return
    }
    const g = graph.getBoundingClientRect()
    const p = plot.getBoundingClientRect()
    el.style.top = `${Math.round(p.top - g.top)}px`
    el.style.left = `${Math.round(p.left - g.left + 20)}px`
    el.style.maxWidth = `${Math.max(160, Math.round(p.width - 40))}px`
  }, [big?.key])

  // leaving the page takes the marks off the graph
  useEffect(() => () => marks.set({ hover: null, ev: null }), [marks])

  /* ---------- hover and lock ---------- */
  const setHover = useCallback((row: Listed | null) => marks.set({ hover: row ? row.at : null }), [marks])
  const pending = useRef<{ ms: number; pick: boolean; id: string; from: unknown } | null>(null)
  const lockRow = useCallback((row: Listed) => {
    pending.current = null
    const bar = wireBarFor(row.at, row.type === 'pick')
    if (bar) {
      toggleHubBucket({ ...bar, source: 'latest', openerId: domId(row) })
      return
    }
    // the 30 min window can't hold the day's moments: open 24 h, then lock it once that answer is drawn
    if (windowKey === '30m') {
      pending.current = { ms: row.at, pick: row.type === 'pick', id: domId(row), from: points }
      onWider()
    }
  }, [windowKey, onWider, points])
  useEffect(() => {
    const want = pending.current
    if (!want || windowKey === '30m' || points === want.from || typeof requestAnimationFrame !== 'function') return undefined
    const frame = requestAnimationFrame(() => {
      if (pending.current !== want) return
      pending.current = null
      const bar = wireBarFor(want.ms, want.pick)
      if (bar) toggleHubBucket({ ...bar, source: 'latest', openerId: want.id })
    })
    return () => cancelAnimationFrame(frame)
  }, [points, windowKey])

  /* ---------- the head ---------- */
  const listAsOf = olderFrom && olderFrom.source !== 'none' ? olderFrom.asOf : null
  const asOf = wireAsOf(listAsOf, frozen ? frozen.upAsOf : upOld ? null : upAsOf)
  const savedClock = olderFrom?.source === 'saved' && olderFrom.asOf != null ? hubSavedClock(olderFrom.asOf, nowMs) : null
  const freshLine = olderFrom == null ? '' : savedClock ? `Saved ${savedClock}` : wireFresh(asOf, nowMs)
  const stale = olderFrom == null || olderFrom.source === 'none' || olderFrom.source === 'saved' || olderFrom.source === 'feed-old' || wireStale(asOf, nowMs)
  const none = shown?.source === 'none' && !live.length
  const waiting = shown == null
  const pickDown = filter === 'pick' && top.upDown === true && !vis.length

  const onPause = () => {
    if (paused) setFrozen(null)
    else setFrozen({ rows: live, shown, upAsOf: upOld ? null : upAsOf })
  }

  return (
    <div ref={stageRef} className="hv5-sec hw-stage" data-hub-wire-stage="" data-wire-open="">
      <div ref={graphRef} className="hw-graph">
        {children}
        {big ? (
          <button
            ref={bigRef}
            key={big.key}
            type="button"
            className={`hw-big${big.out ? ' hw-out' : ''}`}
            data-hub-wire-big=""
            onClick={() => {
              setBig(null)
              lockRow(big.row)
            }}
          >
            <span className="hw-big-tx" aria-hidden="true">
              {big.row.emote?.imageUrl ? <img className="hw-emo" src={emoteDisplaySrc(big.row.emote.imageUrl, 18)} alt="" width={18} height={18} decoding="async" referrerPolicy="no-referrer" onError={hideBroken} /> : null}
              <b>Big moment</b>{SEP}<b>{big.row.name}</b>{SEP}
              <span><b className="hw-x" data-hw-count={big.row.id}>{wireX(big.row.x)}</b> {wireWhat(big.row)}</span>
              <span className="hw-opt">{SEP}{wireWhen(big.row.at, nowMs)}</span>
            </span>
            <span className="hv5-vh">{wireBigAria(big.row, nowMs)}</span>
          </button>
        ) : null}
      </div>

      <aside
        id="wire"
        ref={wireRef}
        className={`hw-wire${stale ? ' hw-stale' : ''}`}
        aria-labelledby="hw-h"
        data-hub-wire=""

      >
        <div className="hw-head">
          <h2 id="hw-h"><span className="hv5-fd-dot" aria-hidden="true" />Live wire</h2>
          <div className="hv5-seg hw-seg" role="group" aria-label="What the live wire shows">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</button>
            ))}
          </div>
        </div>
        <div className="hw-sub">
          <p className="hw-asof">{freshLine}</p>
          <button className="hv5-qb hw-pause" type="button" aria-pressed={paused} onClick={onPause} data-hub-wire-pause="">
            {paused ? (held ? `Resume · ${held} new` : 'Resume') : 'Pause'}
          </button>
        </div>
        <p className="hw-rule">{WIRE_RULE}</p>
        <div className="hw-scale" aria-hidden="true"><span>0</span><span>{WIRE_ANIMATE_MIN}×</span><span>{WIRE_RULER_MAX}×</span></div>
        {waiting ? (
          <>
            <ol ref={listRef} className="hw-list hw-wait" aria-hidden="true" style={{ height: fit * WIRE_ROW_PX }}>
              {Array.from({ length: fit }, (_, i) => <li key={i} />)}
            </ol>
            <p role="status" className="hv5-vh">Loading the live wire</p>
          </>
        ) : listed.length || older.length ? (
          <>
          {listed.length ? null : <p className="hw-empty">{wireEmpty(filter)}</p>}
          <ol
            ref={listRef}
            className="hw-list"
            style={{ height: (listed.length + older.length) * WIRE_ROW_PX }}
            onPointerLeave={() => setHover(null)}
            onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHover(null) }}
          >
            {listed.map((row) => {
              const add = row.type === 'pick' ? wireAdd(row.add) : null
              return (
                <li key={row.id} className={`hw-row${fresh.has(row.id) ? ' hw-fresh' : ''}`} data-wire-id={row.id} data-type={row.type}>
                  <button
                    id={domId(row)}
                    className="hw-rowb"
                    type="button"
                    onPointerEnter={() => setHover(row)}
                    onFocus={() => setHover(row)}
                    onClick={() => lockRow(row)}
                  >
                    <span className="hw-av" aria-hidden="true"><HubV5Avatar login={row.login} name={row.name} src={row.avatar} size={28} /></span>
                    <span className="hw-l1" aria-hidden="true">
                      <b>{row.name}</b>
                      <span className="hw-when">{wireWhen(row.at, nowMs)}</span>
                    </span>
                    <span className="hw-l2" aria-hidden="true">
                      {row.emote?.imageUrl ? <img className="hw-emo" src={emoteDisplaySrc(row.emote.imageUrl, 18)} alt="" width={18} height={18} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={hideBroken} /> : null}
                      <span className="hw-what"><b className="hw-x" data-hw-count={row.id}>{wireX(row.x)}</b> {wireWhat(row)}</span>
                      {add ? <>{SEP}<span className="hw-add">{add}</span></> : null}
                      {row.game ? <>{SEP}<span className="hw-game">{row.game}</span></> : null}
                    </span>
                    <span className="hw-ruler" aria-hidden="true"><i style={{ width: `${wireRuler(row.x)}%` }} /></span>
                    <span className="hv5-vh">{`${fresh.has(row.id) ? 'New. ' : ''}${wireAria(row, nowMs)}`}</span>
                  </button>
                </li>
              )
            })}
            {/* the day's moments with no ×: Top moments' words ("Busiest minute · 1,204 chat/min"), no ruler, never landed */}
            {older.map((row) => (
              <li key={row.id} className="hw-row hw-older" data-wire-id={row.id} data-type="older">
                <button
                  id={domId(row)}
                  className="hw-rowb"
                  type="button"
                  onPointerEnter={() => setHover(row)}
                  onFocus={() => setHover(row)}
                  onClick={() => lockRow(row)}
                >
                  <span className="hw-av" aria-hidden="true"><HubV5Avatar login={row.login} name={row.name} src={row.avatar} size={28} /></span>
                  <span className="hw-l1" aria-hidden="true">
                    <b>{row.name}</b>
                    <span className="hw-when">{wireWhen(row.at, nowMs)}</span>
                  </span>
                  <span className="hw-l2" aria-hidden="true">
                    <span className="hw-why">{row.why}</span>
                    {row.rate != null ? <>{SEP}<span className="hw-what"><b className="hw-rt">{formatHubInt(row.rate)}</b> {row.kind}/min</span></> : null}
                    {row.game ? <>{SEP}<span className="hw-game">{row.game}</span></> : null}
                  </span>
                  <span className="hv5-vh">{wireOlderAria(row, nowMs)}</span>
                </button>
              </li>
            ))}
          </ol>
          </>
        ) : (
          <p className="hw-empty">{none ? TOP_NONE : pickDown ? 'Can’t tell right now — chat counts didn’t load for many channels.' : wireEmpty(filter)}</p>
        )}
        <div className="hw-foot">
          <span data-hub-wire-count="">
            {/* No count while it loads, beside "Unavailable right now.", or where "Nothing yet" would hide unlisted rows */}
            {waiting || (none && !vis.length) || (olderHidden && !vis.length && !wirePicksLeft(rows, filter))
              ? ''
              : wireCount(vis.length, listed.length, filter, wirePicksLeft(rows, filter), older.length)}
          </span>
          <Link className="hv5-mo-all" to="/analytics/moments">All moments →</Link>
        </div>
      </aside>
    </div>
  )
}
