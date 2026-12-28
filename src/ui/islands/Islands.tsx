import { t } from '../uiText.ts'
/**
 * The Add sheet's extras (★I2-I6), each its own island in the live panel:
 * Versus usual, Chat range, Will it last?, Rising emotes and Stream calendar.
 * This file ships in content/islands.js, which the panel loads only once one is
 * added or the Add sheet, whose tiles it fills, is open (src/ui/PanelIslands.tsx). React, the bridge, the section card and the
 * emote image come from the content script (src/shared/islandsContract.ts);
 * the arithmetic is in islandsModel.ts.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { formatMomentOffset, deriveLiveStats, toLiveStatsInputFromExtension, type LiveViewerMetadata } from '@streampulse/pulse-core'
import { sendBackgroundMessage } from '../../content/bridge.ts'
import type { IslandsProps } from '../../shared/islandsContract.ts'
import type { ExtensionRollup, PastVodRow, PulsePayload } from '../../shared/messages.ts'
import { buildTwitchVodUrl } from '../../shared/pastVods.ts'
import type { PanelIsland } from '../../shared/storage.ts'
import { PulseEmoteImg } from '../PulseEmoteImg.tsx'
import { PulseSectionCard } from '../PulseSectionCard.tsx'
import { EASE_EXPO } from '../motion/curves.ts'
import { prefersReducedMotion } from '../motion/useReducedMotion.ts'
import { ISLAND_CLASS, ISLAND_NAME } from '../panelArrangeModel.ts'
import { topViewers } from '../viewerAvailability.ts'
import { FOLLOWS_CSS, FollowsIsland } from './FollowsIsland.tsx'
import {
  RANK_BINS,
  RANK_MINUTES,
  USUAL_MIN_STREAMS,
  calendarStreams,
  chatPerMinute,
  chatRank,
  emoteKey,
  formatSpan,
  listDays,
  median,
  pastOnly,
  rankWords,
  compareEmotes,
  recordedMinutes,
  streamCalendar,
  usualOf,
  willItLast,
  type CalendarStream,
  type ChatRank,
  type RisingEmote,
} from './islandsModel.ts'

const VIEWERS = '#22d3ee'
const CHAT = '#a78bfa'
const COMPACT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const STANDARD = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
const formatNumber = (value: number): string => (value >= 10_000 ? COMPACT : STANDARD).format(value)
const DAY_LABEL = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const wallClock = (at: number): string => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** Stream time, as the chart's own clock reads: "1:12:40", "12:40". */
const streamClock = (s: number) => formatMomentOffset(s).replace(/^0:0?/, '')

/** Past streams' rows: undefined while loading, null when they didn't load. The worker caches them for 5 minutes. */
function usePastRows(login: string, streamId: string | undefined, on: boolean): PastVodRow[] | null | undefined {
  const key = `${login}\n${streamId ?? ''}`
  const [state, setState] = useState<{ key: string; rows: PastVodRow[] | null }>()
  useEffect(() => {
    if (!on || !login) return
    let current = true
    sendBackgroundMessage({ type: 'LIST_PAST_VODS', login, liveStreamId: streamId, isLive: true }).then(
      result => { if (current) setState({ key, rows: 'type' in result && result.type === 'PAST_VODS' ? result.items : null }) },
      () => { if (current) setState({ key, rows: null }) },
    )
    return () => { current = false }
  }, [on, key])
  return state?.key === key ? state.rows : undefined
}

/** The time, a minute at a time, for the battery and the calendar. */
function useMinuteClock(on: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [on])
  return now
}

interface BatteryState { level: number; charging: boolean; dischargingTime: number }
type BatteryManagerLike = BatteryState & EventTarget
type BatteryReading = BatteryState | 'unavailable' | undefined

