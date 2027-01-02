/**
 * The Hub's Live wire (VITE_PUBLIC_HUB_WIRE; Live wire 1, 1 Jan 2027): down the right and always in view from
 * 1320 px, right under the top below that. The channel furthest above its own usual chat leads with its live picture,
 * three more follow, then the latest spikes, newest first. hubV5WireModel says what is listed and when a spike is new.
 *
 * - Every row is a link: a channel to its stream page, a spike to its moment.
 * - New spikes slide in. While the pointer or the keyboard is in the wire, or its list is scrolled down, nothing
 *   moves: a button counts what came in and shows it.
 * - Pointing at a row outlines its bar on the graph, and a bar under the pointer lights its rows here
 *   (HubV5WireMarks). A new spike from 3× drops its emote onto the newest bar; one from 6× also shows a line over the
 *   plot for 8 s, which locks that bar.
 * - Transform and opacity only, nothing runs between polls, nothing moves under reduced motion or Still pictures.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FocusEvent, type PointerEvent, type SyntheticEvent, type UIEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { liveNowPreviewUrl } from '../../../../../../packages/analytics-console/src/components/analytics/LiveNowTile.tsx'
import { emoteDisplaySrc } from '../../../../lib/emoteAssetUrl'
import { getHubChartBridge, toggleHubBucket, wireBarFor } from '../../../../lib/hubBucketSelection'
import { useMatchMedia } from '../../../hooks/useMatchMedia'
import './hub-v5-wire.css'
import { HubV5Avatar } from './HubV5Avatar'
import { isFeed, TOP_NONE, type TopToday } from './HubV5TopMoments'
import { formatHubInt, hubSavedClock } from './hubV5Model'
import { provePicture, savesData } from './hubV5Pictures'
import { TOP_KEEP_MS } from './hubV5TopModel'
import type { WireMarkStore } from './HubV5WireMarks'
import {
  WIRE_ALL_PICKS,
  WIRE_BIG_MS,
  wireAgainst,
  wireAsOf,
  wireBigAria,
  wireClock,
  wireCountAt,
  wireFresh,
  wireLead,
  wireLeadEmotes,
  wireLevel,
  wireLoud,
  wireNew,
  wirePickAria,
  wirePicks,
  wireSaid,
  wireSpikeAria,
  wireSpikes,
  wireStale,
  wireUnseen,
  wireWhat,
  wireX,
  type WireEmote,
  type WireFilter,
  type WirePick,
  type WireSpike,
} from './hubV5WireModel'

/** Scrolled further than this, the list holds still. */
const SCROLL_HOLD_PX = 60
const SLIDE_MS = 520
const COUNT_MS = 600
const BIG_OUT_MS = 220
/** Twitch draws a new live picture about every 5 minutes. */
const PICTURE_MS = 5 * 60_000
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
const FILTERS: ReadonlyArray<{ key: WireFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'mom', label: 'Spikes' },
  { key: 'pick', label: 'Picking up' },
]
const NO_PICKS = 'Nothing is picking up right now.'
const PICKS_DOWN = 'Can’t tell right now — chat counts didn’t load for many channels.'
const PICKS_OLD = 'Can’t tell right now.'
const NO_SPIKES = 'No spikes yet today.'
const SEP = <span className="hv5-fd-sep" aria-hidden="true">·</span>
const NONE: ReadonlySet<string> = new Set()

const domId = (row: { id: string }) => `hw-${row.id.replace(/[^A-Za-z0-9_-]/g, '_')}`
/** An emote picture that failed to load takes no room. */
const hideBroken = (event: SyntheticEvent<HTMLImageElement>) => { event.currentTarget.hidden = true }

function Emote({ emote, px }: { emote: WireEmote; px: number }) {
  if (!emote.imageUrl) return null
  return <img className="hw-em" loading="lazy" src={emoteDisplaySrc(emote.imageUrl, px)} alt="" width={px} height={px} decoding="async" referrerPolicy="no-referrer" onError={hideBroken} />
}

/** Everything the wire lists, from one answer: what is kept while it holds still. */
interface WireView {
  picks: WirePick[]
  spikes: WireSpike[]
  /** What the spikes are from; null with no answer. */
  from: 'hub' | 'feed' | 'saved' | null
  asOf: number | null
  savedAt: number | null
  noPicks: string
}

const nothing = (view: WireView) => !view.picks.length && !view.spikes.length

