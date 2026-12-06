import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { trendArrowGlyph, type LiveHeatPoint } from '@streampulse/pulse-core'
import { subscribeChatSeconds } from '../../content/chatSpeed.ts'
import { useVodPlayhead, vodPlayheadOffset } from '../../hooks/useVodPlayhead.ts'
import type { PulsePayload } from '../../shared/messages.ts'
import type { StreamersProps, StreamersView } from '../../shared/streamersContract.ts'
import { getPanelTop, normalizePanelTop, PANEL_TOP_KEY, setPanelTop } from '../../shared/storage.ts'
import { TOP_SMALL, TOP_WIDE, type PanelTop, type TopSlotProps, type TopViewers, type TopWidget } from '../../shared/topSlotContract.ts'
import { ChoicePicker } from '../ChoicePicker.tsx'
import { resolveGameArtCandidates } from '../gameArt.ts'
import { hostedChunkLoader } from '../hostedChunk.ts'
import { LiveMetricIcon } from '../liveMetricIcons.tsx'
import { BookmarkGlyph, useMomentBookmarks } from '../momentBookmarks.tsx'
import { useReducedMotion } from '../motion/useReducedMotion.ts'
import { spikeLead } from '../useChatSpeed.ts'
import { createTube, stillFrame, type Tube, type TubeEmote, type TubeStill } from './emoteTube.ts'
import {
  ago, chatLine, emoteRows, isWide, lastFinished, latestSpike, minuteAt, minuteRate, minutesOf, finished, peakIn, pickTop,
  streamClock, streamLength, streamSeconds, viewersOf, windowRows,
} from './topSlotModel.ts'

const HOLD_MS = 450
const SLOP_PX = 6
const NAMES: Record<TopWidget, string> = {
  tube: 'Emote tube', top: 'Top emotes', sofar: 'Emotes so far', line: 'Chat line', spike: 'Latest spike', game: 'Now playing', games: 'Games so far', streamers: 'Your streamers',
  viewers: 'Viewers', vchange: 'Viewer change', peakv: 'Peak viewers', pace: 'Chat pace', chatnow: 'Chat right now', emin: 'Emotes a minute',
  topnow: 'Top emote now', spikes: 'Spikes so far', clock: 'Stream clock', saves: 'Your saves',
}
/** The widgets that read this computer's chat a second at a time (the tube reads its own). */
const CHAT_WIDGETS: readonly TopWidget[] = ['chatnow', 'topnow']
const MOTION = [{ value: 'moving', label: 'Moving' }, { value: 'still', label: 'Still' }] as const
const SIZES = [{ value: 'wide', label: 'Wide' }, { value: 'small', label: 'Small' }] as const
const WAIT = 'Waiting for the first minute'

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const count = (n: number): string => (n >= 10_000 ? compact.format(n) : n.toLocaleString('en-US'))
const clockTime = (ms: number): string => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

let known: PanelTop | undefined

/** The top's pick, kept on this computer; another tab's change reaches this panel too. */
function usePanelTop(): [PanelTop, (next: PanelTop) => void] {
  const [top, setTop] = useState(() => known ?? normalizePanelTop(null))
  useEffect(() => {
    let live = true
    getPanelTop().then(next => { if (live) setTop(known = next) }, () => undefined)
    const changed = globalThis.chrome?.storage?.onChanged
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
      if (area === 'local' && changes[PANEL_TOP_KEY]) setTop(known = normalizePanelTop(changes[PANEL_TOP_KEY].newValue))
    }
    changed?.addListener?.(listener)
    return () => {
      live = false
      changed?.removeListener?.(listener)
    }
  }, [])
  return [top, next => {
    setTop(known = next)
    void setPanelTop(next).catch(() => undefined)
  }]
}

/** The time now, a fresh value each minute while a widget that shows it is on screen. */
function useMinute(on: boolean): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!on) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [on])
  return now
}

export type ChatNow = { perMinute?: number; rows: TubeEmote[]; gone: boolean }

/**
 * This computer's chat for Chat right now and Top emote now, while one is on
 * screen: redrawn at most every 5 s. `gone`: chat's list was not read for 3 s,
 * so chat is hidden or popped out.
 */
function useChatNow(chat: string | undefined, on: boolean): ChatNow {
  const [state, setState] = useState<ChatNow>({ rows: [], gone: false })
  useEffect(() => {
    if (!on || !chat) return
    let drawn = 0
    let gone = 0
    let recent: { at: number; emotes: TubeEmote[] }[] = []
    setState({ rows: [], gone: false })
    const arm = (): void => {
      clearTimeout(gone)
      gone = window.setTimeout(() => {
        if (document.hidden) return
        drawn = 0
        setState({ rows: [], gone: true })
      }, 3000)
    }
    arm()
    document.addEventListener('visibilitychange', arm)
    const off = subscribeChatSeconds(chat, second => {
      arm()
      const at = Date.now()
      recent = [...recent.filter(s => at - s.at <= 30_000), { at, emotes: second.emotes.filter(emote => emote.src) }]
      if (at - drawn < 5000) return
      drawn = at
      setState({ perMinute: second.perMinute, rows: windowRows(recent, at), gone: false })
    })
    return () => {
      off()
      clearTimeout(gone)
      document.removeEventListener('visibilitychange', arm)
    }
  }, [chat, on])
  return chat ? state : { rows: [], gone: true }
}

