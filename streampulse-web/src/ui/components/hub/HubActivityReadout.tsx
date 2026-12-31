/**
 * The three numbers over the hub graph (L1, picked 30 Dec). Each one is a
 * switch: it puts its own bars on the graph. They read the bar under the
 * pointer or the keyboard cursor; at rest the locked bar, else the newest one
 * and how it compares with an hour ago. So no box has to cover the bars.
 *
 * Values are the served bucket totals over the bucket length (per minute) and
 * the max over the served points. Nothing here scores or estimates.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { SpBar, SpHoverStore } from '@streampulse/pulse-charts/spchart'
import { formatHubCardInt, hubCardClock, hubCardClockRange } from '../../../lib/hubBucketCardModel'
import { barViewerChannels, emotesLowerBoundIn, type HubActivitySpModel } from './hubActivitySpModel'
import { sampleMean, type HubBarKey } from './hubStack'

export interface HubReadoutPeak {
  value: string
  at: string
}

export interface HubReadoutView {
  mode: 'now' | 'hover' | 'lock'
  /** At rest "Now", "Saved" or how old the newest bar is; else the bar's time, in the few words a number has room for. */
  time: string
  /** At rest, the newest bar's time. */
  time2?: string
  chat: string
  chatPeak: HubReadoutPeak | null
  /** A dragged range's chat not read ("Not measured"), or read in part ("50% measured"). */
  chat2?: string
  emotes: string
  emotesPeak: HubReadoutPeak | null
  emotes2?: string
  viewers: string
  /** "N live channels" (≈ when it is a mean over several buckets), or ''. The channels the viewer figure adds
   *  up, not every live channel the hub tracks. */
  live: string
  viewers2: string
  /** How many channels the viewer figure adds up, and whether that is a mean over several buckets. */
  viewerChannels?: number | null
  viewerChannelsAbout?: boolean
  /** At rest, when the newest bar has no viewer count: the time of the older bar the figure is from. */
  viewersAt?: string
}

/** A leading "≥" when the figure is only a minimum (plan §1.5; the card's mark). */
const atLeast = (lowerBound: boolean, text: string) => (lowerBound && text !== '—' ? `≥${text}` : text)

const dateShort = (ms: number) => new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' })

const liveChannels = (live: number) => `live channel${live === 1 ? '' : 's'}`

function liveText(live: number, approximate: boolean): string {
  return `${approximate ? '≈' : ''}${formatHubCardInt(live)} ${liveChannels(live)}`
}

/** The locked bar [startMs, endMs) and the chart's bar for it (null over a gap, which the chart draws no bar for). */
export interface HubReadoutLock {
  startMs: number
  endMs: number
  bar: SpBar | null
  /** A dragged range, not one bar. */
  range?: boolean
}

const DAY_MS = 24 * 60 * 60_000

/** "3–6 AM"; "Dec 28, 3–6 AM" on a graph longer than a day; "Dec 26 to Dec 29" once it is a day or more. */
function spanWords(model: HubActivitySpModel, startMs: number, endMs: number): string {
  if (endMs - startMs >= DAY_MS) {
    const [from, to] = [dateShort(startMs), dateShort(endMs - 1)]
    return from === to ? from : `${from} to ${to}`
  }
  const clock = hubCardClockRange(startMs, endMs)
  return model.data.coverage.length * model.bucketMs > DAY_MS ? `${dateShort(startMs)}, ${clock}` : clock
}

function barView(model: HubActivitySpModel, bar: SpBar, mode: 'hover' | 'lock', range = false): HubReadoutView {
  const channels = barViewerChannels(model, bar.fromIndex, bar.toIndex)
  return {
    mode,
    time: spanWords(model, bar.startMs, bar.endMs),
    chat: formatHubCardInt(bar.chat),
    chatPeak: null,
    chat2: !bar.observed ? 'Not measured' : range && bar.partial ? `${Math.max(1, Math.floor((bar.observed / bar.expected) * 100))}% measured` : '',
    emotes: atLeast(emotesLowerBoundIn(model, bar.fromIndex, bar.toIndex), formatHubCardInt(bar.emotes)),
    emotesPeak: null,
    emotes2: bar.observed ? '' : 'Not measured',
    viewers: formatHubCardInt(bar.viewers),
    live: channels ? liveText(channels.live, channels.members > 1) : '',
    viewerChannels: channels?.live ?? null,
    viewerChannelsAbout: (channels?.members ?? 0) > 1,
    viewers2: bar.viewers == null ? (bar.observed ? 'Not a full sample' : 'Not measured') : '',
  }
}

