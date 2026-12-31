import { t, uiLanguage } from '../uiText.ts'
import { cloneElement, useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type KeyboardEvent, type ReactElement, type ReactNode } from 'react'
import { trendArrowGlyph, type LiveHeatPoint } from '@streampulse/pulse-core'
import { subscribeChatSeconds } from '../../content/chatSpeed.ts'
import { useVodPlayhead, vodPlayheadOffset } from '../../hooks/useVodPlayhead.ts'
import type { PulsePayload } from '../../shared/messages.ts'
import type { TopShelf } from '../../shared/panelArrangeContract.ts'
import type { StreamersProps, StreamersView } from '../../shared/streamersContract.ts'
import type { TopMoreProps, TopMoreViews } from '../../shared/topMoreContract.ts'
import { getPanelTop, normalizePanelTop, PANEL_TOP_KEY, setPanelTop } from '../../shared/storage.ts'
import { TOP_SMALL, TOP_WIDE, type PanelTop, type TopSlotProps, type TopWidget } from '../../shared/topSlotContract.ts'
import { ChoicePicker } from '../ChoicePicker.tsx'
import { resolveGameArtCandidates } from '../gameArt.ts'
import { hostedChunkLoader } from '../hostedChunk.ts'
import { LiveMetricIcon } from '../liveMetricIcons.tsx'
import { BookmarkGlyph, useMomentBookmarks } from '../momentBookmarks.tsx'
import { useReducedMotion } from '../motion/useReducedMotion.ts'
import { spikeLead } from '../useChatSpeed.ts'
import { createTube, stillFrame, type Tube, type TubeEmote, type TubeStill } from './emoteTube.ts'
import {
  ago, climbing, emoteRows, isWide, lastFinished, latestSpike, minuteAt, minutesOf, finished, peakIn, pickTop,
  streamClock, streamLength, streamSeconds, viewersOf, windowRate, windowRows,
} from './topSlotModel.ts'

const HOLD_MS = 450
const SLOP_PX = 6
const NAMES: Record<TopWidget, string> = {
  tube: 'Emote tube', top: 'Top emotes', spike: 'Latest spike', games: 'Games', across: 'Across Twitch',
  chatnow: 'Chat right now', topnow: 'Top emote now', peakv: 'Peak viewers', saves: 'Your saves',
}
/** The widgets that read this computer's chat a second at a time (the tube reads its own). */
const CHAT_WIDGETS: readonly TopWidget[] = ['chatnow', 'topnow']
const MOTION = [{ value: 'moving', label: 'Moving' }, { value: 'still', label: 'Still' }] as const
const SIZES = [{ value: 'wide', label: 'Wide' }, { value: 'small', label: 'Small' }] as const
const WAIT = 'Waiting for the first minute'

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const count = (n: number): string => (n >= 10_000 ? compact.format(n) : n.toLocaleString('en-US'))

let known: PanelTop | undefined

/** The top's pick, kept on this computer; another tab's change reaches this panel too. */
function usePanelTop(): [PanelTop, (next: PanelTop) => void, PanelTop | undefined] {
  const [retry, setRetry] = useState<PanelTop>()
  const pending = useRef<PanelTop>()
  const [top, setTop] = useState(() => known ?? normalizePanelTop(null))
  useEffect(() => {
    let live = true
    const initial = known
    getPanelTop().then(next => { if (live && !pending.current && known === initial) setTop(known = next) }, () => undefined)
    const changed = globalThis.chrome?.storage?.onChanged
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
      if (area === 'local' && changes[PANEL_TOP_KEY]) {
        known = normalizePanelTop(changes[PANEL_TOP_KEY].newValue)
        if (!pending.current) {
          setRetry(undefined)
          setTop(known)
        }
      }
    }
    changed?.addListener?.(listener)
    return () => {
      live = false
      changed?.removeListener?.(listener)
    }
  }, [])
  return [top, next => {
    setTop(pending.current = next)
    setRetry(undefined)
    void setPanelTop(next).then(() => {
      if (pending.current === next) {
        pending.current = undefined
        known = next
      }
    }, () => {
      if (pending.current !== next) return
      pending.current = undefined
      setTop(known ?? normalizePanelTop(null))
      setRetry(next)
    })
  }, retry]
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