/**
 * One still frame of an emote; with `play`, chat's own picture plays over it in the still frame's box
 * (a still frame under reduced motion), arriving with a fade and a small rise. The box keeps the still
 * frame's size, so a picture that will not load leaves it blank, never a broken-picture mark.
 */
function EmoteStill({ emote, size, title, play }: { emote: TubeEmote; size: number; title?: string; play?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const moving = !useReducedMotion() && play && emote.src
  useEffect(() => {
    const box = ref.current
    if (!box || !emote.src) return
    box.replaceChildren(stillFrame(emote.src, size, emote.name))
    return () => box.replaceChildren()
  }, [emote.src, size])
  return <span ref={ref} className={moving ? 'pulse-top-emote pulse-animate-in' : 'pulse-top-emote'} style={{ height: size, backgroundImage: moving ? `url(${moving})` : undefined }} title={title} role={title ? 'img' : undefined} aria-label={title} />
}

/**
 * Top emote now's name, left out on screen when it would cut the count beside it, as the spike's is
 * (the picture before it carries the full name). Checked when the name or that count changes, when
 * the half resizes and when the picture before it loads and widens.
 */
function FitName({ name, tail }: { name: string; tail: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const fit = (): void => {
    const el = ref.current
    if (!el) return
    el.hidden = false
    el.hidden = el.scrollWidth > el.clientWidth + 1
  }
  // Not on every draw: showing it and reading its width forces a layout. A wider
  // count narrows the name; other size changes come through the ResizeObserver below.
  useLayoutEffect(fit, [name, tail])
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(fit)
    const el = ref.current!
    watch.observe(el.parentElement!)
    watch.observe(el.previousElementSibling!)
    return () => watch.disconnect()
  }, [])
  return <span ref={ref} className="pulse-top-big pulse-top-name pulse-animate-in">{name}</span>
}

function ClockGlyph() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <circle cx="8" cy="8" r="5.75" /><path d="M8 5v3.2l2 1.3" />
    </svg>
  )
}

/** A one-stroke glyph: `peak` (viewers' highest) or `spike` (the chart's spikes). */
function Glyph({ kind }: { kind: 'peak' | 'spike' }) {
  return (
    <svg className="pulse-top-glyph" data-kind={kind} viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={kind === 'peak' ? 'M1.5 11.5 5 6l2.5 3 5-6.5M9.5 2.5h3v3' : 'M1.5 10H4l2-6.5 2 8.5 1.6-4.5 1 2.5h1.9'} />
    </svg>
  )
}

/** The Chat line: a still line of chat a minute, with a gap for each minute not recorded. */
function Spark({ line }: { line: (number | null)[] }) {
  const counts = line.filter((n): n is number => n != null)
  const low = Math.min(...counts)
  const span = Math.max(...counts) - low || 1
  const y = (n: number): string => (19 - ((n - low) / span) * 16).toFixed(1)
  let path = ''
  line.forEach((n, i) => {
    if (n == null) return
    const x = ((i / (line.length - 1)) * 100).toFixed(1)
    path += line[i - 1] == null ? `M${x} ${y(n)}h0` : `L${x} ${y(n)}`
  })
  return (
    <svg className="pulse-top-spark" viewBox="0 0 100 22" preserveAspectRatio="none" aria-hidden="true">
      <path d={path} /><path className="pulse-top-dot" d={`M100 ${y(counts[counts.length - 1])}h0`} />
    </svg>
  )
}

export type Faces = {
  payload: PulsePayload
  backendUrl: string
  now: number
  saves: { count: number; open?: () => void }
  spikes: readonly LiveHeatPoint[]
  onJump?: (point: LiveHeatPoint) => unknown
  chat: ChatNow
  /** In edit mode the top is one target: its links don't act. */
  editing: boolean
  still: boolean
  /** Right now's viewer figures (unset: none yet). */
  viewers?: TopViewers
}
/** A widget's face in the top, and the two lines of its gallery tile. */
type Face = { top: ReactNode; l1: ReactNode; l2: ReactNode }

/** Up to this many letters the lead emote's name keeps "led" (measured in Inter, Twitch's font, at 340 px: with a two-digit hour "led" fits beside most two-letter names). */
const LED_MAX = 2
/**
 * Past this many letters the name is left out (the picture on the left still shows it). Measured in Inter at
 * 340 px: most four-letter names, such as KEKW, fit beside "· 59m ago"; a wide one such as WWWW shrinks with "…".
 */
const NAME_MAX = 4
/**
 * "EZ led · 23m ago", "KEKW · 23m ago", or just "23m ago" for a longer
 * name (its full name in the picture's title and label). The age is never cut.
 */