/** A newest bar that ended longer ago than this is no longer "Now": the row says how old it is. */
const NOW_FOR_MS = 10 * 60_000

/** Viewers are read less often than chat, so the newest bar can be without a count: how far back one still stands for it. */
const VIEWERS_STAND_MINUTES = 30

/** The newest viewer count: the newest bar's own, else the last one of the half hour before it, with its time. */
function restViewers(model: HubActivitySpModel, latest: NonNullable<HubActivitySpModel['latest']>): { value: number | null; live: number | null; at?: string } {
  if (latest.viewers != null) return { value: latest.viewers, live: latest.live }
  for (let back = 1; back <= Math.floor(VIEWERS_STAND_MINUTES / model.bucketMinutes) && back <= latest.index; back += 1) {
    const value = Number(model.data.viewers[latest.index - back])
    if (Number.isFinite(value)) return { value, live: model.points[latest.index - back]?.viewerContributors ?? null, at: hubCardClock(latest.t - back * model.bucketMs) }
  }
  return { value: null, live: null }
}

/** "Now" for a bar that just ended, else its age: "25 min ago", "1h 25m ago". */
export function hubNewestBarWords(endMs: number, nowMs: number): string {
  if (!(nowMs - endMs > NOW_FOR_MS)) return 'Now'
  const minutes = Math.floor((nowMs - endMs) / 60_000)
  if (minutes < 60) return `${minutes} min ago`
  return minutes < 24 * 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m ago` : `${Math.floor(minutes / (24 * 60))}d ago`
}

/** The clock, read again every half minute, so a page whose reads have stopped still ages its newest bar. */
function useNowMs(): number {
  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return nowMs
}

/**
 * What the row shows over a bar, else at rest: the locked bar when there is one, else "Now" or the newest bar's age. `saved`: a saved copy is
 * on screen, so the rest time says "Saved", not "Now" (S1, 10-28). Hovering the locked bar keeps its mark.
 */
export function hubReadoutView(model: HubActivitySpModel, bar: SpBar | null, saved = false, locked: HubReadoutLock | null = null, nowMs = Date.now()): HubReadoutView | null {
  if (bar) return barView(model, bar, locked && bar.startMs === locked.startMs && bar.endMs === locked.endMs ? 'lock' : 'hover')
  if (locked?.bar) return barView(model, locked.bar, 'lock', locked.range)
  if (locked) {
    // A bar the chart did not measure: its time, never zeros.
    return {
      mode: 'lock',
      time: spanWords(model, locked.startMs, locked.endMs),
      chat: '—',
      chatPeak: null,
      emotes: '—',
      emotesPeak: null,
      viewers: '—',
      live: '',
      viewers2: 'Not measured',
    }
  }
  const latest = model.latest
  if (!latest) return null
  const peak = (p: { value: number; t: number; index: number } | null, lowerBound = false): HubReadoutPeak | null =>
    p ? { value: atLeast(lowerBound && model.emotesLowerBound[p.index] === 1, formatHubCardInt(p.value)), at: hubCardClock(p.t) } : null
  const pv = model.peakViewers
  const watching = restViewers(model, latest)
  return {
    mode: 'now',
    time: saved ? 'Saved' : hubNewestBarWords(latest.t + model.bucketMs, nowMs),
    time2: hubCardClockRange(latest.t, latest.t + model.bucketMs),
    chat: formatHubCardInt(latest.chat),
    chatPeak: peak(model.peakChat),
    emotes: atLeast(model.emotesLowerBound[latest.index] === 1, formatHubCardInt(latest.emotes)),
    emotesPeak: peak(model.peakEmotes, true),
    viewers: formatHubCardInt(watching.value),
    live: watching.live != null ? liveText(watching.live, false) : '',
    viewerChannels: watching.live,
    viewersAt: watching.at,
    viewers2: pv ? `peak ${formatHubCardInt(pv.value)} · ${hubCardClock(pv.t)}${pv.live != null ? ` · ${formatHubCardInt(pv.live)} ${liveChannels(pv.live)}` : ''}` : '',
  }
}

/**
 * The newest bar against the same bar an hour before it, in percent; null when either was not counted, or when Kick was
 * counted at only one of the two times (the change would be Kick starting or stopping, not chat). A 7-day bar is 42
 * minutes, so no bar sits an hour back.
 */
export function hubHourAgoPct(model: HubActivitySpModel, key: HubBarKey, kick: HubActivitySpModel | null = null): number | null {
  const latest = model.latest
  if (!latest || 60 % model.bucketMinutes) return null
  const back = latest.index - 60 / model.bucketMinutes
  if (kick && key !== 'viewers' && (kick.data.coverage[back] === 2) !== (kick.data.coverage[latest.index] === 2)) return null
  const was = Number(model.data[key]?.[back])
  const now = Number(latest[key] ?? NaN)
  return was > 0 && now >= 0 ? Math.round((now / was - 1) * 100) : null
}

function Change({ pct, than }: { pct: number; than: string }) {
  if (pct === 0) return <span className="hn-d">same as {than}</span>
  return (
    <span className={pct > 0 ? 'hn-d up' : 'hn-d'}>
      <span aria-hidden="true">{pct > 0 ? '▲' : '▼'} </span>
      <span className="hv5-vh">{pct > 0 ? 'up ' : 'down '}</span>
      {Math.abs(pct)}% vs {than}
    </span>
  )
}

/** "in 41 channels", "in about 41 channels" over several buckets; '' when the server did not say. */
function inChannels(view: HubReadoutView): string {
  const n = view.viewerChannels
  return n ? `in ${view.viewerChannelsAbout ? 'about ' : ''}${formatHubCardInt(n)} channel${n === 1 ? '' : 's'}` : ''
}

const NAMES: Record<HubBarKey, string> = { chat: 'Chat a minute', emotes: 'Emotes a minute', viewers: 'Watching' }
const KEYS: readonly HubBarKey[] = ['chat', 'emotes', 'viewers']

export interface HubActivityReadoutProps {
  /** The shown sites added up. */
  model: HubActivitySpModel
  /** Kick's own counts, while they are part of `model`. */
  kick?: HubActivitySpModel | null
  hover: SpHoverStore
  /** What the bars show. */
  bars: HubBarKey
  onBars?: (key: HubBarKey) => void
  /** Kick sends no viewers, so its graph alone has no Watching bars. */
  noViewers?: boolean
  /** The usual figure for the bars' measure a sample, when the server sends it and the line shows it. */
  usual?: ArrayLike<number> | null
  /** A saved copy is on screen: the rest time reads "Saved". */
  saved?: boolean
  /** The locked bar, which the numbers hold at rest (R1). */
  locked?: HubReadoutLock | null
  /** Drops a dragged range; Clear shows while one is held (a locked bar has the bar lock's own). */
  onClearRange?: () => void
}

const noHit = () => null

export function HubActivityReadout({ model, kick = null, hover, bars, onBars, noViewers = false, usual = null, saved = false, locked = null, onClearRange }: HubActivityReadoutProps) {
  const hit = useSyncExternalStore(hover.subscribe, hover.get, noHit)
  const nowMs = useNowMs()
  const view = hubReadoutView(model, hit?.bar ?? null, saved, locked, nowMs)
  if (!view) return <div className="hub-nums" data-hub-readout="" aria-hidden="true" />
  const bar = hit?.bar ?? locked?.bar ?? null
  const from = bar?.fromIndex ?? model.latest?.index ?? 0
  const to = bar?.toIndex ?? from + 1
  const kickMissing = kick != null && !Number.isFinite(sampleMean(kick.data.chat, kick.data.coverage, from, to))
  const figures: Record<HubBarKey, string> = { chat: view.chat, emotes: view.emotes, viewers: view.viewers }
  /** "19% above usual" for the bars' own measure while the usual line is up, else ''. */
  const againstUsual = (key: HubBarKey): string => {
    if (key !== bars || !usual) return ''
    const was = sampleMean(usual, model.data.coverage, from, to)
    const now = key === 'chat' ? bar?.chat ?? model.latest?.chat : key === 'emotes' ? bar?.emotes ?? model.latest?.emotes : bar?.viewers ?? model.latest?.viewers
    if (!(was > 0) || now == null) return ''
    const pct = Math.round((now / was - 1) * 100)
    return pct === 0 ? 'as usual' : `${Math.abs(pct)}% ${pct > 0 ? 'above' : 'below'} usual`
  }
  const under = (key: HubBarKey) => {
    if (key === 'viewers' && noViewers) return 'Twitch only'
    // A saved or late copy says when it is from before it compares anything.
    const old = view.mode === 'now' && view.time !== 'Now'
    const against = old ? '' : againstUsual(key)
    // Watching adds up a few dozen channels, not every live one, so it says how many over any bar and at any age.
    // The other two numbers carry the bar's time; a count read earlier than their bar gives its own.
    const channels = key === 'viewers' && view.viewers !== '—' ? inChannels(view) : ''
    if (channels) {
      const more = view.viewersAt ?? against
      return more ? <>{channels}<span className="hn-c">, </span><span className="hn-more">{more}</span></> : channels
    }
    if (against) return against
    if (view.mode === 'now') {
      if (old) return saved ? `saved, ${view.time2}` : view.time
      if (key === 'viewers' && view.viewersAt) return `at ${view.viewersAt}`
      const pct = hubHourAgoPct(model, key, kick)
      const peak = key === 'chat' ? view.chatPeak : key === 'emotes' ? view.emotesPeak : null
      return pct != null ? <Change pct={pct} than="an hour ago" /> : peak ? `peak ${peak.value}, ${peak.at}` : view.time2
    }
    const note = key === 'chat' ? view.chat2 : key === 'emotes' ? view.emotes2 : view.viewers2
    return note || view.time
  }
  // The lock's own status line says each lock and step, so the row stays quiet while it holds the locked bar. An
  // age that ticks up is not news either.
  return (
    <div
      className="hub-nums"
      role="group"
      aria-label="What the bars show"
      data-hub-readout=""
      data-hub-readout-mode={view.mode}
    >
      {KEYS.map((key) => {
        const off = key === 'viewers' && noViewers
        return (
          <button key={key} type="button" className="hub-num" data-k={key} aria-pressed={bars === key} disabled={off} onClick={() => onBars?.(key)}>
            <span className="hn-n">{NAMES[key]}</span>
            <span className="hn-v" title={key === 'viewers' && view.live ? `Across ${view.live}` : undefined}>{off ? '—' : figures[key]}</span>
            <span className="hn-s">{under(key)}</span>
          </button>
        )
      })}
      {kickMissing && view.mode !== 'now' ? <p className="hub-nums-note">Kick was not counted here</p> : null}
      <p className="hv5-vh" aria-live={view.mode === 'hover' && hit?.source === 'keyboard' ? 'polite' : 'off'} aria-atomic="true">
        {view.mode === 'hover' ? `${view.time}: ${view.chat} chat a minute, ${view.emotes} emotes a minute, ${[view.viewers, 'watching', inChannels(view)].filter(Boolean).join(' ')}${kickMissing ? ', Kick not counted' : ''}` : ''}
      </p>
      {locked?.range && onClearRange ? (
        <button type="button" className="hub-nums-clear" title="Clear the picked time (Esc)" data-hub-readout-clear="" onClick={onClearRange}>Clear</button>
      ) : null}
    </div>
  )
}
