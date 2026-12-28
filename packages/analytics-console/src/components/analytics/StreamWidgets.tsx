/**
 * Three small answers under a live stream's graph: is chat louder than usual, how busy was each half hour, and
 * is the whole stream ahead of the channel's others. "Usual" is the backend's (ChannelUsual), from the channel's
 * earlier streams; without it nothing renders. A minute whose chat was not read is left out of every figure,
 * never counted as zero; a minute read with no messages stays a real 0.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { AnalyticsMinuteRollup, AnalyticsTopEmote, ChannelUsual } from '../../apiTypes.ts'
import { ConsoleEmoteImg } from './ConsoleEmoteImg.tsx'
import type { SessionChartModel } from './sessionSpChartModel.ts'

const MINUTE_MS = 60_000
/** Fewer recorded minutes than this say nothing about a stream. */
const MIN_RECORDED = 30
/** "Louder" is about now: minutes further back than this are not. */
const RECENT_MINUTES = 10
const VIOLET = '#a78bfa', AMBER = '#f59e0b', GREY = '#77777f', CARD = '#17171a'
const times = (x: number) => (x === 0 ? '0' : x < 0.05 ? '<0.1' : x < 9.95 ? x.toFixed(1) : String(Math.round(x))) + '×'
const short = (v: number) => (v < 999.5 ? String(Math.round(v)) : v < 999_500 ? (v / 1000).toFixed(v < 9950 ? 1 : 0) + 'K' : (v / 1e6).toFixed(1) + 'M')
const into = (m: number) => Math.floor(m / 60) + ':' + String(Math.floor(m % 60)).padStart(2, '0')

/** True while the usual read is out: the widgets hold their space, so their arrival moves nothing below them. */
export const ChannelUsualPending = createContext(false)

export interface StreamMinutes {
  /** Messages in each finished minute of the stream; null where chat was not read. */
  chat: (number | null)[]
  rows: (AnalyticsMinuteRollup | null)[]
  /** Epoch ms of the stream's minute 0. */
  baseMs: number
  recorded: number
  /** The newest minute is recent, so it may be called now. */
  current: boolean
}

/** The chart does not plot a minute with no chat and no viewers, so its measured 0 is read from the rollups. */
export function streamMinutes(model: SessionChartModel, nowMs: number, rollups: readonly AnalyticsMinuteRollup[] = []): StreamMinutes {
  const { startMs, stepMs, chat, coverage } = model.data
  const lead = Math.floor((startMs - model.originMs) / MINUTE_MS)
  const baseMs = startMs - lead * MINUTE_MS
  const out: StreamMinutes = { chat: [], rows: [], baseMs, recorded: 0, current: false }
  for (let i = 0; i < model.n; i += 1) {
    const ms = startMs + i * stepMs
    if (ms + MINUTE_MS > nowMs) break // still being counted
    const minute = Math.round((ms - baseMs) / MINUTE_MS), row = model.rows[i] ?? null, v = chat[i]!
    while (out.chat.length < minute) { out.chat.push(null); out.rows.push(null) }
    const read = coverage[i] !== 2 && Number.isFinite(v) && row?.signalObservations?.chat?.state !== 'missing'
    out.chat.push(read ? v : null)
    out.rows.push(row)
    if (read) out.recorded += 1
  }
  for (const row of rollups) {
    const ms = Date.parse(row.minuteTs), minute = Math.round((ms - baseMs) / MINUTE_MS)
    if (row.missing || row.chatCount !== 0 || row.signalObservations?.chat?.state === 'missing' || !(minute >= 0) || ms + MINUTE_MS > nowMs) continue
    while (out.chat.length <= minute) { out.chat.push(null); out.rows.push(null) }
    if (out.chat[minute] == null) { out.chat[minute] = 0; out.recorded += 1 }
  }
  out.current = nowMs - (baseMs + out.chat.length * MINUTE_MS) <= RECENT_MINUTES * MINUTE_MS
  return out
}