const spikeNote = (lead: TubeEmote | undefined, age: string | false): ReactNode => {
  const named = !!lead && lead.name.length <= NAME_MAX
  const led = named && lead.name.length <= LED_MAX
  const rest = [led ? 'led' : '', age].filter(Boolean).join(' · ')
  return (
    <span className="pulse-top-note">
      {named ? <span className="pulse-top-fix">{lead.name}</span> : null}
      {rest ? <span className="pulse-top-rest">{named ? (led ? ` ${rest}` : ` · ${rest}`) : rest}</span> : null}
    </span>
  )
}
/** Right now's 5-minute change as it writes it. */
const signed = (n: number): string => (n ? `${n > 0 ? '+' : '-'}${Math.abs(n).toLocaleString('en-US')}` : '0')

const mut = (text: ReactNode, end?: boolean) => <span className={end ? 'pulse-top-mut pulse-top-end' : 'pulse-top-mut'}>{text}</span>
const big = (text: ReactNode) => <span className="pulse-top-big">{text}</span>
const pairs = (rows: TubeEmote[], size: number, format = count) =>
  rows.map(row => <span key={row.name} className="pulse-top-pair" title={row.name}><EmoteStill emote={row} size={size} /><b>{format(row.n)}</b></span>)
/** A small widget: icon and figure, then what the figure is; its tile shows the icon and figure over `l2`. */
const small = (icon: ReactNode, value: ReactNode, note: ReactNode, l2: string, trend?: ReactNode): Face =>
  ({ top: <>{icon}{big(value)}{note}{trend}</>, l1: <>{icon}{value}{trend}</>, l2 })
const empty = (top: ReactNode, l2: string): Face => ({ top, l1: '—', l2 })
const arrow = (trend: 'up' | 'down' | 'stable') =>
  trend !== 'stable' ? <span className="pulse-top-trend" data-trend={trend} aria-label={trend === 'up' ? 'rising' : 'falling'}>{trendArrowGlyph(trend)}</span> : null
/** A link in the top; in edit mode it only looks like one, so a tap reaches the top. */
const link = (text: string, act: (() => unknown) | undefined, editing: boolean, label?: string, end?: boolean) => {
  const className = end ? 'pulse-top-link pulse-top-end' : 'pulse-top-link'
  return act && !editing
    ? <button type="button" className={className} aria-label={label} onClick={() => void act()}>{text}</button>
    : <span className={className}>{text}</span>
}