/** The battery, kept current by its own events. 'unavailable' where the browser keeps it to itself (Firefox). */
function useBattery(on: boolean): BatteryReading {
  const [reading, setReading] = useState<BatteryReading>()
  useEffect(() => {
    if (!on) return
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManagerLike> }
    if (typeof nav.getBattery !== 'function') return setReading('unavailable')
    let manager: BatteryManagerLike | undefined
    let current = true
    const read = () => { if (current && manager) setReading({ level: manager.level, charging: manager.charging, dischargingTime: manager.dischargingTime }) }
    const events = ['levelchange', 'chargingchange', 'dischargingtimechange'] as const
    nav.getBattery().then(battery => {
      // Closed before the battery answered: nothing left to follow it for.
      if (!current) return
      manager = battery
      events.forEach(type => battery.addEventListener(type, read))
      read()
    }, () => { if (current) setReading('unavailable') })
    return () => {
      current = false
      events.forEach(type => manager?.removeEventListener(type, read))
    }
  }, [on])
  return reading
}

function Note({ children }: { children: ReactNode }) {
  return <p className="xs">{children}</p>
}

function RowsNote({ rows }: { rows: PastVodRow[] | null | undefined }) {
  return <Note>{rows === undefined ? 'Loading past streams…' : "Past streams didn't load. They'll try again when the panel reopens."}</Note>
}

interface UsualProps {
  payload: PulsePayload
  liveMetadata?: LiveViewerMetadata | null
  viewers: ReturnType<typeof usualOf>
  chat: ReturnType<typeof usualOf>
}

/** Now against the usual, viewers then chat. */
function useUsualFigures({ payload, liveMetadata, viewers, chat }: UsualProps) {
  const stats = useMemo(() => deriveLiveStats({ ...toLiveStatsInputFromExtension(payload), liveMetadata }), [payload, liveMetadata])
  return [
    { name: 'Viewers', say: 'Viewers', unit: '', color: VIEWERS, usual: viewers, now: topViewers(stats, liveMetadata, false).count },
    { name: 'Chat/min', say: 'Chat', unit: ' a minute', color: CHAT, usual: chat, now: stats.chatPerMin5m },
  ].map(f => ({ ...f, ratio: f.usual && f.now != null ? f.now / f.usual.value : null }))
}

function VersusUsual(props: UsualProps) {
  const figure = useUsualFigures(props)
  if (!props.viewers && !props.chat) return <Note>Not enough streams yet. Versus usual needs {USUAL_MIN_STREAMS} past streams.</Note>
  // ★2A (11 Dec): the figures first, now and usual. A full bar is twice the usual; the tick is the usual.
  const figures = figure.map(f => {
    const { ratio } = f
    return {
      ...f,
      shown: f.now == null ? '—' : STANDARD.format(Math.round(f.now)),
      usual: f.usual && formatNumber(Math.round(f.usual.value)),
      // ★L1: below the usual as a share, past it as a multiple.
      vs: ratio == null ? '' : ratio < 1 ? `${Math.round(ratio * 100)}% of usual` : `${ratio.toFixed(1)}× usual`,
    }
  })
  const label = figures.map(f => `${f.say} ${f.shown}${f.unit}, ${f.usual ? `usual ${f.usual}${f.vs ? `, ${f.vs}` : ''}` : 'no usual yet'}.`).join(' ')
  return (
    <div role="img" aria-label={label}>
      {figures.map(f => (
        <div key={f.name} className="xvb">
          <p className="xt">{f.name} <b>{f.shown}</b> · {f.usual ? `usual ${f.usual}` : 'no usual yet'}<span>{f.vs}</span></p>
          <div className="xtr"><i style={{ width: `${Math.min(100, (f.ratio ?? 0) * 50)}%`, background: f.color }} />{f.usual ? <b /> : null}</div>
        </div>
      ))}
    </div>
  )
}

/** How many minutes had each amount of chat; the last full minute's bar is bright. */
function Bars({ rank: { bins = [], count, step }, on, off }: { rank: ChatRank; on: string; off?: string }) {
  const most = Math.max(...bins)
  return bins.map((n, i) => {
    const h = Math.max(n ? 2 : 0, (n / most) * 58)
    return <rect key={i} className={i === Math.floor(count! / step!) ? on : off} x={(i * 12.56 + 1).toFixed(1)} y={(76 - h).toFixed(1)} width="10.6" height={h.toFixed(1)} rx="1.5" />
  })
}

