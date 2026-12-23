/**
 * Direction B3, the replay. One picture, one caption, one card, one line: the stream's timeline. Pick a moment and
 * the playhead travels to it, the clip lands five seconds early and plays through the moment, and chat arrives on
 * the clip's own clock (ChatLine.at). Jump in VOD rewinds to the landing. Reduced motion: every change is instant
 * and nothing plays until the visitor presses Play.
 *
 * Clips load on demand only (a pick, the Replay button, or a hover that lasts); without one (no manifest, a clip
 * that fails, or the failed state) the same replay runs its chat over the poster.
 */
import {startTransition, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent} from 'react'
import {
  MOMENTS, MINUTES, PEAK, STREAM_MINUTES, STREAM_SECONDS, DEFAULT_MOMENT, CLIP_BEFORE, CLIP_AFTER, LENGTH,
  momentById, clock, spoken, fmt, type ChatLine, type MomentId,
} from './moments'
import {BrandMark} from '../../BrandMark'
import {MEDIA} from './media.gen'
import {EMOTE} from './emotes'
import './replay.css'
type State = 'ready' | 'loading' | 'failed'

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect
const CLIP = CLIP_BEFORE + CLIP_AFTER
/** The minutes each moment's rise covers on the timeline (the shared data's shapes). */
const WINDOWS: Record<MomentId, readonly [number, number]> = {curious: [1, 4], nearmiss: [70, 74], collapse: [95, 101], stare: [174, 179]}
/** How long the playhead travels; the replay starts as it lands. */
const TRAVEL_MS = 600
/** Jump in VOD holds on the landing this long before it plays. */
const HOLD_MS = 600
/** A clip that has not shown a frame by then is given up for the poster. */
const GIVE_UP_MS = 2500
/** A hover this long fetches the moment's clip. */
const WARM_MS = 280

const pct = (minute: number) => ((minute + 0.5) / STREAM_MINUTES) * 100
const easeOut = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t))
const sortedLines = (id: MomentId) => [...momentById(id).lines].sort((a, b) => a.at - b.at)
const linesAt = (lines: readonly ChatLine[], t: number) => lines.filter(l => CLIP_BEFORE + l.at <= t + 1e-3).length
const clipStartOf = (id: MomentId) => MEDIA.moments[id].clipStart ?? momentById(id).second - CLIP_BEFORE

// ---------- the timeline's shape ----------

/** Height of each minute as a share of the graph, from the top: a power curve keeps the baseline low and the peaks tall. */
const LEVEL = (() => {
  const inWindow = (m: number) => Object.values(WINDOWS).some(([a, b]) => m >= a && m <= b)
  return MINUTES.map((v, m) => {
    const s = inWindow(m) ? v : (MINUTES[m - 1] ?? v) * 0.25 + v * 0.5 + (MINUTES[m + 1] ?? v) * 0.25
    return 1 - Math.pow(s / PEAK, 1.5) * 0.9
  })
})()

/** One smooth line through the minutes (Catmull-Rom), and the area under it. View box 0 0 180 100. */
const SHAPE = (() => {
  const p = LEVEL.map((y, m) => [m + 0.5, y * 100] as const)
  const n = (v: number) => Math.round(v * 100) / 100
  let d = `M0 ${n(p[0]![1])}L${n(p[0]![0])} ${n(p[0]![1])}`
  for (let i = 0; i < p.length - 1; i += 1) {
    const a = p[i - 1] ?? p[i]!
    const b = p[i]!
    const c = p[i + 1]!
    const e = p[i + 2] ?? c
    d += `C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6)} ${n(c[0] - (e[0] - b[0]) / 6)} ${n(c[1] - (e[1] - b[1]) / 6)} ${n(c[0])} ${n(c[1])}`
  }
  d += `L180 ${n(p[p.length - 1]![1])}`
  return {line: d, area: `${d}L180 100L0 100Z`}
})()

// ---------- small pieces ----------

