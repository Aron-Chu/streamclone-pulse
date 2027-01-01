/**
 * The open Channels row (real products board C1, 29 Nov): that stream's last 30 minutes. A viewers line on its own
 * scale, chat and emote uses a minute on another, the Hub's colours. Hover, tap, or Left/Right on the focused chart
 * moves one minute cursor with its readout. Gaps stay gaps.
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { HubLiveChannel } from '../../../../lib/publicHub'
import { channelHref, formatHubInt } from './hubV5Model'
import {
  CHANNEL_MINUTES,
  busiestChat,
  channelMinuteLabel,
  channelMinuteTime,
  channelMinutesFresh,
  countScale,
  measuredRuns,
  viewerChange,
  viewerScale,
  type ChannelMinutes,
} from './hubV5ChannelMinutesModel'

export type ChannelMinutesState =
  | { status: 'loading' }
  | { status: 'ready'; minutes: ChannelMinutes; readAt: number }
  | { status: 'none' }
  | { status: 'error' }
  | { status: 'unmatched' }

const W = 600
const VH = 56
const KH = 64
const LAST = CHANNEL_MINUTES - 1
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
/** How often an open row asks whether its newest minute can still be called "now" (the minutes are read once). */
const RECHECK_MS = 15_000

const x = (i: number) => (i / LAST) * W
function pathOf(values: readonly (number | null)[], h: number, lo: number, hi: number): string {
  const y = (v: number) => h - ((v - lo) / (hi - lo)) * h
  // a lone measured minute is a dot (a round cap on a hair-length line)
  return measuredRuns(values).map((run) => run.length === 1
    ? `M${x(run[0]!.i).toFixed(1)},${y(run[0]!.v).toFixed(1)}h0.01`
    : run.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join('')).join('')
}
function areaOf(values: readonly (number | null)[], h: number, lo: number, hi: number): string {
  const y = (v: number) => h - ((v - lo) / (hi - lo)) * h
  return measuredRuns(values).filter((run) => run.length > 1).map((run) =>
    `${run.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join('')}L${x(run[run.length - 1]!.i).toFixed(1)},${h}L${x(run[0]!.i).toFixed(1)},${h}Z`).join('')
}
const top = (v: number, lo: number, hi: number) => `${((1 - (v - lo) / (hi - lo)) * 100).toFixed(1)}%`
const said = (v: number | null, unit: string) => (v == null ? `${unit} not measured` : `${formatHubInt(v)} ${unit}`)

function readout(minutes: ChannelMinutes, at: number, fresh: boolean): string {
  const s = minutes.slots[at]!
  return `${channelMinuteLabel(minutes, at, fresh)} · ${said(s.viewers, 'viewers')} · ${said(s.chat, 'chat/min')} · ${said(s.emotes, 'emotes/min')}`
}