/** The panel's minutes, the whole stream's when it has them (live polls carry the last hour). */
function rankedMinutes(payload: PulsePayload): { minutes: ExtensionRollup[]; whole: boolean } {
  if (!payload.fullRollups?.length) return { minutes: payload.rollups, whole: false }
  const byOffset = new Map<number, ExtensionRollup>()
  for (const rollup of [...payload.fullRollups, ...payload.rollups]) byOffset.set(rollup.offsetSeconds, rollup)
  return { minutes: [...byOffset.values()], whole: true }
}

/** ★2A (11 Dec): this stream's minutes by chat, this minute marked and the busiest named. */
function ChatRange({ rank, whole, offset, onJump }: { rank: ChatRank; whole: boolean; offset?: number; onJump?: IslandsProps['onJump'] }) {
  const { share, count, busiest, bins, step } = rank
  if (share == null || count == null || !busiest || !bins || !step) {
    return <Note>Ranks the last full minute once {RANK_MINUTES} minutes are recorded. {rank.minutes} so far.</Note>
  }
  const x = (value: number) => (value / step / RANK_BINS) * 314
  const at = x(count)
  const left = at > 157
  // Name the recorded minute if a gap has made the latest sample stale.
  const sample = offset != null && rank.latestOffset != null && offset - rank.latestOffset >= 120
    ? streamClock(rank.latestOffset) : 'Last full min'
  const peak = `${formatNumber(busiest.count)} at ${streamClock(busiest.offsetSeconds)}`
  return (
    <>
      <p className="xrh">{rankWords(share, whole ? 'so far' : 'in the last hour')}</p>
      <svg className="xhi" viewBox="0 0 314 92" role="img" aria-label={`${sample}, ${formatNumber(count)} messages.`}>
        <Bars rank={rank} on="on" />
        <path className="xb0" d="M0 76.5H314" />
        <path className="xbd" d={`M${x(busiest.count).toFixed(1)} 14V72`} />
        <g className="xnw" style={{ transform: `translateX(${at.toFixed(1)}px)` }}>
          <path d="M0 10V76" />
          <text x={left ? -4 : 4} y="12" textAnchor={left ? 'end' : undefined}>{sample} · {formatNumber(count)}</text>
        </g>
        <text className="xhx" y="89">0</text>
        <text className="xhx" x="314" y="89" textAnchor="end">{formatNumber(step * RANK_BINS)} chat/min</text>
      </svg>
      {onJump
        ? <button type="button" className="pulse-link-btn" onClick={() => onJump(busiest.offsetSeconds)}>Replay peak · {peak} ↗</button>
        : <p className="xft">Busiest · {peak}</p>}
      <p className="xft">Each bar: how many minutes {whole ? 'of this stream' : 'in the last hour'} had that much chat.</p>
    </>
  )
}