/** The mean of the last three recorded minutes over usual, or null when none is recent. */
export function louderThanUsual(chat: readonly (number | null)[], perMinute: number): number | null {
  const last = chat.slice(-RECENT_MINUTES).filter(v => v != null).slice(-3)
  return last.length ? last.reduce((a, b) => a + b, 0) / last.length / perMinute : null
}

export interface HalfHour { from: number; to: number; /** Busiest minute over usual; null when none was recorded. */ x: number | null; at: number; emote: string | null }

/** The last seven half hours of the stream, oldest first; those before it started have from < 0. */
export function halfHours({ chat, rows }: StreamMinutes, perMinute: number): HalfHour[] {
  const last = Math.floor((chat.length - 1) / 30)
  return Array.from({ length: 7 }, (_, i) => {
    const from = (last - 6 + i) * 30, to = Math.min(chat.length, from + 30)
    let at = -1
    const sum = new Map<string, number>()
    for (let m = Math.max(0, from); m < to; m += 1) {
      const v = chat[m]
      if (v != null && (at < 0 || v > chat[at]!)) at = m
      for (const [key, n] of Object.entries(rows[m]?.emotes ?? {})) {
        // minute keys are provider:id:name, and the id can be missing
        const part = key.split(':'), k = `${part[0]}:${part.slice(2).join(':')}`.toLowerCase()
        if (part.length > 2) sum.set(k, (sum.get(k) ?? 0) + n)
      }
    }
    const top = [...sum].sort((a, b) => b[1] - a[1])[0]
    return { from, to, x: at < 0 ? null : chat[at]! / perMinute, at, emote: top && top[1] > 0 ? top[0] : null }
  })
}

export interface AheadSums {
  /** Messages added up, over the minutes this stream recorded, on both sides. */
  me: number[]
  us: number[]
  /** First minute with something to compare. */
  first: number
  /** The usual runs out before the stream does: the comparison ends here. */
  cut: boolean
}

export function aheadOfUsual(chat: readonly (number | null)[], usual: ChannelUsual): AheadSums | null {
  const slots = usual.slots ?? [], step = usual.slotMinutes ?? 0
  const n = Math.min(chat.length, slots.length * step)
  const out: AheadSums = { me: [], us: [], first: -1, cut: n < chat.length }
  let a = 0, b = 0, compared = 0
  for (let m = 0; m < n; m += 1) {
    const v = chat[m]
    if (v != null) { a += v; b += slots[Math.floor(m / step)]!.chatPerMinute; compared += 1 }
    out.me.push(a)
    out.us.push(b)
    if (out.first < 0 && b > 0) out.first = m
  }
  return compared < MIN_RECORDED || out.first < 0 ? null : out
}

function Widget({ name, children }: { name: string; children?: ReactNode }) {
  return <figure><div className="swg-b">{children}</div><figcaption>{name}</figcaption></figure>
}

/** ½ to 8 times usual on a ruler; amber above usual. */
function Ruler({ x }: { x: number | null }) {
  const n = 21, p = x == null ? -1 : Math.max(0, Math.min(1, (Math.log2(Math.max(0.01, x)) + 1) / 4))
  return (
    <div className="swg-u">
      <div><strong>{x == null ? '–' : times(x)}</strong>{x == null ? 'no chat read just now' : 'its usual chat'}</div>
      <div className="swg-r" aria-hidden="true">
        {Array.from({ length: n }, (_, i) => {
          const y = 1 - i / (n - 1)
          return <i key={i} className={i % 5 ? undefined : 'm'} style={{ background: y <= p ? (y > 0.25 ? AMBER : VIOLET) : '#34343a' }}>{i % 5 ? null : <em>{['8×', '4×', '2×', '1×', '½'][i / 5]}</em>}</i>
        })}
      </div>
    </div>
  )
}