const PlayIcon = () => <svg aria-hidden="true" focusable="false" width="12" height="12" viewBox="0 0 12 12"><path d="M3 1.8v8.4L10 6z" fill="currentColor" /></svg>
const PauseIcon = () => <svg aria-hidden="true" focusable="false" width="12" height="12" viewBox="0 0 12 12"><path d="M2.5 1.5h2.4v9H2.5zM7.1 1.5h2.4v9H7.1z" fill="currentColor" /></svg>

/** A number that counts to its new value (450 ms, ease-out); React renders only the first value, so it never fights the count. */
function Count({value, reduced, format = String}: {value: number; reduced: boolean; format?: (n: number) => string}) {
  const el = useRef<HTMLSpanElement>(null)
  const [first] = useState(value)
  const prev = useRef(value)
  useBrowserLayoutEffect(() => {
    const node = el.current
    const from = prev.current
    prev.current = value
    if (!node || from === value) return undefined
    if (reduced) { node.textContent = format(value); return undefined }
    const t0 = performance.now()
    let raf = requestAnimationFrame(function step(now) {
      const k = Math.min(1, (now - t0) / 450)
      node.textContent = format(Math.round(from + (value - from) * easeOut(k)))
      if (k < 1) raf = requestAnimationFrame(step)
    })
    return () => { cancelAnimationFrame(raf); node.textContent = format(value) }
  }, [value, reduced]) // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={el}>{format(first)}</span>
}

function Pieces({line, pictures}: {line: ChatLine; pictures: boolean}) {
  return <>{line.text.map((p, i) => typeof p === 'string'
    ? <span key={i}>{p}</span>
    : <span key={i} className="r-emote">{pictures ? <img src={EMOTE[p.e]} alt={p.e} width={18} height={18} /> : <span className="sr">{p.e}</span>}</span>)}</>
}

/**
 * Chat, in a box of fixed height: lines are all laid out from the start and shown as they arrive, and the list
 * slides up with a transform when it fills the box, so arriving chat never moves the page (no layout shift).
 */
function Chat({id, lines, shown, pictures}: {id: MomentId; lines: readonly ChatLine[]; shown: number; pictures: boolean}) {
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLOListElement>(null)
  const place = useCallback(() => {
    const b = box.current
    const l = list.current
    if (!b || !l) return
    if (!shown) { l.style.transform = 'translateY(100%)'; return }
    const last = l.children[shown - 1] as HTMLElement | undefined
    // Measured inside the list, so the list's own transform cancels out and no offsetParent is assumed.
    const bottom = last ? last.getBoundingClientRect().bottom - l.getBoundingClientRect().top : 0
    const room = b.clientHeight - parseFloat(getComputedStyle(b).paddingBottom || '0')
    // Anchored to the bottom, as in Twitch chat: a new line arrives at the bottom and older ones move up into the fade.
    l.style.transform = `translateY(${room - bottom}px)`
  }, [shown])
  useBrowserLayoutEffect(place, [place, id])
  useEffect(() => {
    const ro = new ResizeObserver(() => place())
    if (box.current) ro.observe(box.current)
    return () => ro.disconnect()
  }, [place])
  return (
    <div className="r-chat" ref={box} aria-hidden="true">
      <ol key={id} ref={list}>
        {lines.map((line, i) => (
          <li key={i} data-on={i < shown ? '' : undefined}>
            <b style={{color: line.color}}>{line.name}</b> <Pieces line={line} pictures={pictures} />
          </li>
        ))}
      </ol>
    </div>
  )
}

// ---------- the replay ----------

type Phase = 'rest' | 'playing' | 'paused'
type Run = {id: MomentId; token: number; from: number; hold: number | null}

const prefetched = new Map<string, HTMLVideoElement>()