function WillItLastIsland({ payload, rows, battery, now }: { payload: PulsePayload; rows: PastVodRow[] | null | undefined; battery: BatteryReading; now: number }) {
  if (battery === 'unavailable') return <Note>This browser doesn't share the battery level, so there's nothing to measure.</Note>
  if (!battery) return <Note>Reading the battery…</Note>
  if (!rows) return <RowsNote rows={rows} />
  const lengths = pastOnly(rows, payload.streamId).flatMap(row => ((row.durationMinutes ?? 0) > 0 ? [row.durationMinutes!] : []))
  const usual = lengths.length >= USUAL_MIN_STREAMS ? median(lengths) : null
  const started = payload.startedAt ? Date.parse(payload.startedAt) : NaN
  if (usual == null) return <Note>Not enough streams yet. It needs {USUAL_MIN_STREAMS} past streams to know their usual length.</Note>
  if (!Number.isFinite(started)) return <Note>Waiting for this stream's start time.</Note>
  const last = willItLast(now, started, usual, battery.dischargingTime)
  const footer = <p className="xft">Usual length {formatSpan(usual * 60_000)}, from {lengths.length} past streams.</p>
  if (last.streamEnd <= now) return <><Note>This stream has run past its usual length, so there's no end to measure against.</Note>{footer}</>
  const share = (at: number) => `${(((at - now) / last.span) * 100).toFixed(1)}%`
  const level = `${Math.round(battery.level * 100)}%`
  return (
    <>
      <div className="xbars" style={{ '--end': share(last.streamEnd) } as CSSProperties}>
        <span className="xbl">Stream</span>
        <span className="xbt"><i className="str" style={{ width: share(last.streamEnd) }} /></span>
        <span className="xbe">ends ~{wallClock(last.streamEnd)}</span>
        <span className="xbl">Laptop</span>
        <span className="xbt">{last.batteryEnd != null ? <i className={last.short ? 'lo' : 'ok'} style={{ width: share(last.batteryEnd) }} /> : null}</span>
        <span className="xbe">{level} · {last.batteryEnd != null ? `~${wallClock(last.batteryEnd)}` : 'estimating'}</span>
        <span className="xax" aria-hidden="true"><span>now</span><span>{wallClock(now + last.span / 2)}</span><span>{wallClock(now + last.span)}</span></span>
      </div>
      {last.batteryEnd != null ? (
        <p className={last.short ? 'xv' : 'xv ok'}>
          {last.short
            ? `Plug in by about ${wallClock(last.batteryEnd)}. The battery runs out ${formatSpan(last.streamEnd - last.batteryEnd)} before this stream usually ends.`
            : `The battery should outlast this stream, with about ${formatSpan(last.batteryEnd - last.streamEnd)} to spare.`}
        </p>
      ) : null}
      {footer}
    </>
  )
}

/**
 * ★1A (11 Dec): each emote's last ten minutes and its gain, in the hub's
 * Trending motion: rows glide to their new place, a new one slides in and
 * lights once, a leaving one fades. None of it on the first draw, on a hidden
 * panel or under reduced motion.
 */
function RisingEmotes({ rising, backendUrl }: { rising: RisingEmote[]; backendUrl: string }) {
  const list = useRef<HTMLUListElement>(null)
  const drawn = useRef<Map<string, [number, HTMLElement]>>()
  useLayoutEffect(() => {
    const ul = list.current
    if (!ul) return
    const was = drawn.current
    const rows = new Map<string, [number, HTMLElement]>()
    for (const li of ul.children as HTMLCollectionOf<HTMLElement>) if (li.dataset.k) rows.set(li.dataset.k, [li.offsetTop, li])
    drawn.current = rows
    if (!was || !ul.offsetParent || prefersReducedMotion()) return
    for (const [key, [top, li]] of rows) {
      const old = was.get(key)
      if (!old) {
        li.classList.add('xfr')
        li.addEventListener('animationend', () => li.classList.remove('xfr'), { once: true })
        li.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE_EXPO })
      } else if (old[0] !== top) {
        li.animate([{ transform: `translateY(${old[0] - top}px)` }, { transform: 'none' }], { duration: 450, easing: EASE_EXPO })
      }
    }
    for (const [key, [top, li]] of was) {
      if (rows.has(key)) continue
      // React has taken it out: it fades where it stood.
      delete li.dataset.k
      li.style.cssText = `position:absolute;inset:${top}px 0 auto`
      ul.append(li)
      li.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).onfinish = () => li.remove()
    }
  })
  if (!rising.length) return <Note>Nothing is rising right now. Chat is using the same emotes as 5 minutes ago.</Note>
  return (
    <ul className="xtk" ref={list}>
      {rising.map(item => {
        const top = Math.max(...item.spark) * 1.08
        const ys = item.spark.map(uses => (19 - (uses / top) * 16).toFixed(1))
        const key = emoteKey(item.emote)
        return (
          <li key={key} data-k={key}>
            <PulseEmoteImg emote={item.emote} backendUrl={backendUrl} width={22} height={22} />
            <span className="xn"><b>{item.emote.name}</b>{item.isNew ? <span className="xnew">new</span> : null}</span>
            <svg viewBox="0 0 72 22" aria-hidden="true">
              <path d={`M${ys.map((y, i) => `${(3 + (i * 64) / 9).toFixed(1)} ${y}`).join('L')}`} />
              <circle cx="67" cy={ys[ys.length - 1]} r="2.6" />
            </svg>
            <span className="xg">+{formatNumber(item.gain)}</span>
          </li>
        )
      })}
    </ul>
  )
}