function HalfHours({ minutes, perMinute, emotes, onZoom }: { minutes: StreamMinutes; perMinute: number; emotes: readonly AnalyticsTopEmote[]; onZoom(startMs: number, endMs: number): void }) {
  const cells = useMemo(() => halfHours(minutes, perMinute), [minutes, perMinute])
  const pics = useMemo(() => new Map(emotes.map(e => [`${e.provider ?? 'other'}:${e.name}`.toLowerCase(), e])), [emotes])
  const best = cells.reduce((p, c) => ((c.x ?? -1) > (p.x ?? -1) ? c : p))
  const first = Math.max(0, cells[0]!.from)
  const ms = (m: number) => minutes.baseMs + m * MINUTE_MS
  return (
    <>
      <p>{best.x == null ? 'No chat read in these half hours.' : best.x === 0 ? 'No messages in these half hours.' : <>{first ? `Since ${into(first)}, loudest at ` : 'Loudest at '}<b>{into(best.at)}</b>.</>}</p>
      <div className="swg-h">
        {cells.map((c, i) => {
          const pic = c.emote ? pics.get(c.emote) : undefined
          const now = i === 6 && minutes.current, when = now ? `Now, since ${into(c.from)}` : into(c.from)
          return (
            <button key={c.from} type="button" disabled={c.x == null} className={(c.x ?? 0) >= 2 ? 'hot' : undefined}
              aria-label={c.from < 0 ? 'Before the stream' : c.x == null ? `${when}, no chat read` : `${when}, busiest minute ${times(c.x)} usual${pic ? `, top emote ${pic.name}` : ''}. Zoom the graph here`}
              onClick={() => onZoom(ms(c.from), ms(c.to))}>
              <span>{c.from < 0 ? '' : now ? 'Now' : into(c.from)}</span>
              {pic ? <ConsoleEmoteImg src={pic.imageUrl} name={pic.name} width={28} height={28} fallbackClassName="swg-e" /> : <i />}
              <b>{c.x == null ? '–' : times(c.x)}</b>
            </button>
          )
        })}
      </div>
    </>
  )
}

/** Messages added up, against the channel's earlier streams at the same minutes. */
function Ahead({ sums, current }: { sums: AheadSums; current: boolean }) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(0), [picked, setPicked] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    setW(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const n = sums.me.length, end = n - 1, clamp = (m: number) => Math.max(sums.first, Math.min(end, Math.round(m)))
  const t = picked == null ? end : clamp(picked), me = sums.me[t]!, us = sums.us[t]!, up = Math.round((me / us - 1) * 100)
  const h = 66, hi = Math.max(sums.me[end]!, sums.us[end]!), x = (i: number) => (i / end) * (w - 5), y = (v: number) => 5 + (1 - v / hi) * (h - 5)
  const line = (v: number[]) => v.map((z, i) => (i % 4 === 0 || i === end ? `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(z).toFixed(1)}` : '')).join('')
  const move = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    setPicked(clamp(((e.clientX - r.left) / Math.max(1, w - 5)) * end))
  }
  const key = (e: KeyboardEvent) => {
    const by = ({ ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -30, PageUp: 30, Home: -n, End: n } as Record<string, number>)[e.key]
    if (!by) return
    e.preventDefault()
    const next = clamp(t + by)
    setPicked(next === end ? null : next)
  }
  const much = Math.abs(up) < 4 ? null : `${Math.abs(up)}% ${up > 0 ? 'more' : 'less'}`
  const when = picked != null ? `at ${into(t)}` : sums.cut || !current ? `by ${into(n)}` : 'by now'
  return (
    <>
      <p>{much ? <><b>{much}</b> chat than usual</> : 'About as chatty as usual'} {when}.</p>
      <div ref={box} className="swg-a" role="slider" tabIndex={0} aria-label="Compare at another minute" aria-valuemin={sums.first} aria-valuemax={end} aria-valuenow={t}
        aria-valuetext={`${much ? `${much} chat than usual` : 'About as chatty as usual'} ${when}. This stream ${short(me)} messages, usual ${short(us)}`}
        onKeyDown={key} onPointerDown={move} onPointerMove={move} onPointerLeave={e => { if (e.pointerType === 'mouse') setPicked(null) }} onBlur={() => setPicked(null)}>
        {w > 0 && (
          <svg width={w} height={h} aria-hidden="true">
            <path d={line(sums.us)} fill="none" stroke={GREY} strokeWidth="2" strokeDasharray="2 5" strokeLinecap="round" />
            <path d={line(sums.me)} fill="none" stroke={VIOLET} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            {picked != null && <path d={`M${x(t)} 0V${h}`} stroke="#b4b4bb" strokeOpacity=".45" />}
            <circle cx={x(t)} cy={y(us)} r="3.5" fill={GREY} stroke={CARD} strokeWidth="2" />
            <circle cx={x(t)} cy={y(me)} r="4.5" fill={VIOLET} stroke={CARD} strokeWidth="2" />
          </svg>
        )}
      </div>
      <div className="swg-k"><span><i style={{ background: VIOLET }} />This stream {short(me)}</span><span><i style={{ background: GREY }} />Usual {short(us)}</span></div>
    </>
  )
}