/** `trace`: Chat right now's last 30 s in 3-second bars, oldest first (topSlotModel.ts windowRate). */
export type ChatNow = { perMinute?: number; trace?: (number | null)[]; rows: TubeEmote[]; gone: boolean }

/**
 * This computer's chat for Chat right now and Top emote now, while one is on
 * screen: redrawn at most every 5 s. ★3B: both count the last 30 s. `gone`:
 * chat's list was not read for 3 s, so chat is hidden or popped out.
 */
function useChatNow(chat: string | undefined, on: boolean): ChatNow {
  const [state, setState] = useState<ChatNow>({ rows: [], gone: false })
  useEffect(() => {
    if (!on || !chat) return
    let drawn = 0
    let gone = 0
    let recent: { at: number; rate: number; emotes: TubeEmote[] }[] = []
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
      recent = [...recent.filter(s => at - s.at <= 30_000), { at, rate: second.perMinute, emotes: second.emotes.filter(emote => emote.src) }]
      if (at - drawn < 5000) return
      drawn = at
      setState({ ...windowRate(recent, at), rows: windowRows(recent, at), gone: false })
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

/** A one-stroke glyph: `peak` (viewers' highest) or `spike` (the chart's spikes). */
function Glyph({ kind }: { kind: 'peak' | 'spike' }) {
  return (
    <svg className="pulse-top-glyph" data-kind={kind} viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={kind === 'peak' ? 'M1.5 11.5 5 6l2.5 3 5-6.5M9.5 2.5h3v3' : 'M1.5 10H4l2-6.5 2 8.5 1.6-4.5 1 2.5h1.9'} />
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
  /** Top emotes shows the stream so far, not the last minute (★T1's switch). */
  sofar: boolean
  onSofar?: (on: boolean) => void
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
const mut = (text: ReactNode, end?: boolean) => <span className={end ? 'pulse-top-mut pulse-top-end' : 'pulse-top-mut'}>{text}</span>
const big = (text: ReactNode) => <span className="pulse-top-big">{text}</span>
/** Emote and count, and a small ↑ on one climbing in the last minute (`rise`). */
const pairs = (rows: TubeEmote[], size: number, format = count, rise?: ReadonlySet<string>) =>
  rows.map(row => <span key={row.name} className="pulse-top-pair" title={row.name}><EmoteStill emote={row} size={size} /><b>{format(row.n)}</b>{rise?.has(row.name) ? arrow('up') : null}</span>)
/** A small widget: icon and figure, then what the figure is; its tile shows the icon and figure over `l2`. */
const small = (icon: ReactNode, value: ReactNode, note: ReactNode, l2: string, trend?: ReactNode): Face =>
  ({ top: <>{icon}{big(value)}{note}{trend}</>, l1: <>{icon}{value}{trend}</>, l2 })
const empty = (top: ReactNode, l2: string): Face => ({ top, l1: '—', l2 })
// The chat rate after a figure: "/min" stays, the tail leaves a short row after any bars; read out in words, never "/min".
const rate = (tail: string, said: string, title?: string, bars?: ReactNode) => <><span className="pulse-top-mut pulse-top-rate" title={title} aria-hidden="true"><span>/min</span><span className="pulse-top-fit"><span>{`\u00a0· ${tail}`}</span></span>{bars}</span><span className="pulse-sr-only">{` messages a minute, ${said}`}</span></>
/**
 * ★3B: Chat right now's last 30 s, a bar each 3 s, newest on the right, each a share of the trace's height
 * (theme.ts .pulse-top-trace sets it; a reading of 0 still draws 1 px, a second with none draws nothing).
 * On a short row the trace's oldest bars leave first, then "· 30 s" (theme.ts .pulse-top-rate); "/min" stays.
 */
const trace = (bars: readonly (number | null)[] = []) => {
  const most = Math.max(1, ...bars.map(n => n ?? 0))
  return bars.length
    ? <span className="pulse-top-trace" aria-hidden="true">{bars.map((n, i) => <i key={i} style={n == null ? undefined : { height: `${Math.round((n / most) * 100)}%` }} />)}</span>
    : null
}
const arrow = (trend: 'up' | 'down' | 'stable') =>
  trend !== 'stable' ? <span className="pulse-top-trend" data-trend={trend} aria-label={trend === 'up' ? 'rising' : 'falling'}>{trendArrowGlyph(trend)}</span> : null
/** Top emotes' Now | So far. In edit mode it only looks like one, so a tap reaches the top. */
const seg = (x: Faces) => (
  <span className="pulse-top-seg pulse-top-end" role={x.editing ? undefined : 'group'} aria-label={x.editing ? undefined : 'Top emotes'}>
    {['Now', 'So far'].map((label, i) => x.editing || !x.onSofar
      ? <span key={label} data-on={x.sofar === !!i ? '' : undefined}>{label}</span>
      : <button key={label} type="button" aria-pressed={x.sofar === !!i} onClick={() => x.onSofar!(!!i)}>{label}</button>)}
  </span>
)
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
  const emotes = emoteRows(minute?.topEmotes, backendUrl).filter(row => row.src)
  const at = minute ? `Last min · ${streamClock(minute.offsetSeconds)}` : WAIT
  switch (id) {
    case 'tube':
      return emotes.length
        ? { top: null, l1: emotes.slice(0, 4).map(row => <EmoteStill key={row.name} emote={row} size={16} />), l2: x.chat.gone ? 'Chat hidden' : x.still ? 'Still · last minute' : 'Moves with chat' }
        : empty(null, WAIT)
    case 'top': {
      // ★T1: the last minute, or the stream so far; either way an emote climbing in the last minute gets a small ↑.
      const rows = x.sofar ? emoteRows(payload.topEmotes, backendUrl).filter(row => row.src) : emotes
      const format = x.sofar ? compact.format : count
      const rise = climbing(payload)
      // Short enough to stand whole beside the switch in the narrowest panel.
      const wait = 'No emotes counted yet'
      return {
        top: <>{rows.length ? pairs(rows.slice(0, 3), 20, format, rise) : mut(t(wait))}{seg(x)}</>,
        l1: rows.length ? pairs(rows.slice(0, 2), 16, format) : '—',
        l2: rows.length ? (x.sofar ? 'This stream so far' : at) : wait,
      }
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
        // Under the tile's "Latest spike" title: "at 11:00:00" (in full it is 2 px too wide ten hours in).
        l1: <>{lead?.src ? <EmoteStill emote={lead} size={16} title={lead.name} /> : null}<span className="pulse-top-nm">{t('at')} {streamClock(point.offsetSeconds)}</span></>,
        l2: note,
      }
    }
    case 'games': {
      // ★T1: the game now, then the two before it, newest first; older ones are counted.
      const games = payload.games ?? []
      const game = games[games.length - 1]
      const name = game?.gameName ?? payload.category
      if (!name) return empty(mut('No category yet'), 'No category yet')
      const art = (g = game) => {
        const src = g && resolveGameArtCandidates(g.boxArtUrl, g.categoryId)[0]
        return src ? <img className="pulse-top-art" src={src} alt="" /> : null
      }
      const on = game && since != null ? streamLength(since - game.offsetSeconds) : ''
      const before = games.slice(-3, -1).reverse()
      const older = games.length - 1 - before.length
      return {
        top: <>
          {art()}<span className="pulse-top-big pulse-top-name">{name}</span>{on ? mut(on) : null}
          {before.length ? <span className="pulse-top-was pulse-top-end">
            {before.map((g, i) => <span key={i} className="pulse-top-gm" role="img" aria-label={`Earlier: ${g.gameName}, ${streamLength(g.durationSeconds)}`}>{art(g)}{streamLength(g.durationSeconds)}</span>)}
            {older > 0 ? mut(`+${older}`) : null}
          </span> : null}
        </>,
        l1: <span className="pulse-top-nm">{name}</span>,
        l2: games.length > 1 && since != null ? `${games.length} games · ${streamLength(since)}` : on ? `${on} on it` : 'Now',
      }
    }
    case 'peakv': {
      const peak = payload.peakViewers ?? 0
      if (peak > 0) return small(<Glyph kind="peak" />, count(peak), mut(t('peak')), 'This stream')
      // No peak from the server yet: the highest count among the minutes recorded.
      const recorded = Math.max(0, ...minutesOf(payload).filter(finished).map(r => viewersOf(r) ?? 0))
      return recorded > 0
        ? small(<Glyph kind="peak" />, count(recorded), mut(t('peak')), 'Recorded minutes')
        : small(<Glyph kind="peak" />, '—', mut('no count yet'), 'No count yet')
    }
    case 'chatnow':
      // Chat hidden (the Pulse tab open, or chat popped out): the last finished minute stands in,
      // in the live figure's own row, so "· last minute" leaves a short row first.
      return x.chat.gone
        ? minute
          ? small(<LiveMetricIcon kind="chat" />, count(minute.chatCount), rate(t('last minute'), 'last minute'), 'Last minute')
          : small(<LiveMetricIcon kind="chat" />, '—', mut(t('chat hidden')), 'Needs chat showing')
        : x.chat.perMinute == null
          ? small(<LiveMetricIcon kind="chat" />, '—', mut(t('collecting')), 'Collecting')
          : small(<LiveMetricIcon kind="chat" />, count(x.chat.perMinute), rate('30 s', 'last 30 s', 'Last 30 seconds of visible chat', trace(x.chat.trace)), 'From chat on screen')
    case 'topnow': {
      // ★3B: chat's leader of the last 30 s needs 3 uses to beat the last minute's top.
      const lead = x.chat.gone ? undefined : x.chat.rows[0]
      const now30 = lead && (lead.n >= 3 || !emotes[0]) ? lead : undefined
      const row = now30 ?? emotes[0]
      if (!row) return empty(mut(t(WAIT)), 'Waiting')
      const tail = `×${count(row.n)}${now30 ? '' : ' ' + t('last min')}`
      return {
        // A new top emote arrives (picture and name); a new count fades over the old one. The count always stays;
        // ★3B: the name shows only when it fits whole beside it (theme.ts .pulse-top-fit), and the picture's title carries it.
        // A screen reader hears the count with its window, as Chat right now's (hidden text).
        top: <><EmoteStill key={row.name} emote={row} size={20} title={row.name} play /><span className="pulse-top-fit"><span key={`n${row.name}`} className="pulse-top-big pulse-top-name pulse-animate-in">{row.name}</span>
          <span key={`c${row.n}`} className="pulse-top-mut pulse-top-swap pulse-top-fix" aria-hidden="true">{tail}</span></span>
          <span className="pulse-sr-only">{` ${count(row.n)} uses in the last ${now30 ? '30 s' : 'minute'}`}</span></>,
        l1: <><EmoteStill emote={row} size={16} /><span className="pulse-top-nm">{row.name}</span></>,
        l2: now30 ? `${row.n} in the last 30 s` : x.chat.gone ? 'Chat hidden' : 'Last minute',
      }
    }
    // Its face is content/streamers.js (Across): Following, This game and Busiest.
    case 'across':
      return { top: null, l1: 'Who\'s live', l2: 'In 3 tabs' }
    default: {
      const { count: n, open } = x.saves
      return small(<BookmarkGlyph filled={n > 0} size={14} />, n,
        open ? link('saved ›', open, x.editing, 'Open My Moments') : mut('saved'), open ? 'Opens My Moments' : 'Saved this stream')
    }
  }
}

const streamersView = (): StreamersView | undefined => typeof globalThis.__pulseStreamers === 'function' ? globalThis.__pulseStreamers : undefined
const loadStreamers = hostedChunkLoader('STREAMERS_SCRIPT', streamersView)

/** What a lazily injected script registered; asks for the script the first time it is wanted. */
function useChunk<T>(views: () => T | undefined, load: () => Promise<T | null>): T | undefined {
  const [, loaded] = useState(0)
  const ready = views()
  useEffect(() => {
    if (!ready) void load().then(() => loaded(1))
  }, [ready, load])
  return ready
}

/** Across Twitch: its tabs, rows and card are content/streamers.js, asked for the first time the widget is on top. */
function AcrossSpot(props: StreamersProps) {
  const View = useChunk(streamersView, loadStreamers)
  return View ? <View {...props} /> : props.box(<div className="pulse-tube" />)
}

// Checked by shape: a page element named __pulseTopMore can show through window's named access.
const moreViews = (): TopMoreViews | undefined => typeof globalThis.__pulseTopMore?.Next === 'function' ? globalThis.__pulseTopMore : undefined
const loadMore = hostedChunkLoader('TOP_MORE_SCRIPT', moreViews)

/** What shows for a while on the top (While you were away, Next moment, Chat's chanting and voting): content/top-more.js, asked for the first time one can show. */
function More({ v, ...props }: TopMoreProps & { v: keyof TopMoreViews }) {
  const View = useChunk(moreViews, loadMore)?.[v]
  return View ? <View {...props} /> : null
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
  const [tip, setTip] = useState<{ text: string; x: number } | null>(null)

  // A paused seek still changes the minute. The playhead hook already deduplicates samples.
  const at = playhead ? vodPlayheadOffset(playhead.seconds, payload.vodOriginDeltaSeconds) : null
  const minute = at == null ? null : Math.floor(at / 60) * 60
  const live = mode === 'live'
  const moving = live && !chatGone && !reduced && !still && !!chat
  const tint = live ? !chatGone && !!spike : minute != null && peakIn(payload, minute)

  useEffect(() => {
    tube.current = createTube(box.current!, track.current!, () => reducedRef.current)
    return () => tube.current?.destroy()
  }, [])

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
    const currentTube = tube.current
    if (!currentTube) return
    const last = lastFinished(payload)
    let data: TubeStill
    if (!live) {
      const row = minute == null ? undefined : minuteAt(payload, minute)
      const peak = minute != null && peakIn(payload, minute)
      const rows = emoteRows(row?.topEmotes, backendUrl).filter(e => e.src)
      box.current!.style.display = rows.length ? '' : 'none'
      data = { rows, unit: 'this minute', key: 'r' + minute + rows.map(e => e.name + e.n).join(),
        label: minute == null ? 'Waiting for the player' : peak ? 'Spike minute' : `${t('Minute')} ${streamClock(minute)}` }
    } else {
      box.current!.style.display = ''
      const window = chatGone ? [] : windowRows(recent.current, Date.now())
      data = window.length
        ? { rows: window, label: 'Last 30 s', unit: 'in 30 s', key: `w${window.slice(0, 8).map(e => `${e.name}${e.n}`).join()}` }
        : { rows: emoteRows(last?.topEmotes, backendUrl), unit: 'that minute', key: `m${last?.offsetSeconds}`,
          label: last ? `Last minute · ${streamClock(last.offsetSeconds)}` : t(WAIT) }
    }
    if (!force && (data.key === drawn.current.key || (data.key[0] === 'w' && Date.now() - drawn.current.at < 5000))) return
    const crossing = data.key[0] === 'r' && drawn.current.key[0] === 'r'
    drawn.current.key = data.key
    drawn.current.at = Date.now()
    currentTube.still(data, crossing)
    label(true, `Top emotes, ${data.label}: ${data.rows.slice(0, 4).map(e => e.name).join(', ') || 'none'}`)
  }
  const drawStillRef = useRef(drawStill)
  drawStillRef.current = drawStill

  // The still strip also writes its own text outside React.
  const language = uiLanguage()
  // Moving or still: switching draws at once.
  useEffect(() => {
    const t = tube.current!
    if (moving) {
      box.current!.style.display = ''
      drawn.current.key = ''
      if (!t.moving() || !t.names().length) t.seed(emoteRows(lastFinished(payload)?.topEmotes, backendUrl))
      label(true)
    } else drawStill(true)
  }, [moving, chatGone, minute, live, language])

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

/** How long an old face takes to fade out: --pulse-motion-exit in theme.ts (EXIT_MS, kept out of this chunk). */
const SWAP_OUT_MS = 140

/** Enter or Space on a target that is not a button. */
const press = (act: () => void) => (event: KeyboardEvent) => {
  if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return
  event.preventDefault()
  act()
}

/**
 * The top of the live panel: the tube or the picked widgets. In edit mode (★G1)
 * the top and its Change top button open the Add to panel sheet at Top strip
 * (★1B, content/panel-arrange.js), and its gallery of one size of widgets draws there.
 */
export function TopSlot(props: TopSlotProps) {
  const { mode, payload, backendUrl, chat, spike, editing, onEdit, spikes = [], onJump, held: fromIsland } = props
  const [top, setTop, retry] = usePanelTop()
  const failure = retry && <div role="alert">{t('Top didn’t save.')} <button type="button" className="pulse-link-btn" onClick={() => setTop(retry)}>{t('Retry')}</button></div>
  const bookmarks = useMomentBookmarks()
  const root = useRef<HTMLDivElement>(null)
  const live = mode === 'live'
  const pick = mode === 'replay' ? ['tube' as const] : top.pick
  const widgets = pick[0] !== 'tube'
  const current = isWide(pick[0]) ? 'wide' : 'small'
  // Edit mode opens the sheet at Top strip only when it was opened from the top itself; from an island it stays shut.
  const fromTop = useRef(false)
  const [was, setWas] = useState(editing)
  // ★1B: where the sheet lets the gallery draw, while it is open.
  const [shelf, setShelf] = useState<TopShelf | null>(null)
  const [size, setSize] = useState<'wide' | 'small'>(current)
  const [half, setHalf] = useState(1)
  if (was !== editing) {
    setWas(editing)
    setSize(current)
    setHalf(1)
  }
  const target = editing && live
  const gallery = target && !!shelf
  const chatNow = useChatNow(chat, live && (pick.some(id => CHAT_WIDGETS.includes(id)) || gallery))
  const now = useMinute(widgets || gallery)
  const x: Faces = {
    payload, backendUrl, now, spikes, onJump, chat: chatNow, editing, still: top.still,
    sofar: top.sofar, onSofar: sofar => setTop({ ...top, sofar }),
    saves: { count: bookmarks?.saved ?? 0, open: bookmarks ? () => bookmarks.openSettings('moments') : undefined },
  }
  /** Asks for the sheet at Top strip; set on the panel too, for a sheet still loading. */
  const ask = (): void => {
    const shell = root.current?.closest('.pulse-shell')
    shell?.setAttribute('data-ar-open', '')
    shell?.dispatchEvent(new Event('pulse-ar-open'))
  }
  const change = (): void => {
    setSize(current)
    ask()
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
    setSize('small')
    ask()
  }
  useEffect(() => {
    const shell = root.current?.closest('.pulse-shell')
    if (!target || !shell) return
    const take = (event: Event): void => setShelf((event as CustomEvent<TopShelf | null>).detail)
    shell.addEventListener('pulse-ar-strip', take)
    return () => {
      shell.removeEventListener('pulse-ar-strip', take)
      shell.removeAttribute('data-ar-open')
      setShelf(null)
    }
  }, [target])
  // A hold on the top, or Enter on it, opened edit mode: the sheet opens at Top strip.
  useEffect(() => {
    if (!target || !fromTop.current) return
    fromTop.current = false
    ask()
  }, [target])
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

  // A 450 ms hold on the top opens edit mode with the sheet at Top strip; on an island, it opens shut.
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

  // ★W1: a lone small one fills the row; in edit mode it keeps the left half, so the right one can be aimed at.
  // A new pick fades its face in (keyed on the pick, never on its figures).
  const halves = [pick[0], pick[1]]
  /** Chat's chanting takes over the emote widget it is drawn in; with none on top it doesn't show. */
  const watching = live && !editing
  const over = (at: TopWidget) => watching && <More v="Chant" at={at} chat={chat} Emote={EmoteStill} />
  const drawn = (id: TopWidget) => <>{face(id, x).top}{over(id)}</>
  const faceEl: ReactElement | null = !widgets
    ? null
    : isWide(pick[0]) || (!target && !pick[1])
      ? <div key={pick.join()} className="pulse-top-face">{drawn(pick[0])}</div>
      : <div key={pick.join()} className="pulse-top-face pulse-top-two">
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
            >{id ? drawn(id) : <span className="pulse-top-add">Add a small one</span>}</span>
          : <span key={i} className="pulse-top-half">{id ? drawn(id) : null}</span>)}
      </div>

  const shown = faceEl
    ? <div className="pulse-tube">{faceEl}</div>
    : <><EmoteTube mode={mode} payload={payload} backendUrl={backendUrl} chat={chat} spike={spike} still={top.still} />{over('tube')}</>

  // Your streamers' card goes under this box, never in it.
  const hold: HTMLAttributes<HTMLDivElement> | null = target
    ? { role: 'button', tabIndex: 0, 'aria-haspopup': 'dialog', 'aria-expanded': !!shelf, 'aria-label': 'The top of the panel. Opens Add to panel', onPointerDown: reset, onClick: tap(change), onKeyDown: press(change) }
    : watching && onEdit
      ? { role: 'group', tabIndex: 0, 'aria-label': 'The top of the panel. Hold to edit', onKeyDown: press(() => { fromTop.current = true; onEdit() }) }
      : null
  const box = (inner: ReactNode) => <div className="pulse-top-box" {...hold}>{inner}{watching && <More v="Vote" chat={chat} />}</div>

  // A new pick: the old top stays over the new one, pinned where it was, and fades out (SWAP_OUT_MS) instead of
  // vanishing; the new face fades in under it. Every widget, Across Twitch too, which draws
  // its own top. The old one keeps its key, so it keeps its DOM. Reduced motion: the tops just swap.
  const reducedSwap = useReducedMotion()
  const topKey = pick.join()
  const nowTop = (
    <div key={topKey} className="pulse-top-now">
      {pick[0] === 'across'
        ? <AcrossSpot chat={chat} editing={editing} box={box} payload={payload} backendUrl={backendUrl} tab={top.across} onTab={across => setTop({ ...top, across })} />
        : box(shown)}
    </div>
  )
  const lastTop = useRef<ReactElement | null>(null)
  const [topAt, setTopAt] = useState(topKey)
  const [leaving, setLeaving] = useState<ReactElement | null>(null)
  if (topAt !== topKey) {
    setTopAt(topKey)
    const old = lastTop.current
    // Read before this pick draws: where the old top sits, from the same positioned parent it is pinned to.
    const at = root.current?.querySelector<HTMLElement>('.pulse-top-now .pulse-top-box')
    setLeaving(old && at && !reducedSwap
      ? cloneElement(old, { className: 'pulse-top-leaving', style: { left: at.offsetLeft, top: at.offsetTop, width: at.offsetWidth }, 'aria-hidden': true, inert: '' } as never)
      : null)
  }
  useLayoutEffect(() => { lastTop.current = nowTop })
  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(() => setLeaving(null), SWAP_OUT_MS)
    return () => clearTimeout(timer)
  }, [leaving])

  const tile = (id: TopWidget) => {
    const f = face(id, x)
    const on = pick.includes(id)
    const at = isWide(id) ? -1 : pick.indexOf(id)
    return (
      <button key={id} type="button" className="pulse-top-tile" aria-pressed={on} onClick={() => choose(id)}
        aria-label={at >= 0 ? `${NAMES[id]}, in the ${at ? 'right' : 'left'} half. Press to remove` : on ? `${NAMES[id]}, on top` : NAMES[id]}>
        <span className="pulse-top-mf"><span className="pulse-top-l1">{f.l1}</span><span className="pulse-top-l2">{f.l2}</span></span>
        <span className="pulse-top-gn"><b>{NAMES[id]}</b>{on ? <span className="pulse-top-tag"><span>{at < 0 ? 'On' : at ? 'Right' : 'Left'}</span></span> : null}</span>
      </button>
    )
  }

  return (
    <div ref={root} className="pulse-top" data-editing={editing ? '' : undefined}>
      {target ? (
        <button type="button" className="pulse-quiet-btn pulse-top-chg" aria-haspopup="dialog" aria-expanded={!!shelf} onClick={change}>
          Change top
          <svg viewBox="0 0 10 10" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 3.5 5 6.5l3-3" /></svg>
        </button>
      ) : null}
      {/* ★T1: a line above the top only while it has something to say: While you were away, live; Next moment in replay. */}
      {live
        ? watching && <More v="Away" payload={payload} spikes={spikes} onJump={onJump} />
        : spikes.length ? <More v="Next" payload={payload} spikes={spikes} onJump={onJump}
          faces={point => emoteRows(point.topEmotes, backendUrl)} Emote={EmoteStill} still={top.still} /> : null}
      {!gallery && failure}
      {leaving}{nowTop}
      {target && pick[0] === 'tube' ? (
        <div className="pulse-top-motion">
          <span>Emote tube</span>
          <ChoicePicker kind="density" groupLabel="Emote tube" options={MOTION} value={top.still ? 'still' : 'moving'} onChange={value => setTop({ ...top, still: value === 'still' })} />
        </div>
      ) : null}
      {gallery ? shelf.portal(
        <div className="pulse-top-gal" role="group" aria-label="Top strip">
          <div className="pulse-top-gtop">
            <ChoicePicker kind="density" groupLabel="Widget size" options={SIZES} value={size} onChange={setSize} />
            <span>{size === 'wide' ? 'Takes the whole top' : current === 'wide' ? 'Two side by side' : `Next: ${half ? 'right' : 'left'} half`}</span>
          </div>
          {failure}
          <div className="pulse-top-grid">{(size === 'wide' ? TOP_WIDE : TOP_SMALL).map(tile)}</div>
        </div>,
        shelf.el,
      ) : null}
    </div>
  )
}