/** Past streams and, while it is live, this one. */
function streamsOf(payload: PulsePayload, rows: PastVodRow[], now: number): CalendarStream[] {
  const streams: CalendarStream[] = calendarStreams(rows, payload.streamId)
  const started = payload.startedAt ? Date.parse(payload.startedAt) : NaN
  if (payload.isLive && Number.isFinite(started)) streams.push({ startedAt: payload.startedAt!, minutes: (now - started) / 60_000, live: true })
  return streams
}

function StreamCalendarIsland({ payload, rows, now }: { payload: PulsePayload; rows: PastVodRow[] | null | undefined; now: number }) {
  if (!rows) return <RowsNote rows={rows} />
  const calendar = streamCalendar(streamsOf(payload, rows, now), new Date(now))
  const hours = (h: number) => formatSpan(h * 3_600_000)
  const startAt = calendar.usualStartMinutes
  const from = startAt == null ? null : new Date(2000, 0, 1, Math.floor(startAt / 60), startAt % 60)
    .toLocaleTimeString([], { hour: 'numeric', minute: startAt % 60 ? '2-digit' : undefined })
  return (
    <>
      <p className="xcs"><b>{calendar.streams}</b> streams · <b>{Math.round(calendar.hours)} h</b></p>
      <div className="xcg">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => <span key={index} className="wd" aria-hidden="true">{day}</span>)}
        {calendar.days.map(day => {
          const label = DAY_LABEL.format(day.date)
          const n = day.date.getDate()
          const classes = ['d', day.hours > 0 && 'on', day.today && 'today', !day.inRange && 'out', day.next && 'next'].filter(Boolean).join(' ')
          if (!day.inRange || day.hours <= 0) {
            const title = day.next ? `${label}: likely next stream` : day.inRange ? `${label}: no stream` : label
            return <span key={label} className={classes} title={title}>{n}</span>
          }
          const title = `${label}: ${hours(day.hours)}${day.live ? ', live now' : ''}`
          const style = { '--a': (0.28 + (0.62 * day.hours) / (calendar.maxHours || 1)).toFixed(2) } as CSSProperties
          return day.videoId
            ? <a key={label} className={classes} style={style} title={`${title}. Opens the stream.`} aria-label={`${title}. Opens the stream.`} href={buildTwitchVodUrl(day.videoId)} target="_blank" rel="noopener noreferrer">{n}</a>
            : <span key={label} className={classes} style={style} title={title}>{n}</span>
        })}
      </div>
      <p className="xhb">
        {calendar.usualDays.length && calendar.nextLikely
          ? <>Usually <b>{listDays(calendar.usualDays)}</b>{from ? `, from about ${from}` : ''}. Next likely <b>{DAY_LABEL.format(calendar.nextLikely)}</b>.</>
          : 'No weekly pattern yet: a usual day needs 2 streams on that weekday.'}
      </p>
      <p className="xft">Brighter is a longer stream.{calendar.days.some(day => day.next) && ' The dashed day is the likely next one.'}</p>
    </>
  )
}

const Art = ({ children, box = '0 0 110 46', fit = 'none' }: { children: ReactNode; box?: string; fit?: string }) =>
  <svg viewBox={box} preserveAspectRatio={fit}>{children}</svg>

/** As on the card: a full bar is twice the usual, so the line in the middle is the usual. */
function UsualTile(props: UsualProps) {
  return (
    <Art>
      {useUsualFigures(props).map((f, i) => f.ratio != null && <g key={i}><rect y={8 + i * 20} width="110" height="9" rx="4" /><rect y={8 + i * 20} width={Math.min(2, f.ratio) * 55} height="9" rx="4" style={{ fill: f.color }} /></g>)}
      <path d="M55 3v40" stroke="#fff" strokeWidth="1.5" />
    </Art>
  )
}