/** What each widget shows, from the panel's own figures (the board's table names each source). */
export function face(id: TopWidget, x: Faces): Face {
  const { payload, backendUrl, now } = x
  const since = streamSeconds(payload.startedAt, now)
  const minute = lastFinished(payload)
  const minuteEnd = (offset: number): number => Date.parse(payload.startedAt ?? '') + (offset + 60) * 1000
  const emotes = emoteRows(minute?.topEmotes, backendUrl).filter(row => row.src)
  const at = minute ? `Last min · ${streamClock(minute.offsetSeconds)}` : WAIT
  /** How old Right now's count is: the live snapshot's age, or the end of the last minute with viewers. */
  const viewerAge = (v: TopViewers): string => {
    if (v.ageSeconds != null) return ago(v.ageSeconds)
    if (v.state === 'unknown') return 'age unknown'
    const seen = minutesOf(payload).filter(r => finished(r) && viewersOf(r) != null).pop()
    return seen ? ago((now - minuteEnd(seen.offsetSeconds)) / 1000) : ''
  }
  /** A stale count's age, from the live snapshot's freshness, as Right now writes it after "Last known N". */
  const staleAge = (v: TopViewers): string => (v.ageSeconds != null ? ago(v.ageSeconds) : '')
  switch (id) {
    case 'tube':
      return emotes.length
        ? { top: null, l1: emotes.slice(0, 4).map(row => <EmoteStill key={row.name} emote={row} size={16} />), l2: x.chat.gone ? 'Chat hidden' : x.still ? 'Still · last minute' : 'Moves with chat' }
        : empty(null, WAIT)
    case 'top':
      return { top: <>{pairs(emotes.slice(0, 3), 20)}{mut(at, true)}</>, l1: emotes.length ? pairs(emotes.slice(0, 2), 16) : '—', l2: at }
    case 'sofar': {
      const rows = emoteRows(payload.topEmotes, backendUrl).filter(row => row.src)
      return rows.length
        ? { top: <>{pairs(rows.slice(0, 3), 20, compact.format)}{mut('This stream', true)}</>, l1: pairs(rows.slice(0, 2), 16, compact.format), l2: 'This stream so far' }
        : empty(mut('No emotes counted yet'), 'No emotes counted yet')
    }
    case 'line': {
      const line = chatLine(payload)
      if (!line.length) return empty(<><LiveMetricIcon kind="chat" />{mut('Waiting for the first minutes')}</>, 'Waiting for the first minutes')
      const last = line[line.length - 1]!
      const when = streamClock(minute!.offsetSeconds)
      return { top: <><LiveMetricIcon kind="chat" /><Spark line={line} />{big(count(last))}{mut(`/min · ${when}`)}</>, l1: <Spark line={line} />, l2: `${count(last)}/min at ${when}` }
    }
    case 'spike': {
      const point = latestSpike(x.spikes)
      if (!point) return empty(<><Glyph kind="spike" />{mut('No spikes yet this stream')}</>, 'No spikes yet')
      const lead = emoteRows(point.topEmotes, backendUrl)[0]
      const start = Date.parse(payload.startedAt ?? '')
      const age = Number.isFinite(start) && ago((now - start) / 1000 - point.offsetSeconds)
      const note = spikeNote(lead, age)
      const name = `Spike at ${streamClock(point.offsetSeconds)}`
      const led = lead ? `, ${lead.name} led` : ''
      return {
        top: <>{lead?.src ? <EmoteStill emote={lead} size={24} title={lead.name} /> : <Glyph kind="spike" />}<span className="pulse-top-big pulse-top-name pulse-top-fix">{name}</span>{note}{link('Jump ›', x.onJump && (() => x.onJump!(point)), x.editing, `Jump to the ${name.toLowerCase()}${led}`, true)}</>,
        l1: <>{lead?.src ? <EmoteStill emote={lead} size={16} title={lead.name} /> : null}<span className="pulse-top-nm">{name}</span></>,
        l2: note,
      }
    }
    case 'game': {
      const games = payload.games ?? []
      const game = games[games.length - 1]
      const art = game ? resolveGameArtCandidates(game.boxArtUrl, game.categoryId)[0] : undefined
      const on = game && since != null ? streamLength(since - game.offsetSeconds) : ''
      const name = game?.gameName ?? payload.category ?? 'No category yet'
      return {
        top: <>{art ? <img className="pulse-top-art" src={art} alt="" /> : null}<span className="pulse-top-big pulse-top-name">{name}</span>{on ? mut(on, true) : null}</>,
        l1: <span className="pulse-top-nm">{name}</span>,
        l2: on ? `${on} on it` : game ? 'Now' : 'Category',
      }
    }
    case 'games': {
      const games = payload.games ?? []
      if (!games.length) return empty(mut('No games yet'), 'No games yet')
      const shown = games.slice(-4)
      const label = `${games.length} ${games.length === 1 ? 'game' : 'games'}`
      const art = (i: number) => {
        const game = shown[i]
        const src = resolveGameArtCandidates(game.boxArtUrl, game.categoryId)[0]
        return src ? <img className="pulse-top-art" src={src} alt="" /> : null
      }
      const length = (i: number) => streamLength(i === shown.length - 1 && since != null ? since - shown[i].offsetSeconds : shown[i].durationSeconds)
      return {
        top: <>
          {games.length > 4 ? mut(`+${games.length - 4}`) : null}
          {shown.map((game, i) => <span key={i} className="pulse-top-gm" title={`${game.gameName} · ${length(i)}`}>{art(i)}{length(i)}</span>)}
          {mut(label, true)}
        </>,
        l1: shown.map((_, i) => <span key={i}>{art(i)}</span>),
        l2: since != null ? `${label} · ${streamLength(since)}` : label,
      }
    }
    // Viewers and Viewer change: Right now's own figures (x.viewers), so the panel never shows two counts.
    case 'viewers': {
      const v = x.viewers
      const icon = <LiveMetricIcon kind="viewers" />
      if (v?.count == null) {
        if (v?.lastKnown == null) return small(icon, '—', mut('no count yet'), 'No count yet')
        // Right now's "Last known N · 10m ago". In a 340 px half "last" takes the icon's place (the tile keeps it).
        const age = staleAge(v)
        const last = count(v.lastKnown)
        return { top: <>{mut('last')}{big(last)}{age ? mut(age) : null}</>, l1: <>{icon}{last}</>, l2: [`Last ${last}`, age].filter(Boolean).join(' · ') }
      }
      const age = viewerAge(v)
      // "age unknown" fits beside the count only without the icon, which the tile keeps.
      return v.ageSeconds == null && v.state === 'unknown'
        ? { top: <>{big(count(v.count))}{mut(age)}</>, l1: <>{icon}{count(v.count)}</>, l2: 'Age unknown' }
        : small(icon, count(v.count), mut(age), age || 'Right now')
    }
    case 'vchange': {
      const v = x.viewers
      // There was a count, but it is old: say so, as Right now's "Last known" does.
      if (v?.state === 'stale') return small(<LiveMetricIcon kind="viewers" />, '—', mut(v.lastKnown != null ? `last ${count(v.lastKnown)}` : 'count is old'), 'Count is old')
      if (v?.count == null || v.delta5m == null) {
        const early = v?.count != null && v.state === 'fresh' && minutesOf(payload).filter(r => finished(r) && viewersOf(r) != null).length <= 5
        const why = v?.count == null ? ['no count yet', 'No count yet'] : early ? ['needs 5 min', 'Needs 5 minutes'] : ['5m', 'Over 5 min']
        return small(<LiveMetricIcon kind="viewers" />, '—', mut(why[0]), why[1])
      }
      const value = signed(v.delta5m)
      const age = viewerAge(v)
      return { top: <>{big(value)}{mut(age ? `5m · ${age}` : '5m')}</>, l1: <><LiveMetricIcon kind="viewers" />{value}</>, l2: age ? `Over 5 min · ${age}` : 'Over 5 min' }
    }
    case 'peakv': {
      const peak = payload.peakViewers ?? 0
      if (peak > 0) return small(<Glyph kind="peak" />, count(peak), mut('peak'), 'This stream')
      // No peak from the server yet: the highest count among the minutes recorded.
      const recorded = Math.max(0, ...minutesOf(payload).filter(finished).map(r => viewersOf(r) ?? 0))
      return recorded > 0
        ? small(<Glyph kind="peak" />, count(recorded), mut('peak'), 'Recorded minutes')
        : small(<Glyph kind="peak" />, '—', mut('no count yet'), 'No count yet')
    }
    case 'pace':
    case 'emin': {
      const rate = minuteRate(payload, id === 'pace' ? 'chatCount' : 'totalEmoteCount')
      return small(<LiveMetricIcon kind={id === 'pace' ? 'chat' : 'emotes'} />, rate.n == null ? '—' : count(rate.n), mut('/min'), 'Last minute', arrow(rate.trend))
    }
    case 'chatnow':
      return x.chat.gone
        ? small(<LiveMetricIcon kind="chat" />, '—', mut('chat hidden'), 'Needs chat showing')
        : x.chat.perMinute == null
          ? small(<LiveMetricIcon kind="chat" />, '—', mut('collecting'), 'Collecting')
          : small(<LiveMetricIcon kind="chat" />, count(x.chat.perMinute), mut('/min now'), 'From chat on screen')
    case 'topnow': {
      const now30 = x.chat.gone ? undefined : x.chat.rows[0]
      const row = now30 ?? emotes[0]
      if (!row) return empty(mut(WAIT), 'Waiting')
      const tail = now30 ? `${row.n} in 30 s` : 'last minute'
      return {
        // A new top emote arrives (picture and name); a new count fades over the old one.
        top: <><EmoteStill key={row.name} emote={row} size={20} title={row.name} play /><FitName key={`n${row.name}`} name={row.name} tail={tail} />
          <span key={`c${row.n}`} className="pulse-top-mut pulse-top-swap">{tail}</span></>,
        l1: <><EmoteStill emote={row} size={16} /><span className="pulse-top-nm">{row.name}</span></>,
        l2: now30 ? `${row.n} in the last 30 s` : x.chat.gone ? 'Chat hidden' : 'Last minute',
      }
    }
    case 'spikes': {
      const n = x.spikes.length
      return small(<Glyph kind="spike" />, n, mut(n ? (n === 1 ? 'spike' : 'spikes') : 'none yet'), n ? 'Whole stream' : 'None yet')
    }
    // Its face is content/streamers.js (StreamersSpot); the tile says what it is.
    case 'streamers':
      return { top: null, l1: 'Who\'s live', l2: 'Channels you add' }
    case 'clock':
      return since != null
        ? small(<ClockGlyph />, streamLength(since), mut('on air'), `Started ${clockTime(now - since * 1000)}`)
        : small(<ClockGlyph />, '—', null, 'No start time')
    default: {
      const n = x.saves.count
      return small(<BookmarkGlyph filled={n > 0} size={14} />, n,
        n ? link('saved ›', x.saves.open, x.editing, 'Open My Moments') : mut('saved'), n ? 'Opens My Moments' : 'Saved this stream')
    }
  }
}