export function Replay({state, reduced, phone}: {state: State; reduced: boolean; phone: boolean}) {
  const pictures = state !== 'loading'
  const [pin, setPin] = useState<MomentId>(DEFAULT_MOMENT)
  const [sel, setSel] = useState<MomentId>(DEFAULT_MOMENT)
  const [focusIdx, setFocusIdx] = useState(MOMENTS.findIndex(m => m.id === DEFAULT_MOMENT))
  const [shown, setShown] = useState(() => momentById(DEFAULT_MOMENT).lines.length)
  const [phase, setPhase] = useState<Phase>('rest')
  const [run, setRun] = useState<Run | null>(null)
  const [live, setLive] = useState(false)
  const [landed, setLanded] = useState(false)
  const [lostClip, setLostClip] = useState<ReadonlySet<MomentId>>(new Set())
  const [developed, setDeveloped] = useState(false)
  const [loadedPoster, setLoadedPoster] = useState<MomentId | null>(null)
  const [saved, setSaved] = useState<ReadonlySet<MomentId>>(new Set())
  const [said, setSaid] = useState('')
  const [peek, setPeek] = useState<MomentId | null>(null)

  const media = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const posEl = useRef<HTMLSpanElement>(null)
  const marks = useRef<(HTMLButtonElement | null)[]>([])
  const token = useRef(0)
  const lineTimers = useRef<number[]>([])
  const ctlTimers = useRef<number[]>([])
  const clockTimer = useRef(0)
  const virtual = useRef<{id: MomentId; t0: number} | null>(null)
  const pausedAt = useRef(0)
  const landedRef = useRef(false)
  const warmTimer = useRef(0)
  const ids = useId().replace(/:/g, '')

  const m = momentById(sel)
  const lines = useMemo(() => sortedLines(sel), [sel])
  const failed = state === 'failed'
  const clipOf = useCallback((id: MomentId) => (failed || lostClip.has(id) ? null : MEDIA.moments[id].clip), [failed, lostClip])

  // ----- timers -----
  const clearLines = () => { lineTimers.current.forEach(t => window.clearTimeout(t)); lineTimers.current = [] }
  const clearAll = () => {
    clearLines()
    ctlTimers.current.forEach(t => window.clearTimeout(t))
    ctlTimers.current = []
    window.clearInterval(clockTimer.current)
    window.clearTimeout(warmTimer.current)
    virtual.current = null
  }
  useEffect(() => () => clearAll(), []) // eslint-disable-line react-hooks/exhaustive-deps

  const writePos = (streamSecond: number) => { if (posEl.current) posEl.current.textContent = clock(streamSecond) }
  const land = (on: boolean) => { if (landedRef.current !== on) { landedRef.current = on; setLanded(on) } }

  /** Shows the chat said by clip time t and schedules the rest on the clip's clock. */
  const schedule = (id: MomentId, t: number) => {
    clearLines()
    const ls = sortedLines(id)
    setShown(linesAt(ls, t))
    ls.forEach((l, i) => {
      const wait = CLIP_BEFORE + l.at - t
      if (wait > 0) lineTimers.current.push(window.setTimeout(() => setShown(s => Math.max(s, i + 1)), wait * 1000))
    })
    if (landedRef.current && t < CLIP_BEFORE - 0.5) lineTimers.current.push(window.setTimeout(() => land(false), (CLIP_BEFORE - 0.5 - t) * 1000))
  }

  const finish = (id: MomentId) => {
    clearAll()
    setShown(sortedLines(id).length)
    setPhase('rest')
    land(false)
    pausedAt.current = 0
    writePos(clipStartOf(id) + CLIP)
  }

  /** The replay without a clip: the same clock, over the poster. */
  const playVirtual = (id: MomentId, from: number, hold: number, tk: number) => {
    const begin = () => {
      if (token.current !== tk) return
      const t0 = performance.now() - from * 1000
      virtual.current = {id, t0}
      setPhase('playing')
      schedule(id, from)
      writePos(clipStartOf(id) + from)
      clockTimer.current = window.setInterval(() => writePos(clipStartOf(id) + (performance.now() - t0) / 1000), 250)
      ctlTimers.current.push(window.setTimeout(() => { if (token.current === tk) finish(id) }, (CLIP - from) * 1000))
    }
    if (hold > 0) ctlTimers.current.push(window.setTimeout(begin, hold))
    else begin()
  }

  /** Starts (or restarts) the replay of a moment from clip time `from`; `hold` waits first, null holds on the frame. */
  const start = (id: MomentId, from: number, hold: number | null) => {
    clearAll()
    const tk = ++token.current
    setShown(linesAt(sortedLines(id), from))
    pausedAt.current = from
    writePos(clipStartOf(id) + from)
    setPhase(hold === null ? 'paused' : 'playing')
    if (clipOf(id)) setRun({id, token: tk, from, hold})
    else if (hold !== null) playVirtual(id, from, hold, tk)
  }

  // ----- the clip -----
  const pickSrc = useCallback((id: MomentId) => {
    const clip = clipOf(id)
    if (!clip) return null
    // A phone at DPR 2-3 gets the 640 clip; MP4 first, since it is the file the repository carries.
    const wide = (media.current?.getBoundingClientRect().width ?? 640) * Math.min(window.devicePixelRatio || 1, 1.5) > 700
    const files = wide ? clip['1280'] : clip['640']
    return files.mp4 ?? files.webm ?? null
  }, [clipOf])

  // A failed file is lost for the visit; a slow first frame only falls back this time, so a reselect asks again.
  const giveUp = (r: Run, lose = true) => {
    if (token.current !== r.token) return
    const at = video.current?.currentTime || r.from
    if (lose) setLostClip(s => new Set(s).add(r.id))
    setRun(null)
    setLive(false)
    clearAll()
    if (r.hold === null) return
    playVirtual(r.id, at, 0, r.token)
  }

  useEffect(() => {
    const v = video.current
    if (!run || !v) return undefined
    let shownFrame = false
    const guard = window.setTimeout(() => { if (!shownFrame) giveUp(run, false) }, GIVE_UP_MS)
    const begin = () => {
      if (token.current !== run.token) return
      shownFrame = true
      setLive(true)
      if (!v.paused) v.pause()
      try { if (Math.abs(v.currentTime - run.from) > 0.05) v.currentTime = run.from } catch { /* seeking before metadata */ }
      if (run.hold === null) return
      const go = () => { if (token.current === run.token) v.play().catch(() => giveUp(run)) }
      if (run.hold > 0) ctlTimers.current.push(window.setTimeout(go, run.hold))
      else go()
    }
    const onError = () => giveUp(run)
    if (v.readyState >= 2) begin()
    else v.addEventListener('loadeddata', begin, {once: true})
    v.addEventListener('error', onError)
    return () => {
      window.clearTimeout(guard)
      v.removeEventListener('loadeddata', begin)
      v.removeEventListener('error', onError)
    }
  }, [run]) // eslint-disable-line react-hooks/exhaustive-deps

  const onPlaying = () => {
    const v = video.current
    if (!v || !run || run.hold === null || token.current !== run.token) return
    setPhase('playing')
    schedule(run.id, v.currentTime)
  }
  const onHalt = () => clearLines()
  const onSeeked = () => { const v = video.current; if (v && run && !v.paused) schedule(run.id, v.currentTime) }
  const onTime = () => {
    const v = video.current
    if (!v || !run) return
    writePos(clipStartOf(run.id) + v.currentTime)
    pausedAt.current = v.currentTime
  }
  const onEnded = () => { if (run) finish(run.id) }

  const warm = (id: MomentId) => {
    const src = pickSrc(id)
    if (!src || prefetched.has(src)) return
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.muted = true
    v.src = src
    prefetched.set(src, v)
  }

  // ----- what the visitor does -----
  const announce = (id: MomentId, how: string) => {
    const t = momentById(id)
    setSaid(`${how} ${spoken(t.second)} of ${spoken(STREAM_SECONDS)}: ${t.title}. ${t.kind}, ${t.chat} chat per minute, ${t.emotes} emotes per minute.`)
  }

  const select = (id: MomentId) => {
    setFocusIdx(MOMENTS.findIndex(x => x.id === id))
    setPeek(null)
    setPin(id)
    if (reduced) showMoment(id)
    else startTransition(() => showMoment(id))
  }

  function showMoment(id: MomentId) {
    land(false)
    setSel(id)
    if (id !== sel) {
      setRun(null)
      setLive(false)
      setDeveloped(true)
    }
    if (reduced) {
      clearAll()
      video.current?.pause()
      token.current += 1
      setShown(momentById(id).lines.length)
      setPhase('rest')
      writePos(clipStartOf(id) + CLIP_BEFORE)
      announce(id, 'Selected')
      return
    }
    announce(id, 'Replaying')
    start(id, 0, id === sel ? 0 : TRAVEL_MS)
  }

  const togglePlay = () => {
    const v = video.current
    if (phase === 'playing') {
      // Invalidate readiness callbacks and delayed starts, even before the first frame.
      const tk = ++token.current
      if (virtual.current) pausedAt.current = (performance.now() - virtual.current.t0) / 1000
      clearAll()
      if (run) {
        if (v && !v.paused) pausedAt.current = v.currentTime
        v?.pause()
        setRun({ ...run, token: tk, from: pausedAt.current, hold: null })
      }
      setPhase('paused')
      return
    }
    if (phase === 'paused') {
      if (v && run) {
        if (run.hold === null) setRun({...run, hold: 0})
        else v.play().catch(() => giveUp(run))
        setPhase('playing')
      } else {
        const tk = ++token.current
        playVirtual(sel, pausedAt.current, 0, tk)
      }
      return
    }
    land(false)
    announce(sel, 'Replaying')
    if (v && run) {
      const tk = ++token.current
      clearAll()
      setShown(0)
      setRun({...run, token: tk, from: 0, hold: 0})
      setPhase('playing')
    } else start(sel, 0, 0)
  }

  const jump = () => {
    land(true)
    setSaid(`Jumped to ${clock(m.second - CLIP_BEFORE)} in the VOD, 5 seconds before the moment.`)
    start(sel, 0, reduced ? null : HOLD_MS)
  }

  const save = () => {
    const on = !saved.has(sel)
    const next = new Set(saved)
    if (on) next.add(sel)
    else next.delete(sel)
    setSaved(next)
    setSaid(on ? 'Saved on this page only.' : 'Removed.')
  }

  // A motion switch mid-replay settles it at once.
  useEffect(() => {
    if (!reduced || phase !== 'playing') return
    // Cancel late loadeddata and playback callbacks as well as the active clock.
    token.current += 1
    video.current?.pause()
    setRun(null)
    setLive(false)
    finish(sel)
  }, [reduced]) // eslint-disable-line react-hooks/exhaustive-deps

  // ----- the timeline: keyboard, hover, a click near a peak -----
  const onMarkKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const last = MOMENTS.length - 1
    const to = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i === last ? 0 : i + 1)
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i === 0 ? last : i - 1)
      : e.key === 'Home' ? 0 : e.key === 'End' ? last : -1
    if (to < 0) return
    e.preventDefault()
    setFocusIdx(to)
    marks.current[to]?.focus()
  }
  const hover = (id: MomentId | null) => {
    window.clearTimeout(warmTimer.current)
    if (phone) return
    setPeek(id === sel ? null : id)
    if (id && id !== sel) warmTimer.current = window.setTimeout(() => warm(id), WARM_MS)
  }
  const onGraphClick = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    const r = e.currentTarget.getBoundingClientRect()
    const minute = ((e.clientX - r.left) / r.width) * STREAM_MINUTES
    const near = MOMENTS.reduce((a, b) => (Math.abs(b.minute - minute) < Math.abs(a.minute - minute) ? b : a))
    if (Math.abs(near.minute - minute) <= 6) select(near.id)
  }

  const media0 = MEDIA.moments[sel]
  const [p640, p1280] = media0.poster
  const lead = momentById(pin)
  const [w0, w1] = WINDOWS[pin]
  const peekM = peek ? momentById(peek) : null
  const src = run ? pickSrc(run.id) : null
  const first = !developed
  const playing = phase === 'playing'
  const showClipNote = failed || lostClip.has(sel)

  return (
    <div className={`r${reduced ? ' is-still' : ''}`} data-state={state} data-selected={sel}>
      <div
        ref={media}
        className="r-media"
        data-replay=""
        data-playing={playing ? 'true' : 'false'}
        style={{['--lqip' as string]: `url(${media0.lqip})`}}
      >
        {pictures ? (
          <img
            key={'poster-' + sel}
            className="r-poster"
            src={p640}
            srcSet={`${p640} 640w, ${p1280} 1280w`}
            sizes="(max-width: 1023px) 100vw, 864px"
            width={1280}
            height={720}
            alt={`Sample stream at ${clock(m.second)}: ${m.scene}`}
            decoding={first ? 'sync' : 'async'}
            data-develop={first ? undefined : ''}
            data-loaded={first || loadedPoster === sel ? '' : undefined}
            onLoad={() => setLoadedPoster(sel)}
            onError={e => { e.currentTarget.style.visibility = 'hidden' }}
            {...{fetchpriority: first ? 'high' : 'auto'}}
          />
        ) : null}
        {run && src ? (
          <video
            key={'clip-' + run.id}
            ref={video}
            className="r-video"
            src={src}
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            data-live={live ? '' : undefined}
            aria-label={`Replay of the sample stream from ${clock(clipStartOf(run.id))} to ${clock(clipStartOf(run.id) + CLIP)}`}
            onPlaying={onPlaying}
            onPause={onHalt}
            onWaiting={onHalt}
            onSeeked={onSeeked}
            onTimeUpdate={onTime}
            onEnded={onEnded}
          />
        ) : null}
        <p className="r-landed" data-on={landed ? '' : undefined} aria-hidden="true">Jumped to {clock(m.second - CLIP_BEFORE)} in the VOD</p>
        {showClipNote ? <p className="r-note">Clip unavailable, showing a still</p> : null}
        <button type="button" className="r-play" disabled={pin !== sel} data-phase={phase} onClick={togglePlay}
          aria-label={playing ? 'Pause the replay' : phase === 'paused' ? 'Play the replay' : `Replay ${spoken(m.second)}`}>
          {playing ? <PauseIcon /> : <PlayIcon />}
          <span className="r-play-word" hidden={phase !== 'rest'}>Replay</span>
          <span className="r-play-pos" ref={posEl} hidden={phase === 'rest'}>{clock(m.second)}</span>
        </button>
      </div>

      <div className="r-cap">
        <p className="r-time">
          <span aria-hidden="true"><time>{clock(m.second)}</time><span className="r-of"> of {LENGTH}</span><span className="r-kind-inline"> · {m.kind}</span></span>
          <span className="sr">{spoken(m.second)} of {spoken(STREAM_SECONDS)}</span>
        </p>
        <p className="r-title">{m.title}</p>
      </div>

      <Chat id={sel} lines={lines} shown={shown} pictures={pictures} />

      <div className="r-plate" role="group" aria-label="The extension’s moment card, with sample figures">
        <p className="r-plate-head">
          <BrandMark className="r-peak" size={18} />
          <span className="r-kind">{m.kind}</span>
          <span className="r-sample">Sample</span>
        </p>
        <p className="r-stats">
          <span><b><Count value={m.chat} reduced={reduced} /></b> chat/min</span>
          <span className="r-dot" aria-hidden="true">·</span>
          <span><b><Count value={m.viewers} reduced={reduced} format={fmt} /></b> viewers</span>
        </p>
        <p className="r-emotes">
          <span><b><Count value={m.emotes} reduced={reduced} /></b> emotes/min</span>
          {m.top.map(([e, n], i) => (
            <span key={i} className="r-top">
              <span className="r-top-img">{pictures ? <img src={EMOTE[e]} alt={e} width={18} height={18} /> : <span className="sr">{e}</span>}</span>
              <Count value={n} reduced={reduced} />
            </span>
          ))}
        </p>
        <div className="r-actions">
          <button type="button" className="r-jump" disabled={pin !== sel} aria-label="Jump in VOD in the sample replay" data-jump="" onClick={jump}><PlayIcon />Jump in VOD</button>
          <button type="button" className="r-save" disabled={pin !== sel} aria-label={saved.has(sel) ? "Saved in this demo" : "Save in this demo"} aria-pressed={saved.has(sel)} onClick={save}>{saved.has(sel) ? 'Saved' : 'Save'}</button>
        </div>
      </div>

      <div className="r-line">
        <div
          className="r-graph"
          onClick={onGraphClick}
          style={{
            ['--hx' as string]: String(pct(lead.minute)),
            ['--hy' as string]: String(LEVEL[lead.minute]),
          }}
        >
          <svg viewBox="0 0 180 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <defs>
              <clipPath id={`${ids}w`}><rect x={w0} y="0" width={w1 + 1 - w0} height="100" /></clipPath>
            </defs>
            <path className="r-area" d={SHAPE.area} />
            <path className="r-stroke" d={SHAPE.line} vectorEffect="non-scaling-stroke" />
            <g clipPath={`url(#${ids}w)`}>
              <path className="r-area r-area--on" d={SHAPE.area} />
              <path className="r-stroke r-stroke--on" d={SHAPE.line} vectorEffect="non-scaling-stroke" />
            </g>
          </svg>
          <div className="r-head" aria-hidden="true" data-edge={lead.minute < 10 ? 'start' : lead.minute > 170 ? 'end' : undefined}>
            <span className="r-stem" />
            <span className="r-knob" />
            <span className="r-head-time">{clock(lead.second)}</span>
          </div>
          <div className="r-marks" role="group" aria-label={`Moments in the sample stream, ${LENGTH} long`} aria-describedby={`${ids}keys`}>
            {MOMENTS.map((x, i) => {
              const on = x.id === pin
              return (
                <button
                  key={x.id}
                  ref={el => { marks.current[i] = el }}
                  type="button"
                  className="r-mark"
                  data-moment-id={x.id}
                  aria-pressed={on}
                  aria-label={`${spoken(x.second)}: ${x.title}. ${x.kind}, ${x.chat} chat per minute.`}
                  tabIndex={i === focusIdx ? 0 : -1}
                  style={{['--x' as string]: String(pct(x.minute)), ['--y' as string]: String(LEVEL[x.minute])}}
                  onFocus={e => { setFocusIdx(i); if (e.currentTarget.matches(':focus-visible')) hover(x.id) }}
                  onBlur={() => hover(null)}
                  onPointerEnter={e => { if (e.pointerType === 'mouse') hover(x.id) }}
                  onPointerLeave={() => hover(null)}
                  onKeyDown={ev => onMarkKey(ev, i)}
                  onClick={() => select(x.id)}
                >
                  <span className="r-ring" />
                </button>
              )
            })}
          </div>
          <p id={`${ids}keys`} className="sr">Arrow keys move between moments; Enter replays one.</p>
        </div>
        <div className="r-ruler" aria-hidden="true">
          {[0, 1, 2, 3].map(h => <span key={h} style={{['--x' as string]: String((h / 3) * 100)}}>{h}h</span>)}
        </div>
        <div className="r-peek" data-on={peekM ? '' : undefined} aria-hidden="true"
          style={peekM ? {['--x' as string]: String(pct(peekM.minute))} : undefined}>
          {peekM ? (
            <>
              {pictures ? <img src={MEDIA.moments[peekM.id].poster[0]} width={640} height={360} alt="" decoding="async" /> : <span className="r-peek-img" />}
              <span className="r-peek-time">{clock(peekM.second)}</span>
              <span className="r-peek-title">{peekM.title}</span>
            </>
          ) : null}
        </div>
      </div>

      <p className="sr" aria-live="polite">{said}</p>
    </div>
  )
}