const RISE_NOTE = "Off earlier lists, we count the lowest entry to avoid overstating gains. New means absent from all five."

export function Islands({ shown, tiles, payload, liveMetadata, backendUrl, onJump, onHide }: IslandsProps) {
  const on = (id: PanelIsland) => shown.includes(id) || !!tiles?.boxes.some(([tile]) => tile === id)
  const battery = useBattery(on('last'))
  const power = battery && battery !== 'unavailable' ? battery : null
  const timed = on('calendar') || (on('last') && power?.charging === false)
  const rows = usePastRows(payload.login, payload.streamId, on('usual') || timed)
  const now = useMinuteClock(timed)
  // With no body the card is its title row alone (★E1).
  const island = (id: PanelIsland, meta: ReactNode, body: ReactNode) => (
    <PulseSectionCard key={id} className={`pulse-x-island ${ISLAND_CLASS[id]}`} title={t(ISLAND_NAME[id])} meta={<span className="xmeta">{meta}</span>}>
      {body == null ? null : <div className="xbody">{body}</div>}
    </PulseSectionCard>
  )
  const past = rows ?? []
  const usual = { payload, liveMetadata, viewers: usualOf(past, payload.streamId, row => row.avgViewers), chat: usualOf(past, payload.streamId, chatPerMinute) }
  /** An extra's tile in the Add sheet: this stream's own figures, or in a few words why there are none yet. */
  const tile = (id: PanelIsland): ReactNode => {
    const note = (text: string, n = 0) => <small>{t(text).replace('{n}', `${n}`)}</small>
    if (!rows && (id === 'usual' || id === 'calendar')) return note(rows === null ? "Past streams didn't load" : 'Loading past streams…')
    switch (id) {
      case 'usual': return !usual.viewers && !usual.chat ? note('Needs {n} past streams', USUAL_MIN_STREAMS) : <UsualTile {...usual} />
      case 'range': {
        const rank = chatRank(rankedMinutes(payload).minutes)
        return rank.bins ? <Art box="0 17 314 60"><Bars rank={rank} on="xc on" off="xc" /></Art> : note('Needs {n} minutes of chat', RANK_MINUTES)
      }
      case 'rising': {
        const rising = compareEmotes(recordedMinutes(rankedMinutes(payload).minutes), 2)
        if (typeof rising === 'string') return note('Needs {n} minutes of chat', 10)
        return rising.length ? rising.map(item => (
          <span key={emoteKey(item.emote)}><PulseEmoteImg emote={item.emote} backendUrl={backendUrl} width={26} height={26} />+{formatNumber(item.gain)}</span>
        )) : note('Nothing rising right now')
      }
      case 'calendar': return (
        <Art fit="xMinYMid">{streamCalendar(streamsOf(payload, past, now), new Date(now)).days.slice(-21).map((day, i) =>
          <rect key={i} x={(i % 7) * 15} y={Math.floor(i / 7) * 16} width="12" height="12" rx="3" style={day.hours > 0 ? { fill: '#7c5cd6' } : undefined} />)}</Art>
      )
      case 'last': return power && <span>{Math.round(power.level * 100)}%</span>
      default: return note('See who you follow is live')
    }
  }
  return (
    <>
      {tiles?.boxes.map(([id, box]) => tiles.portal(tile(id), box, id))}
      <style>{shown.includes('follows') ? ISLANDS_CSS + FOLLOWS_CSS : ISLANDS_CSS}</style>
      {shown.map(id => {
        switch (id) {
          case 'follows': return <FollowsIsland key={id} onHide={onHide} />
          case 'usual': {
            if (!rows) return island(id, null, <RowsNote rows={rows} />)
            const { viewers, chat } = usual
            // E11: one header; with the counts apart it names the smaller, so it never says more than is true.
            const counted = Math.min(viewers?.streams ?? Infinity, chat?.streams ?? Infinity)
            return island(id, Number.isFinite(counted) ? `middle of ${counted} past streams` : null,
              <VersusUsual {...usual} />)
          }
          case 'range': {
            const { minutes, whole } = rankedMinutes(payload)
            const rank = chatRank(minutes)
            return island(id, whole ? `this stream, ${rank.minutes} min` : 'last hour', <ChatRange rank={rank} whole={whole} offset={payload.currentOffsetSeconds} onJump={onJump} />)
          }
          case 'last': return power?.charging
            ? island(id, 'plugged in', null)
            : island(id, power ? 'on battery' : null, <WillItLastIsland payload={payload} rows={rows} battery={battery} now={now} />)
          // ★E1: one row until two 5-minute spans are recorded, then the full card.
          case 'rising': {
            const samples = recordedMinutes(rankedMinutes(payload).minutes)
            const rising = compareEmotes(samples, 6)
            return island(id, <span title={RISE_NOTE}>last 5 min vs the 5 before</span>, <>
              {typeof rising === 'string' ? <Note>{rising}</Note> : <RisingEmotes rising={rising} backendUrl={backendUrl} />}
            </>)
          }
          case 'calendar': return island(id, 'last 30 days', <StreamCalendarIsland payload={payload} rows={rows} now={now} />)
          default: return null
        }
      })}
    </>
  )
}