/** The lead's live picture, once it is proven; null when there is none to show. */
function useLivePicture(login: string): string | null | undefined {
  const [src, setSrc] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let dead = false
    const read = () => {
      if (document.hidden) return
      const url = savesData() ? null : liveNowPreviewUrl(login, Date.now(), 640, 360)
      if (!url) setSrc(null)
      else void provePicture(url).then((ok) => { if (!dead) setSrc((prev) => (ok ? url : prev ?? null)) })
    }
    read()
    const timer = window.setInterval(read, PICTURE_MS)
    return () => {
      dead = true
      window.clearInterval(timer)
    }
  }, [login])
  return src
}

interface RowProps { lit: boolean; onHover: (at: number) => void }

const Lead = memo(function Lead({ pick, emotes, lit, onHover }: RowProps & { pick: WirePick; emotes: readonly WireEmote[] }) {
  const src = useLivePicture(pick.login)
  return (
    <li className={`hw-ld${lit ? ' hw-lit' : ''}`} data-wire-id={pick.id} data-type="pick">
      <Link id={domId(pick)} to={pick.href} onPointerEnter={() => onHover(pick.at)} onFocus={() => onHover(pick.at)}>
        {src === null ? null : (
          <span className="hw-pic" aria-hidden="true">
            {src ? <img src={src} alt="" width={640} height={360} decoding="async" crossOrigin="anonymous" referrerPolicy="no-referrer" /> : null}
          </span>
        )}
        <span className="hw-ld-bx" aria-hidden="true">
          <span className="hw-ld-h">
            <HubV5Avatar login={pick.login} name={pick.name} src={pick.avatar} size={44} />
            <span className="hw-tx"><b>{pick.name}</b>{pick.game ? <span>{pick.game}</span> : null}</span>
          </span>
          <strong className="hw-x">{wireX(pick.x)} <small>its usual chat</small></strong>
          <span className="hw-cm">{wireAgainst(pick)}</span>
          {emotes.length ? <span className="hw-es">{emotes.map((e) => <span key={e.name}><Emote emote={e} px={26} />{e.name}</span>)}</span> : null}
        </span>
        <span className="hv5-vh">{wirePickAria(pick)}</span>
      </Link>
    </li>
  )
})

const PickRow = memo(function PickRow({ pick, lit, onHover }: RowProps & { pick: WirePick }) {
  return (
    <li className={`hw-pk${lit ? ' hw-lit' : ''}`} data-wire-id={pick.id} data-type="pick">
      <Link id={domId(pick)} to={pick.href} onPointerEnter={() => onHover(pick.at)} onFocus={() => onHover(pick.at)}>
        <HubV5Avatar login={pick.login} name={pick.name} src={pick.avatar} size={44} />
        <span className="hw-tx" aria-hidden="true"><b>{pick.name}</b>{pick.game ? <span>{pick.game}</span> : null}</span>
        <span className="hw-q" aria-hidden="true"><strong className="hw-x">{wireX(pick.x)}</strong><span>{formatHubInt(Math.round(pick.now))} a minute</span></span>
        <span className="hv5-vh">{wirePickAria(pick)}</span>
      </Link>
    </li>
  )
})

const SpikeRow = memo(function SpikeRow({ row, fresh, lit, onHover }: RowProps & { row: WireSpike; fresh: boolean }) {
  const said = wireSaid(row)
  const loud = wireLoud(row)
  return (
    <li className={`hw-sp${loud ? ' hw-loud' : ''}${fresh ? ' hw-fresh' : ''}${lit ? ' hw-lit' : ''}`} data-wire-id={row.id} data-type="mom">
      <Link id={domId(row)} to={row.href} onPointerEnter={() => onHover(row.at)} onFocus={() => onHover(row.at)}>
        <time dateTime={new Date(row.at).toISOString()} aria-hidden="true">{wireClock(row.at)}</time>
        <HubV5Avatar login={row.login} name={row.name} src={row.avatar} size={44} />
        <span className="hw-tx" aria-hidden="true"><b>{row.name}</b><span><em>{said.n}</em> {said.what}</span></span>
        {loud ? (
          row.emotes.length ? <span className="hw-es" aria-hidden="true">{row.emotes.map((e) => <span key={e.name}><Emote emote={e} px={34} />{formatHubInt(e.count)}</span>)}</span> : null
        ) : row.emotes[0] ? <Emote emote={row.emotes[0]} px={38} /> : null}
        <span className="hv5-vh">{`${fresh ? 'New. ' : ''}${wireSpikeAria(row)}`}</span>
      </Link>
    </li>
  )
})