export function HubV5ChannelMinutes({ id, channel, state, motion }: {
  id: string
  channel: HubLiveChannel
  state: ChannelMinutesState
  /** Motion allowed: the row grows open and its lines draw in. */
  motion: boolean
}) {
  const name = channel.displayName || channel.login
  const wrap = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const plot = useRef<HTMLDivElement>(null)
  const graph = useRef<HTMLDivElement>(null)
  const opened = useRef(0)
  const [at, setAt] = useState<number | null>(null)

  // Opening: the row grows from nothing and its words come in after (board C1, 480 ms).
  useLayoutEffect(() => {
    opened.current = performance.now()
    const el = wrap.current
    if (!motion || !el?.animate) return
    const h = el.offsetHeight
    el.animate([{ height: '0px', opacity: 0 }, { height: `${h}px`, opacity: 1 }], { duration: 480, easing: EASE })
    text.current?.animate?.([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 220, easing: EASE, fill: 'backwards' })
  }, [motion])

  // The minutes landing: the lines draw left to right, then the end dots pop (board C1).
  const ready = state.status === 'ready'
  useLayoutEffect(() => {
    const g = graph.current
    if (!ready || !motion || !g) return
    const lead = Math.max(0, 380 - (performance.now() - opened.current))
    g.querySelectorAll('svg').forEach((svg, i) => svg.animate?.([{ clipPath: 'inset(-4px 100% -4px -4px)' }, { clipPath: 'inset(-4px -4px -4px -4px)' }], { duration: 1000, delay: lead + i * 160, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'backwards' }))
    g.querySelectorAll('.hv5-cm-dot').forEach((dot, i) => dot.animate?.([{ opacity: 0, transform: 'scale(0)' }, { opacity: 1, transform: 'scale(1.5)', offset: 0.6 }, { opacity: 1, transform: 'none' }], { duration: 320, delay: lead + 920 + i * 90, easing: EASE, fill: 'backwards' }))
  }, [ready, motion])

  // The minutes are read once, so "now" is judged against the clock while the row stays open: after about two and a
  // half minutes the row names the latest minute's time instead (the review, 29 Nov).
  const [clock, setClock] = useState(() => Date.now())
  useEffect(() => {
    if (!ready) return
    setClock(Date.now())
    const t = setInterval(() => setClock(Date.now()), RECHECK_MS)
    return () => clearInterval(t)
  }, [ready])

  const minutes = state.status === 'ready' ? state.minutes : null
  const fresh = minutes && state.status === 'ready' ? channelMinutesFresh(minutes, state.readAt, Math.max(clock, state.readAt)) : true
  const latest = minutes ? channelMinuteTime(minutes, LAST) : null

  const indexAt = (clientX: number): number | null => {
    const r = plot.current?.getBoundingClientRect()
    if (!r || r.width <= 0 || !Number.isFinite(clientX)) return null
    return Math.round(Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * LAST)
  }
  const moveTo = (clientX: number) => {
    const i = indexAt(clientX)
    if (i != null) setAt(i)
  }
  const onMove = (event: PointerEvent<HTMLDivElement>) => { if (event.pointerType === 'mouse') moveTo(event.clientX) }
  // A tap (or a click) puts the cursor on that minute and keeps it there.
  const onDown = (event: PointerEvent<HTMLDivElement>) => moveTo(event.clientX)
  const onLeave = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && document.activeElement !== graph.current) setAt(null)
  }
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -LAST, End: LAST }[event.key]
    if (step == null) return
    event.preventDefault()
    setAt((now) => Math.min(LAST, Math.max(0, (now ?? LAST) + step)))
  }

  let body: ReactNode
  if (!minutes) {
    const words = state.status === 'loading' ? 'Loading the last 30 minutes…'
      : state.status === 'unmatched' ? 'This stream isn’t matched yet, so its minutes can’t be read.'
      : state.status === 'none' ? 'No minutes recorded for this stream yet.'
      : 'This stream’s minutes can’t be read right now.'
    body = <p className="hv5-cm-state" role="status" data-state={state.status}>{words}</p>
  } else {
    const views = minutes.slots.map((s) => s.viewers)
    const chats = minutes.slots.map((s) => s.chat)
    const emotes = minutes.slots.map((s) => s.emotes)
    const vs = viewerScale(views)
    const kHi = countScale(minutes)
    const end = minutes.slots[LAST]!
    const shown = at ?? null
    const rule = shown == null ? null : <i className="hv5-cm-rule" style={{ left: `${(shown / LAST) * 100}%` }} />
    const valueAt = shown ?? LAST
    body = (
      <div
        className="hv5-cm-gr"
        ref={graph}
        role="slider"
        tabIndex={0}
        aria-label={`${name}, the last 30 minutes, a minute at a time`}
        aria-valuemin={0}
        aria-valuemax={LAST}
        aria-valuenow={valueAt}
        aria-valuetext={readout(minutes, valueAt, fresh)}
        data-at={shown ?? undefined}
        onPointerMove={onMove}
        onPointerDown={onDown}
        onPointerLeave={onLeave}
        onKeyDown={onKey}
        onBlur={() => setAt(null)}
      >
        <p className="hv5-cm-read" aria-hidden="true">
          {shown == null ? <><span className="hv5-cm-hint-p">Point at the lines to read any minute</span><span className="hv5-cm-hint-t">Tap the lines to read a minute</span></> : readout(minutes, shown, fresh)}
        </p>
        <div className="hv5-cm-ch" aria-hidden="true">
          <span className="hv5-cm-l">Viewers</span>
          <div className="hv5-cm-pl" ref={plot}>
            {vs ? <svg viewBox={`0 0 ${W} ${VH}`} preserveAspectRatio="none">
              <path className="hv5-cm-ar" d={areaOf(views, VH, vs.lo, vs.hi)} />
              <path className="hv5-cm-ln vw" d={pathOf(views, VH, vs.lo, vs.hi)} />
            </svg> : <svg viewBox={`0 0 ${W} ${VH}`} preserveAspectRatio="none" />}
            {vs && end.viewers != null ? <i className="hv5-cm-dot vw" style={{ top: top(end.viewers, vs.lo, vs.hi) }} /> : null}
            {rule}
          </div>
        </div>
        <div className="hv5-cm-ch k" aria-hidden="true">
          <span className="hv5-cm-l"><i className="hv5-cm-sw ch" />Chat/min<i className="hv5-cm-sw em" />Emotes/min</span>
          <div className="hv5-cm-pl">
            <svg viewBox={`0 0 ${W} ${KH}`} preserveAspectRatio="none">
              <path className="hv5-cm-ln ch" d={pathOf(chats, KH, 0, kHi)} />
              <path className="hv5-cm-ln em" d={pathOf(emotes, KH, 0, kHi)} />
            </svg>
            {end.chat != null ? <i className="hv5-cm-dot ch" style={{ top: top(end.chat, 0, kHi) }} /> : null}
            {end.emotes != null ? <i className="hv5-cm-dot em" style={{ top: top(end.emotes, 0, kHi) }} /> : null}
            {rule}
          </div>
        </div>
        <p className="hv5-cm-ax" aria-hidden="true"><span>30 min {fresh ? 'ago' : 'before'}</span><span>{fresh ? 'now' : latest ?? 'latest minute'}</span></p>
      </div>
    )
  }

  // The words beside the chart: where viewers and chat are, from the same minutes.
  let lines: ReactNode = null
  if (minutes) {
    const v = viewerChange(minutes)
    const end = minutes.slots[LAST]!
    const busy = busiestChat(minutes)
    const ago = fresh ? 'ago' : 'before'
    const vWords = !v ? null : v.minutes === 0 ? 'one measured minute so far'
      : v.pct > 0 ? `up ${v.pct}% on ${v.minutes} minutes ${ago}` : v.pct < 0 ? `down ${-v.pct}% on ${v.minutes} minutes ${ago}` : `about where it was ${v.minutes} minutes ${ago}`
    const cWords = !busy ? null : busy.index === LAST ? 'the busiest minute in this window' : `busiest ${formatHubInt(busy.value)}/min, ${LAST - busy.index} min ${ago}`
    lines = <>
      {v ? <p>Viewers <b>{formatHubInt(v.now)}</b>, {vWords}.</p> : <p>Viewers weren’t sampled in these minutes.</p>}
      {end.chat != null ? <p>Latest minute{fresh ? '' : ` (${latest})`}: chat <b>{formatHubInt(end.chat)}/min</b>, emotes <b>{end.emotes != null ? `${formatHubInt(end.emotes)}/min` : 'not measured'}</b>{cWords ? `, ${cWords}` : ''}.</p>
        : <p>Chat wasn’t measured in the latest minute.</p>}
    </>
  }

  return (
    <div className="hv5-cm" id={id} ref={wrap} role="region" aria-label={`${name}, the last 30 minutes`}>
      <div className="hv5-cm-in">
        <div className="hv5-cm-tx" ref={text}>
          <p className="hv5-cm-k">Last 30 minutes{minutes && !fresh && latest ? <span className="hv5-cm-to"> · latest minute {latest}</span> : null}</p>
          {lines}
          <span className="hv5-cm-acts">
            <Link className="hv5-btn" to={channelHref(channel)}>Stream stats</Link>
            <a className="hv5-btn" href={`https://www.twitch.tv/${encodeURIComponent(channel.login)}`} target="_blank" rel="noopener noreferrer">Watch on Twitch <span aria-hidden="true">↗</span><span className="hv5-vh"> (opens in a new tab)</span></a>
          </span>
        </div>
        {body}
      </div>
    </div>
  )
}