/** Ported from the Panel simplified board's Call 4, in the panel's colours; Versus usual, Chat range and Rising emotes from the round 2 board (11 Dec). */
const ISLANDS_CSS = `
.pulse-x-island .xmeta { font-size: 11px; color: #929293; white-space: nowrap; }
.pulse-x-island .xbody { min-width: 0; }
.pulse-x-island p { margin: 0; }
.pulse-x-island .xs { font-size: 11px; color: #929293; line-height: 1.4; text-wrap: pretty; }
.pulse-x-island .xft { margin-top: 8px; font-size: 11px; color: #929293; text-wrap: pretty; }
.pulse-x-island .xvb + .xvb { margin-top: 12px; }
.pulse-x-island .xt { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 6px; color: #a3a3a4; font-size: 11.5px; font-weight: 600; white-space: nowrap; }
.pulse-x-island .xt b { color: #fafafc; font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; }
.pulse-x-island .xt span { margin-left: auto; color: #fafafc; font-size: 12.5px; font-weight: 700; }
.pulse-x-island .xtr { position: relative; height: 10px; margin-top: 6px; border-radius: 5px; background: rgb(255 255 255 / .05); }
.pulse-x-island .xtr i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 5px; transition: width .3s var(--pulse-ease-expo); }
.pulse-x-island .xtr b { position: absolute; left: 50%; top: -4px; bottom: -4px; width: 2px; margin-left: -1px; border-radius: 1px; background: #fafafc; }
.pulse-x-island .xrh { font-size: 15px; font-weight: 700; color: #fafafc; }
.pulse-x-island .xhi { display: block; width: 100%; height: auto; margin-top: 6px; overflow: visible; font-size: 10.5px; font-weight: 700; }
.pulse-x-island .xhi rect { fill: ${CHAT}; opacity: .38; }
.pulse-x-island .xhi .on { opacity: 1; }
.pulse-x-island .xhi text { fill: #fafafc; }
.pulse-x-island .xhi .xhx { fill: #6d6d6e; font-size: 10px; font-weight: 400; }
.pulse-x-island .xb0 { stroke: #2b2b2c; }
.pulse-x-island .xbd { stroke: #c9c9ca; stroke-dasharray: 2 2; }
.pulse-x-island .xnw { transition: transform .45s var(--pulse-ease-expo); }
.pulse-x-island .xnw path { stroke: #fafafc; stroke-width: 2; }
.pulse-x-island .xtk { position: relative; list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.pulse-x-island .xtk li { position: relative; display: grid; grid-template-columns: 22px minmax(0, 1fr) 72px 44px; gap: 8px; align-items: center; height: 36px; padding: 0 6px; margin: 0 -6px; border-radius: 8px; color: #fafafc; }
.pulse-x-island .xtk img { width: 22px; height: 22px; object-fit: contain; }
.pulse-x-island .xn { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
.pulse-x-island .xnew { margin-left: 6px; color: #929293; font-size: 11px; font-weight: 600; }
.pulse-x-island .xtk svg { display: block; width: 72px; height: 22px; }
.pulse-x-island .xtk path { fill: none; stroke: #8c8c8d; stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; }
.pulse-x-island .xtk circle { fill: #34d399; }
.pulse-x-island .xg { color: #34d399; font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; text-align: right; }
.pulse-x-island .xfr::before { content: ''; position: absolute; inset: 0; border-radius: 8px; background: rgb(52 211 153 / .07); box-shadow: inset 0 0 0 1px rgb(52 211 153 / .32); pointer-events: none; animation: xfr 3s linear both; }
@keyframes xfr { 0% { opacity: 0 } 6%, 80% { opacity: 1 } 100% { opacity: 0 } }
.pulse-x-island .xbars { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; column-gap: 8px; row-gap: 7px; align-items: center; }
.pulse-x-island .xbl { font-size: 11.5px; color: #a3a3a4; }
.pulse-x-island .xbt { position: relative; height: 10px; border-radius: 3px; background: rgb(255 255 255 / .05); }
.pulse-x-island .xbt i { position: absolute; left: 0; top: 0; bottom: 0; max-width: 100%; border-radius: 3px; }
.pulse-x-island .xbt i.str { background: rgb(255 255 255 / .32); }
.pulse-x-island .xbt i.lo { background: #fbbf24; }
.pulse-x-island .xbt i.ok { background: #34d399; }
.pulse-x-island .xbt::after { content: ''; position: absolute; left: var(--end); top: -3px; bottom: -3px; border-left: 1px dashed rgb(255 255 255 / .55); }
.pulse-x-island .xbe { font-size: 11px; color: #929293; white-space: nowrap; font-variant-numeric: tabular-nums; }
.pulse-x-island .xax { grid-column: 2; display: flex; justify-content: space-between; font-size: 11px; color: #929293; font-variant-numeric: tabular-nums; margin-top: -2px; }
.pulse-x-island .xv { display: flex; gap: 7px; align-items: baseline; margin-top: 10px; font-size: 12px; color: #fafafc; text-wrap: pretty; }
.pulse-x-island .xv::before { content: ''; flex: none; width: 7px; height: 7px; border-radius: 50%; background: #fbbf24; translate: 0 -1px; }
.pulse-x-island .xv.ok::before { background: #34d399; }
.pulse-x-island .xcs { display: flex; align-items: baseline; gap: 6px; margin: -2px 0 9px; font-size: 11.5px; color: #929293; }
.pulse-x-island .xcs b { color: #fafafc; font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; }
.pulse-x-island .xcg { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.pulse-x-island .xcg .wd { text-align: center; color: #929293; font-size: 11px; }
.pulse-x-island .xcg .d { height: 26px; border-radius: 6px; display: grid; place-items: center; font-size: 11px; color: #929293; background: rgb(255 255 255 / .03); font-variant-numeric: tabular-nums; text-decoration: none; }
.pulse-x-island .xcg .d.on { color: #fff; font-weight: 600; background: rgba(var(--pulse-accent-rgb, 139, 92, 246), var(--a)); }
.pulse-x-island .xcg a.d:hover { box-shadow: inset 0 0 0 1px rgb(255 255 255 / .35); }
.pulse-x-island .xcg a.d:focus-visible { outline: 2px solid var(--pulse-accent-soft, #c4b5fd); outline-offset: 1px; }
.pulse-x-island .xcg .d.today { box-shadow: 0 0 0 1.5px var(--pulse-accent-soft, #c4b5fd); }
.pulse-x-island .xcg .d.out { background: none; }
.pulse-x-island .xcg .d.next { outline: 1px dashed var(--pulse-accent-soft, #c4b5fd); outline-offset: -1px; color: #a3a3a4; }
.pulse-x-island .xhb { margin-top: 9px; font-size: 11.5px; color: #929293; text-wrap: pretty; }
.pulse-x-island .xhb b { color: #fafafc; font-weight: 600; }
`