const streamersView = (): StreamersView | undefined => typeof globalThis.__pulseStreamers === 'function' ? globalThis.__pulseStreamers : undefined
const loadStreamers = hostedChunkLoader('STREAMERS_SCRIPT', streamersView)

/** Your streamers: its face and card are content/streamers.js, asked for the first time the widget is on top. */
function StreamersSpot(props: StreamersProps) {
  const [View, setView] = useState(streamersView)
  useEffect(() => {
    if (!View) void loadStreamers().then(view => view && setView(() => view))
  }, [View])
  return View ? <View {...props} /> : props.box(<div className="pulse-tube" />)
}

/** The emote tube: moving with chat, or a still row where it cannot or should not move. */
function EmoteTube({ mode, payload, backendUrl, chat, spike, still }: Pick<TopSlotProps, 'mode' | 'payload' | 'backendUrl' | 'chat' | 'spike'> & { still: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const tube = useRef<Tube | null>(null)
  const reduced = useReducedMotion()
  const reducedRef = useRef(reduced)
  reducedRef.current = reduced
  // Chat's list was not read for 3 s: chat is hidden or popped out.
  const [chatGone, setChatGone] = useState(false)
  const recent = useRef<{ at: number; emotes: TubeEmote[] }[]>([])
  const drawn = useRef({ key: '', at: 0, label: 0 })
  const playhead = useVodPlayhead(mode === 'replay')
  const [minute, setMinute] = useState<number | null>(null)
  const [tip, setTip] = useState<{ text: string; x: number } | null>(null)

  const live = mode === 'live'
  const moving = live && !chatGone && !reduced && !still && !!chat
  const tint = live ? !chatGone && !!spike : minute != null && peakIn(payload, minute)

  useEffect(() => {
    tube.current = createTube(box.current!, track.current!, () => reducedRef.current)
    return () => tube.current?.destroy()
  }, [])

  // The replay's minute follows the playhead when it crosses into the next one, never while paused.
  const at = playhead ? vodPlayheadOffset(playhead.seconds, payload.vodOriginDeltaSeconds) : null
  useEffect(() => {
    if (at == null || (playhead?.paused && minute != null)) return
    const start = Math.floor(at / 60) * 60
    if (start !== minute) setMinute(start)
  }, [at, playhead?.paused])

  /** The screen-reader label: one, at most every 10 s. */
  const label = (force: boolean, text?: string): void => {
    const el = box.current
    if (!el || (!force && Date.now() - drawn.current.label < 10_000)) return
    drawn.current.label = Date.now()
    const names = tube.current?.names().slice(0, 5) ?? []
    el.setAttribute('aria-label', text ?? (names.length ? `Emotes in chat now: ${names.join(', ')}` : 'Emotes in chat: none right now'))
  }

  /** A still row, redrawn only when it changes and, for the last 30 s, at most every 5 s. */
  const drawStill = (force: boolean): void => {
    const t = tube.current
    if (!t) return
    const last = lastFinished(payload)
    let data: TubeStill
    if (!live) {
      const row = minute == null ? undefined : minuteAt(payload, minute)
      const peak = minute != null && peakIn(payload, minute)
      data = { rows: emoteRows(row?.topEmotes, backendUrl), unit: 'this minute', key: `r${minute}`,
        label: minute == null ? 'Waiting for the player' : peak ? 'Spike minute' : `Minute ${streamClock(minute)}` }
    } else {
      const window = chatGone ? [] : windowRows(recent.current, Date.now())
      data = window.length
        ? { rows: window, label: 'Last 30 s', unit: 'in 30 s', key: `w${window.slice(0, 8).map(e => `${e.name}${e.n}`).join()}` }
        : { rows: emoteRows(last?.topEmotes, backendUrl), unit: 'that minute', key: `m${last?.offsetSeconds}`,
          label: last ? `Last minute · ${streamClock(last.offsetSeconds)}` : 'Waiting for the first minute' }
    }
    if (!force && (data.key === drawn.current.key || (data.key[0] === 'w' && Date.now() - drawn.current.at < 5000))) return
    const crossing = data.key[0] === 'r' && drawn.current.key[0] === 'r'
    drawn.current.key = data.key
    drawn.current.at = Date.now()
    t.still(data, crossing)
    label(true, `Top emotes, ${data.label}: ${data.rows.slice(0, 4).map(e => e.name).join(', ') || 'none'}`)
  }
  const drawStillRef = useRef(drawStill)
  drawStillRef.current = drawStill

  // Moving or still: switching draws at once.
  useEffect(() => {
    const t = tube.current!
    if (moving) {
      drawn.current.key = ''
      if (!t.moving() || !t.names().length) t.seed(emoteRows(lastFinished(payload)?.topEmotes, backendUrl))
      label(true)
    } else drawStill(true)
  }, [moving, chatGone, minute, live])

  // A new poll (every 30 s) can bring a newer finished minute for the still rows.
  useEffect(() => { if (!moving) drawStill(false) }, [payload])

  // Live chat, a second at a time.
  useEffect(() => {
    if (!live || !chat) return
    let gone = 0
    const arm = (): void => {
      clearTimeout(gone)
      gone = window.setTimeout(() => { if (!document.hidden) setChatGone(true) }, 3000)
    }
    const visible = (): void => { if (!document.hidden) arm() }
    arm()
    document.addEventListener('visibilitychange', visible)
    const off = subscribeChatSeconds(chat, second => {
      arm()
      setChatGone(false)
      const emotes: TubeEmote[] = second.emotes.filter(emote => emote.src)
      recent.current = [...recent.current.filter(s => Date.now() - s.at <= 30_000), { at: Date.now(), emotes }]
      const t = tube.current
      if (!t) return
      if (!t.moving()) { drawStillRef.current(false); return }
      const lead = second.started?.leader
      const leader = lead?.src ? { name: lead.name, src: lead.src, n: emotes.find(e => e.name === lead.name)?.n ?? 5 } : undefined
      t.second(emotes, second.perMinute / 60, !!second.spike, leader)
      label(false)
    })
    return () => {
      off()
      clearTimeout(gone)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [live, chat])

  // Moving floats stop the moment the tube goes still.
  useEffect(() => { if (!moving) tube.current?.stop() }, [moving])

  const spikeText = live && !chatGone && spike ? spikeLead(spike) : ''
  return (<>
    <div
      ref={box}
      className="pulse-tube"
      role="img"
      data-spike={tint ? '' : undefined}
      onPointerMove={event => {
        const target = (event.target as HTMLElement).closest?.<HTMLElement>('[data-tip]')
        const rect = box.current!.getBoundingClientRect()
        const r = target?.getBoundingClientRect()
        const next = target && r ? { text: target.dataset.tip!, x: Math.round(r.left + r.width / 2 - rect.left) } : null
        setTip(current => (current?.text === next?.text && current?.x === next?.x ? current : next))
      }}
      onPointerLeave={() => setTip(null)}
    >
      <div ref={track} className="pulse-tube-track" />
      <span className="pulse-tube-lab" aria-hidden="true">{spikeText}</span>
    </div>
    {tip ? <span className="pulse-tube-tip" style={{ left: tip.x }} aria-hidden="true">{tip.text}</span> : null}
  </>)
}

/** Enter or Space on a target that is not a button. */
const press = (act: () => void) => (event: KeyboardEvent) => {
  if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return
  event.preventDefault()
  act()
}

/**
 * The top of the live panel: the tube or the picked widgets. In edit mode (★G1)
 * the top and its Change top button open a gallery of one size of widgets under it.
 */
export function TopSlot(props: TopSlotProps) {
  const { mode, payload, backendUrl, chat, spike, editing, onEdit, spikes = [], onJump, held: fromIsland, viewers } = props
  const [top, setTop] = usePanelTop()
  const bookmarks = useMomentBookmarks()
  const root = useRef<HTMLDivElement>(null)
  const galId = useId()
  const live = mode === 'live'
  const pick = mode === 'replay' ? ['tube' as const] : top.pick
  const widgets = pick[0] !== 'tube'
  const current = isWide(pick[0]) ? 'wide' : 'small'
  // Edit mode adds the gallery only when it was opened from the top itself; from an island it stays shut.
  const fromTop = useRef(false)
  const [was, setWas] = useState(editing)
  const [open, setOpen] = useState(false)
  const [size, setSize] = useState<'wide' | 'small'>(current)
  const [half, setHalf] = useState(1)
  if (was !== editing) {
    setWas(editing)
    setOpen(editing && fromTop.current)
    setSize(current)
    setHalf(1)
  }
  const target = editing && live
  const gallery = target && open
  const chatNow = useChatNow(chat, live && (pick.some(id => CHAT_WIDGETS.includes(id)) || gallery))
  const now = useMinute(widgets || gallery)
  const x: Faces = {
    payload, backendUrl, now, spikes, onJump, chat: chatNow, editing, still: top.still, viewers,
    saves: { count: bookmarks?.saved ?? 0, open: bookmarks ? () => bookmarks.openSettings('moments') : undefined },
  }
  const toggle = (): void => {
    if (!open) setSize(current)
    setOpen(!open)
  }
  const choose = (id: TopWidget): void => {
    const next = pickTop(pick, id, half)
    setTop({ ...top, pick: next.pick })
    setHalf(next.half)
    // The last small one gone brings the tube back, so the gallery shows the wide ones again.
    if (next.pick[0] === 'tube' && !isWide(id)) setSize('wide')
  }
  const aim = (i: number): void => {
    setHalf(i)
    setOpen(true)
    setSize('small')
  }
  // The release that ends a hold also clicks the top, now a target: that click opened nothing, so it does nothing.
  const held = useRef(false)
  const tap = (act: () => void) => (event: { stopPropagation(): void }): void => {
    event.stopPropagation()
    if (held.current) held.current = false
    else act()
  }
  const reset = (): void => { held.current = false }

  // Edit mode adds rows under the top, above the islands. When an island was held to open it, the
  // panel scrolls by the same amount, so that island stays under the pointer, and back on Done.
  // Opened from the Arrange button or the top itself, nothing is under the pointer: no scroll.
  // Only the render that flips edit mode reads a height, before React changes the DOM, so it is
  // the height the top had before; no other render forces a layout.
  const shape = useRef({ height: 0, editing, shifted: false })
  if (shape.current.editing !== editing) shape.current.height = root.current?.offsetHeight ?? 0
  useLayoutEffect(() => {
    const el = root.current
    const was = shape.current
    if (!el || was.editing === editing) return
    was.editing = editing
    if (!was.height) return
    const shift = editing ? !!fromIsland && !fromTop.current : was.shifted
    if (!editing) fromTop.current = false
    was.shifted = editing && shift
    const scroller = el.closest<HTMLElement>('.pulse-panel-body')
    if (shift && scroller) scroller.scrollTop += el.offsetHeight - was.height
  }, [editing])

  // A 450 ms hold on the top opens edit mode with the gallery open; on an island, it opens shut.
  useEffect(() => {
    const el = root.current
    if (!el || !onEdit || editing) return
    let stop = (): void => undefined
    const down = (press: PointerEvent): void => {
      if (press.button || !press.isPrimary || (press.target as Element).closest('button,a')) return
      stop()
      const plate = el.closest('.pulse-personal-banner')
      const timer = setTimeout(() => {
        stop()
        fromTop.current = true
        held.current = true
        onEdit()
      }, HOLD_MS)
      const move = (event: PointerEvent): void => {
        if (Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > SLOP_PX) stop()
      }
      // Assigned before it is registered: a listener added earlier would be the no-op above, and a plain click would open edit mode.
      stop = () => {
        clearTimeout(timer)
        plate?.classList.remove('pulse-ar-press')
        removeEventListener('pointermove', move)
        removeEventListener('pointerup', stop)
        removeEventListener('pointercancel', stop)
      }
      plate?.classList.add('pulse-ar-press')
      addEventListener('pointermove', move)
      addEventListener('pointerup', stop)
      addEventListener('pointercancel', stop)
    }
    el.addEventListener('pointerdown', down)
    return () => {
      el.removeEventListener('pointerdown', down)
      stop()
    }
  }, [onEdit, editing])

  // A lone small one keeps the left half, in edit mode and after Done.
  const halves = [pick[0], pick[1]]
  const shown = !widgets
    ? <EmoteTube mode={mode} payload={payload} backendUrl={backendUrl} chat={chat} spike={spike} still={top.still} />
    : isWide(pick[0])
      ? <div className="pulse-tube"><div className="pulse-top-face">{face(pick[0], x).top}</div></div>
      : <div className="pulse-tube"><div className="pulse-top-face pulse-top-two">
        {halves.map((id, i) => target
          ? <span
              key={i}
              className="pulse-top-half"
              role="button"
              tabIndex={0}
              data-at={half === i ? '' : undefined}
              aria-label={`${i ? 'Right' : 'Left'} half${id ? `: ${NAMES[id]}` : ''}${half === i ? ', next small one goes here' : ''}`}
              onClick={tap(() => aim(i))}
              onKeyDown={press(() => aim(i))}
            >{id ? face(id, x).top : <span className="pulse-top-add">Add a small one</span>}</span>
          : <span key={i} className="pulse-top-half">{id ? face(id, x).top : null}</span>)}
      </div></div>

  // Your streamers' card goes under this box, never in it.
  const box = (inner: ReactNode) => target
    ? <div className="pulse-top-box" role="button" tabIndex={0} aria-expanded={open} aria-label="The top of the panel. Opens the widget gallery" onPointerDown={reset} onClick={tap(toggle)} onKeyDown={press(toggle)}>{inner}</div>
    : live && onEdit && !editing
      ? <div className="pulse-top-box" role="group" tabIndex={0} aria-label="The top of the panel. Hold to edit" onKeyDown={press(() => { fromTop.current = true; onEdit() })}>{inner}</div>
      : <div className="pulse-top-box">{inner}</div>

  const tile = (id: TopWidget) => {
    const f = face(id, x)
    const on = pick.includes(id)
    const at = isWide(id) ? -1 : pick.indexOf(id)
    return (
      <button key={id} type="button" className="pulse-top-tile" aria-pressed={on} onClick={() => choose(id)}
        aria-label={at >= 0 ? `${NAMES[id]}, in the ${at ? 'right' : 'left'} half. Press to remove` : on ? `${NAMES[id]}, on top` : NAMES[id]}>
        <span className="pulse-top-mf"><span className="pulse-top-l1">{f.l1}</span><span className="pulse-top-l2">{f.l2}</span></span>
        <span className="pulse-top-gn"><b>{NAMES[id]}</b>{at >= 0 ? <span className="pulse-top-tag"><span>{at ? 'Right' : 'Left'}</span></span> : null}</span>
      </button>
    )
  }

  return (
    <div ref={root} className="pulse-top" data-editing={editing ? '' : undefined}>
      {target ? (
        <button type="button" className="pulse-quiet-btn pulse-top-chg" aria-expanded={open} aria-controls={galId} onClick={toggle}>
          {open ? 'Hide widgets' : 'Change top'}
          <svg viewBox="0 0 10 10" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 3.5 5 6.5l3-3" /></svg>
        </button>
      ) : null}
      {pick[0] === 'streamers' ? <StreamersSpot chat={chat} editing={editing} box={box} /> : box(shown)}
      {target && pick[0] === 'tube' ? (
        <div className="pulse-top-motion">
          <span>Emote tube</span>
          <ChoicePicker kind="density" groupLabel="Emote tube" options={MOTION} value={top.still ? 'still' : 'moving'} onChange={value => setTop({ ...top, still: value === 'still' })} />
        </div>
      ) : null}
      {gallery ? (
        <div className="pulse-top-gal" id={galId} role="group" aria-label="Widgets for the top">
          <div className="pulse-top-gtop">
            <ChoicePicker kind="density" groupLabel="Widget size" options={SIZES} value={size} onChange={setSize} />
            <span>{size === 'wide' ? 'Takes the whole top' : current === 'wide' ? 'Two side by side' : `Next: ${half ? 'right' : 'left'} half`}</span>
          </div>
          <div className="pulse-top-grid">{(size === 'wide' ? TOP_WIDE : TOP_SMALL).map(tile)}</div>
        </div>
      ) : null}
    </div>
  )
}