/** The 8 s line over the top of the plot, 20 px in: a click locks the spike's bar. */
function BigLine({ row, out, graph, onClick }: { row: WireSpike; out: boolean; graph: HTMLElement; onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const still = useMatchMedia('(prefers-reduced-motion: reduce)')
  const top = row.emotes[0]
  useLayoutEffect(() => {
    const el = ref.current
    const plot = getHubChartBridge()?.plotElement()
    if (!el || !plot) return
    const g = graph.getBoundingClientRect()
    const p = plot.getBoundingClientRect()
    el.style.top = `${Math.round(p.top - g.top)}px`
    el.style.left = `${Math.round(p.left - g.left + 20)}px`
    el.style.maxWidth = `${Math.max(160, Math.round(p.width - 40))}px`
  }, [graph])
  // its × counts up from 1× once
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[data-hw-count]')
    if (!el || still || typeof requestAnimationFrame !== 'function') return undefined
    const x = row.x ?? 1
    const t0 = performance.now()
    let frame = 0
    const step = (now: number) => {
      const q = Math.min(1, (now - t0) / COUNT_MS)
      el.textContent = wireX(wireCountAt(x, q))
      if (q < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      el.textContent = wireX(x)
    }
  }, [row, still])
  return (
    <button ref={ref} type="button" className={`hw-big${out ? ' hw-out' : ''}`} data-hub-wire-big="" onClick={onClick}>
      <span className="hw-big-tx" aria-hidden="true">
        {top ? <Emote emote={top} px={18} /> : null}
        <b>Big moment</b>{SEP}<b>{row.name}</b>{SEP}
        <span><b className="hw-x" data-hw-count="">{wireX(row.x ?? 1)}</b> {wireWhat(row)}</span>
        <span className="hw-opt">{SEP}{wireClock(row.at)}</span>
      </span>
      <span className="hv5-vh">{wireBigAria(row)}</span>
    </button>
  )
}

export interface HubV5WireProps {
  top: TopToday
  nowMs: number
  marks: WireMarkStore
  /** The activity graph's own element, which the 8 s line sits over. */
  graph: HTMLElement | null
}