function usualFrom(streams: number, days: number): string {
  return `Usual is from ${streams} of this channel’s earlier streams, past ${days === 1 ? 'day' : `${days} days`}.`
}

export function StreamWidgets({ model, rollups, usual, topEmotes, onZoom }: { model: SessionChartModel; rollups?: readonly AnalyticsMinuteRollup[]; usual?: ChannelUsual | null; topEmotes?: readonly AnalyticsTopEmote[]; onZoom(startMs: number, endMs: number): void }) {
  const pending = useContext(ChannelUsualPending)
  // When minutes stop arriving nothing else re-renders this, and "now" has to run out.
  const [nowMs, setNowMs] = useState(Date.now)
  useEffect(() => {
    setNowMs(Date.now())
    const id = setInterval(() => setNowMs(Date.now()), MINUTE_MS)
    return () => clearInterval(id)
  }, [model])
  const minutes = useMemo(() => streamMinutes(model, nowMs, rollups), [model, nowMs, rollups])
  const perMinute = usual?.state === 'ready' ? usual.chatPerMinute : undefined
  const ahead = useMemo(() => (usual && perMinute ? aheadOfUsual(minutes.chat, usual) : null), [minutes, usual, perMinute])
  if (minutes.recorded < MIN_RECORDED) return null
  if (!usual || !perMinute) {
    return pending ? (
      <div className="swg swg-wait" aria-hidden="true">
        <div className="swg-g"><Widget name=" " /><Widget name=" " /><Widget name=" " /></div>
        <p className="swg-n">{usualFrom(20, 30)}</p>
      </div>
    ) : null
  }
  return (
    <section className="swg" aria-label="This stream against usual">
      <div className="swg-g">
        <Widget name="Louder than usual"><Ruler x={minutes.current ? louderThanUsual(minutes.chat, perMinute) : null} /></Widget>
        <Widget name="Busiest minute, each half hour"><HalfHours minutes={minutes} perMinute={perMinute} emotes={topEmotes ?? []} onZoom={onZoom} /></Widget>
        <Widget name="Ahead of usual">{ahead ? <Ahead sums={ahead} current={minutes.current} /> : <p>Not enough matching minutes to compare.</p>}</Widget>
      </div>
      <p className="swg-n">
        {usualFrom(usual.streams, usual.windowDays)}
        {ahead?.cut ? ` Ahead of usual stops at ${into(ahead.me.length)}: there is no usual past that.` : ''}
        {minutes.recorded < minutes.chat.length ? ' Minutes with no chat read are left out.' : ''}
      </p>
    </section>
  )
}