export function HubV5Wire({ top, nowMs, marks, graph }: HubV5WireProps) {
  const { shown, up, upAsOf, upDown, avatars, latest } = top
  const upOld = upAsOf != null && nowMs - upAsOf > TOP_KEEP_MS
  const live = useMemo<WireView>(() => {
    const from = shown == null || shown.source === 'none' ? null : shown.source === 'saved' ? 'saved' : isFeed(shown) ? 'feed' : 'hub'
    return {
      picks: upOld ? [] : wirePicks(up.up, upAsOf),
      spikes: wireSpikes(latest ?? [], shown?.rows ?? [], avatars),
      from,
      asOf: wireAsOf(from ? shown!.asOf : null, upOld ? null : upAsOf),
      savedAt: from === 'saved' ? shown!.asOf : null,
      noPicks: upDown ? PICKS_DOWN : upOld || upAsOf == null ? PICKS_OLD : NO_PICKS,
    }
  }, [shown, up, upAsOf, upOld, upDown, avatars, latest])

  /* ---------- holding still ---------- */
  const [frozen, setFrozen] = useState<WireView | null>(null)
  const liveRef = useRef(live)
  liveRef.current = live
  const held = useRef({ hover: false, focus: false, scroll: false })
  const hold = useCallback((what: 'hover' | 'focus' | 'scroll', on: boolean) => {
    if (held.current[what] === on) return
    held.current[what] = on
    const any = held.current.hover || held.current.focus || held.current.scroll
    setFrozen((prev) => (any ? prev ?? liveRef.current : null))
  }, [])
  // a wire held before it had rows takes the first ones that come, then holds those
  if (frozen && nothing(frozen) && !nothing(live)) setFrozen(live)
  const view = frozen && !nothing(frozen) ? frozen : live
  const waiting = shown == null && nothing(view)
  const unavailable = shown?.source === 'none' && nothing(view)
  const unseen = view === live ? 0 : wireUnseen(view.spikes, live.spikes).length
  const bodyRef = useRef<HTMLDivElement>(null)
  // its bottom fades only while more of the list is below
  const [more, setMore] = useState(false)
  const measureMore = useCallback(() => {
    const body = bodyRef.current
    setMore(!!body && body.scrollHeight - body.scrollTop - body.clientHeight > 1)
  }, [])
  const still = useMatchMedia('(prefers-reduced-motion: reduce)')
  const stillRef = useRef(still)
  stillRef.current = still
  const showNew = () => {
    const body = bodyRef.current
    body?.scrollTo?.({ top: 0, behavior: still ? 'auto' : 'smooth' })
    body?.focus({ preventScroll: true })
    setFrozen(liveRef.current)
  }

  const [filter, setFilter] = useState<WireFilter>('all')
  const pick = (next: WireFilter) => {
    setFilter(next)
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }

  /* ---------- what is new ---------- */
  const [fresh, setFresh] = useState<ReadonlySet<string>>(NONE)
  const [big, setBig] = useState<{ row: WireSpike; key: number; out: boolean } | null>(null)
  const listRef = useRef<HTMLOListElement>(null)
  const seen = useRef<{ view: WireView; filter: WireFilter; tops: Map<string, number> } | null>(null)
  const seq = useRef(0)
  // a new row's tint and its mark on the graph last 8 s: one timer, nothing between polls
  const settle = useRef(0)
  useEffect(() => () => window.clearTimeout(settle.current), [])
  useLayoutEffect(() => {
    const list = listRef.current
    const items = list ? (Array.from(list.children) as HTMLElement[]) : []
    const tops = new Map(items.map((li) => [li.dataset.wireId ?? '', li.offsetTop - list!.offsetTop]))
    const was = seen.current
    seen.current = { view, filter, tops }
    if (!was || was.view === view) return
    // a first answer, a saved copy and the Moments list taking over from the hub's rows bring nothing new
    const came = view.from && view.from !== 'saved' && was.view.from === view.from ? wireNew(was.view.spikes, view.spikes, Date.now()) : []
    if (!came.length) return
    const ids = new Set(came.map((row) => row.id))
    const quiet = stillRef.current
    if (!quiet && was.filter === filter) {
      for (const li of items) {
        if (typeof li.animate !== 'function') continue
        const id = li.dataset.wireId ?? ''
        const from = was.tops.get(id)
        const now = tops.get(id)!
        if (ids.has(id)) li.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SLIDE_MS, easing: EASE })
        else if (from != null && from !== now) li.animate([{ transform: `translateY(${from - now}px)` }, { transform: 'none' }], { duration: SLIDE_MS, easing: EASE })
      }
    }
    seq.current += 1
    setFresh(ids)
    const lead = wireLead(came)
    if (lead) {
      marks.set({ ev: { key: seq.current, img: lead.emotes[0]?.imageUrl ?? null, animate: !quiet } })
      if (wireLevel(lead) === 'big') setBig({ row: lead, key: seq.current, out: false })
    }
    window.clearTimeout(settle.current)
    settle.current = window.setTimeout(() => {
      setFresh(NONE)
      marks.set({ ev: null })
    }, WIRE_BIG_MS)
  }, [view, filter, marks])

  // the line stays 8 s, then leaves (a short fade; at once under reduced motion)
  useEffect(() => {
    if (!big) return undefined
    const timer = window.setTimeout(() => {
      if (big.out || stillRef.current) setBig(null)
      else setBig({ ...big, out: true })
    }, big.out ? BIG_OUT_MS : WIRE_BIG_MS)
    return () => window.clearTimeout(timer)
  }, [big])

  // a ResizeObserver reads after layout; an effect on every render would force one
  useEffect(() => {
    const body = bodyRef.current
    if (!body || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measureMore)
    observer.observe(body)
    for (const child of Array.from(body.children)) observer.observe(child)
    return () => observer.disconnect()
  }, [measureMore, filter, waiting, unavailable])

  /* ---------- the graph ---------- */
  const onHover = useCallback((at: number) => marks.set({ hover: at }), [marks])
  const offHover = useCallback(() => marks.set({ hover: null }), [marks])
  const bar = useSyncExternalStore(marks.subscribe, () => marks.get().bar ?? null, () => null)
  const litSpike = (row: WireSpike) => bar != null && row.at >= bar.from && row.at < bar.to
  // leaving the page takes the marks off the graph
  useEffect(() => () => marks.set({ hover: null, ev: null, bar: null }), [marks])
  const lockBig = (row: WireSpike) => {
    setBig(null)
    const at = wireBarFor(row.at, false)
    if (at) toggleHubBucket({ ...at, source: 'latest', openerId: domId(row) })
  }

  /* ---------- the words ---------- */
  const line = waiting || unavailable ? null
    : view.savedAt != null ? `Saved ${hubSavedClock(view.savedAt, nowMs)}`
      : shown?.source === 'feed-old' || wireStale(view.asOf, nowMs) ? wireFresh(view.asOf, nowMs) : null
  const picks = filter === 'pick' ? view.picks : view.picks.slice(0, WIRE_ALL_PICKS)
  const first = picks[0]
  const leadEmotes = useMemo(() => (first ? wireLeadEmotes(first, view.spikes, first.at) : []), [first, view.spikes])

  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
    hold('focus', false)
    offHover()
  }
  const onFocus = (event: FocusEvent<HTMLElement>) => {
    // a click puts focus here too; only the keyboard's holds the list, or it would never move again
    if (event.target.matches(':focus-visible')) hold('focus', true)
  }
  const onScroll = (event: UIEvent<HTMLElement>) => {
    hold('scroll', event.currentTarget.scrollTop > SCROLL_HOLD_PX)
    measureMore()
  }
  const onPointer = (on: boolean) => (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'touch') hold('hover', on)
    if (!on) offHover()
  }

  return (
    <aside
      id="wire"
      className={`hw-wire${line ? ' hw-stale' : ''}`}
      aria-labelledby="hw-h"
      data-hub-wire=""
      data-filter={filter}
      onPointerEnter={onPointer(true)}
      onPointerLeave={onPointer(false)}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <div className="hw-head">
        <h2 id="hw-h">Live wire</h2>
        <div className="hv5-seg hw-seg" role="group" aria-label="What the live wire shows">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => pick(f.key)}>{f.label}</button>
          ))}
        </div>
      </div>
      {line ? <p className="hw-asof">{line}</p> : null}
      {/* on the first heading's line, over the list: the held rows stay where they are */}
      {unseen ? (
        <div className="hw-new-at">
          <button type="button" className="hw-new" data-hub-wire-new="" onClick={showNew}>{unseen === 1 ? '1 new spike' : `${unseen} new spikes`}</button>
        </div>
      ) : null}
      <div ref={bodyRef} className="hw-body" data-more={more ? '' : undefined} tabIndex={-1} onScroll={onScroll}>
        {waiting ? (
          <>
            <div className="hw-wait" aria-hidden="true"><i className="hw-wait-ld" />{Array.from({ length: 8 }, (_, i) => <i key={i} />)}</div>
            <p role="status" className="hv5-vh">Loading the live wire</p>
          </>
        ) : unavailable ? (
          <p className="hw-empty">{TOP_NONE}</p>
        ) : (
          <>
            {filter === 'mom' ? null : (
              <section className="hw-up" aria-labelledby="hw-up-h">
                <h3 id="hw-up-h">Picking up now</h3>
                {first ? (
                  <ol>
                    <Lead key={first.login} pick={first} emotes={leadEmotes} lit={bar?.newest === true} onHover={onHover} />
                    {picks.slice(1).map((p) => <PickRow key={p.id} pick={p} lit={bar?.newest === true} onHover={onHover} />)}
                  </ol>
                ) : <p className="hw-empty">{view.noPicks}</p>}
              </section>
            )}
            {filter === 'pick' ? null : (
              <section className="hw-mo" aria-labelledby="hw-mo-h">
                <h3 id="hw-mo-h">Latest spikes</h3>
                {view.spikes.length ? (
                  <ol ref={listRef} className="hw-list">
                    {view.spikes.map((row) => <SpikeRow key={row.id} row={row} fresh={fresh.has(row.id)} lit={litSpike(row)} onHover={onHover} />)}
                  </ol>
                ) : <p className="hw-empty">{NO_SPIKES}</p>}
                <Link className="hw-all" to="/analytics/moments">All moments</Link>
              </section>
            )}
          </>
        )}
      </div>
      {big && graph ? createPortal(<BigLine key={big.key} row={big.row} out={big.out} graph={graph} onClick={() => lockBig(big.row)} />, graph) : null}
    </aside>
  )
}
