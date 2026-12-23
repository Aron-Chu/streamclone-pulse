import { useEffect, useId, useState } from 'react'

/**
 * The three demos of "Also in the works" (board demos-1dec, ★ A): simplified pictures of each app's real screen, with
 * its own labels, on a made-up stream. Each plays once as a timeline; `still` is its last frame (no script, reduced
 * motion, already on screen), `ready` its first, waiting to be seen.
 */
export type StageMode = 'still' | 'ready' | 'play'
export interface StageProps {
  mode: StageMode
  /** A new run restarts the timeline (Replay, or picking the demo again). */
  run: number
}

/** The time of the last step passed: Infinity when still, -1 while waiting. */
function useElapsed({ mode, run }: StageProps, times: readonly number[]): number {
  // A demo picked mid-play mounts at its first frame, never flashing its last.
  const [elapsed, setElapsed] = useState(mode === 'still' ? Infinity : -1)
  useEffect(() => {
    if (mode !== 'play') {
      setElapsed(mode === 'ready' ? -1 : Infinity)
      return undefined
    }
    setElapsed(-1)
    const ids = times.map((ms) => window.setTimeout(() => setElapsed(ms), ms))
    return () => ids.forEach((id) => clearTimeout(id))
  }, [mode, run, times])
  return elapsed
}

const on = (yes: boolean) => (yes ? '' : undefined)

/** Seeded numbers, so every load draws the same made-up stream. */
function seeded(seed: number) {
  let s = seed >>> 0
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296
}

/* ── BrainChat: the Studio's Stream page ── */

const BC_N = 220
const BC_BASE = 70
/** Three moments on the Story line: [sample, top]; the second is Moment 8, the busiest. */
const BC_PEAKS: ReadonlyArray<readonly [number, number]> = [[34, 38], [110, 9], [186, 30]]
const BC_POINTS = (() => {
  const r = seeded(7)
  const ys: number[] = []
  for (let i = 0; i < BC_N; i++) {
    let v = BC_BASE + (r() - 0.5) * 7
    for (const [at, top] of BC_PEAKS) {
      const d = Math.abs(i - at)
      if (d < 6) v = Math.min(v, BC_BASE - (BC_BASE - top) * Math.exp((-d * d) / 5))
    }
    ys.push(v)
  }
  return ys.map((y, i) => `${((i / (BC_N - 1)) * 600).toFixed(1)},${y.toFixed(1)}`).join(' ')
})()
const BC_QUESTION = 'When did chat go off?'
const BC_LINE_MS = 1400
/** Each pin shows when the line reaches it. */
const BC_PIN_AT = BC_PEAKS.map(([at]) => Math.round((BC_LINE_MS * at) / (BC_N - 1)) + 120)
const BC_READ_AT = 2100
const BC_TYPE_AT = 3400
const BC_CHAR_AT = Array.from(BC_QUESTION, (_, i) => 3500 + (i + 1) * 45)
const BC_ANSWER_AT = 3600 + BC_QUESTION.length * 45 + 400
const BC_TIMES = [32, ...BC_PIN_AT, BC_READ_AT, BC_TYPE_AT, ...BC_CHAR_AT, BC_ANSWER_AT]

export function BrainChatStage(props: StageProps) {
  const t = useElapsed(props, BC_TIMES)
  const typing = t >= BC_TYPE_AT
  const answered = t >= BC_ANSWER_AT
  const chars = BC_CHAR_AT.filter((ms) => t >= ms).length
  return (
    <div className="sl-itw-stage sl-itw-bc">
      <div className="sl-itw-bc__grid">
        <div className="sl-itw-glass sl-itw-bc__top">
          <div className="sl-itw-bc__toprow">
            <b>Top this week</b>
            <span className="sl-itw-bc__sw">
              <span data-on="">Moments</span>
              <span>Clips</span>
              <span>Channels</span>
            </span>
            <span className="sl-itw-bc__td">Test data</span>
          </div>
          <div className="sl-itw-bc__cards">
            <div className="sl-itw-bc__card" data-lit={on(t >= BC_READ_AT)}>
              <b>The clutch</b>
              <small>fakechan01 · 41:20 · <b>83</b> people</small>
            </div>
            <div className="sl-itw-bc__card">
              <b>Third split personal best</b>
              <small>fakechan02 · 48:30 · 58 people</small>
            </div>
            <div className="sl-itw-bc__card">
              <b>First boss down</b>
              <small>fakechan01 · 24:20 · 51 people</small>
            </div>
          </div>
        </div>
        <div className="sl-itw-glass sl-itw-bc__main">
          <p className="sl-itw-bc__title">Showcase run — the clutch night</p>
          <p className="sl-itw-bc__sub">14 Moments. Busiest: Moment 8 at 41:20, 83 people in 10 s.</p>
          <div className="sl-itw-bc__chartlab">
            <span>People chatting per 10 s</span>
            <span>made-up stream</span>
          </div>
          <div className="sl-itw-bc__chart">
            <svg viewBox="0 0 600 100" preserveAspectRatio="none" aria-hidden="true">
              <line x1="0" x2="600" y1={BC_BASE} y2={BC_BASE} className="sl-itw-bc__base" vectorEffect="non-scaling-stroke" />
              <polyline className="sl-itw-bc__ln" data-on={on(t >= BC_TIMES[0]!)} pathLength={100} points={BC_POINTS} vectorEffect="non-scaling-stroke" />
              {BC_PEAKS.map(([at, top], i) => (
                <circle
                  key={at}
                  className="sl-itw-bc__pin"
                  data-busiest={on(i === 1)}
                  data-on={on(t >= BC_PIN_AT[i]!)}
                  cx={(at / (BC_N - 1)) * 600}
                  cy={top - 9}
                  r="7"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
          </div>
          <div className="sl-itw-bc__read sl-itw-reveal" data-on={on(t >= BC_READ_AT)}>
            <span className="sl-itw-bc__k">Moment 8 · 41:20 · 83 people in 10 s</span>
            <p className="sl-itw-bc__rh">Chat after the last-second save</p>
            <div><small>What chat was doing</small><b>cheering</b></div>
            <div><small>Aimed at</small><b>the streamer</b></div>
            <div><small>How chat felt</small><b>excited</b></div>
          </div>
        </div>
        <div className="sl-itw-glass sl-itw-bc__ask">
          {/* Reserve the answer's own wrapped height, including on narrow screens. */}
          <div className="sl-itw-bc__ans" data-on={on(answered)}>
            <span className="sl-itw-bc__k">Keyword rules</span>
            <p>Chat went off at 41:20, Moment 8: 83 people in 10 s, cheering the last-second save.</p>
            <div className="sl-itw-bc__src">Answers from fixed rules. Nothing leaves this computer.</div>
          </div>
          <div className="sl-itw-bc__q" data-typed={on(typing)}>
            {typing ? BC_QUESTION.slice(0, answered ? BC_QUESTION.length : chars) : 'Ask Twitch anything'}
            {typing && !answered ? <span className="sl-itw-bc__caret" /> : null}
          </div>
          <div className="sl-itw-bc__askrow">
            <span className="sl-itw-chip">@ fakechan01</span>
            <span className="sl-itw-chip">Keyword rules + AI model ›</span>
            <span className="sl-itw-bc__askbtn">↑ Ask</span>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ── ReplayForge: a moment from StreamPulse becomes a 9:16 draft ── */

/** A made-up speedrun frame: sky, platforms, a runner, the split timer. */
function GameScene({ fit = 'xMidYMid slice' }: { fit?: string }) {
  const sky = `sl-itw-sky-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  return (
    <svg viewBox="0 0 160 90" preserveAspectRatio={fit} className="sl-itw-scene" aria-hidden="true">
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b2f7a" />
          <stop offset=".6" stopColor="#d0607a" />
          <stop offset="1" stopColor="#f2a25c" />
        </linearGradient>
      </defs>
      <rect width="160" height="90" fill={`url(#${sky})`} />
      <circle cx="122" cy="30" r="12" fill="#ffd38a" opacity=".85" />
      <path d="M0 70 L30 58 L55 66 L80 52 L110 64 L160 55 L160 90 L0 90 Z" fill="#2a1d4a" />
      <rect x="18" y="62" width="34" height="5" rx="1" fill="#1a1230" />
      <rect x="88" y="48" width="30" height="5" rx="1" fill="#1a1230" />
      <g transform="translate(70 34)">
        <rect x="-3" y="-7" width="6" height="9" rx="1.5" fill="#fff" />
        <circle cy="-10" r="3" fill="#fff" />
        <path d="M-3 2 L-6 7 M3 2 L6 6" stroke="#fff" strokeWidth="1.6" />
      </g>
      <path d="M60 46 Q70 30 86 44" fill="none" stroke="#fff" strokeDasharray="1.5 2" strokeWidth=".8" opacity=".7" />
      <rect x="4" y="4" width="34" height="9" rx="1.5" fill="#000" opacity=".55" />
      <text x="7" y="10.6" fontSize="6" fontFamily="monospace" fill="#7dffb0">41:20.3</text>
    </svg>
  )
}

const RF_WORDS = ['HE', 'ACTUALLY', 'HIT', 'THE', 'SKIP']
const RF_BUSY_AT = 900
const RF_STAGE3_AT = 1200
const RF_STAGE6_AT = 2300
const RF_READY_AT = 3200
const RF_WORD_AT = RF_WORDS.map((_, i) => 3800 + i * 260)
const RF_RAIL_AT = 4400
const RF_TIMES = [RF_BUSY_AT, RF_STAGE3_AT, RF_STAGE6_AT, RF_READY_AT, ...RF_WORD_AT, RF_RAIL_AT].sort((a, b) => a - b)

export function ReplayForgeStage(props: StageProps) {
  const t = useElapsed(props, RF_TIMES)
  const ready = t >= RF_READY_AT
  const kick = ready ? ['Ready', 'Draft 1'] : t >= RF_STAGE6_AT ? ['STAGE 6 OF 6', '1:12'] : t >= RF_STAGE3_AT ? ['STAGE 3 OF 6', '0:41'] : null
  return (
    <div className="sl-itw-stage sl-itw-rf">
      <div className="sl-itw-rf__grid">
        <div className="sl-itw-rf__left">
          <div className="sl-itw-rf__moment" data-gone={on(ready)}>
            <div className="sl-itw-rf__thumb"><GameScene /></div>
            <div className="sl-itw-rf__k">Moment · 41:20 · from StreamPulse</div>
            <b>The clutch · 83 people in 10 s</b>
            <span className="sl-itw-rf__forge" data-busy={on(t >= RF_BUSY_AT)}>Forge clip</span>
          </div>
          <div className="sl-itw-rf__frame" data-on={on(ready)}>
            <div className="sl-itw-rf__blur"><GameScene fit="none" /></div>
            <div className="sl-itw-rf__src"><GameScene /></div>
            <div className="sl-itw-rf__cap">
              {RF_WORDS.map((word, i) => (
                <span key={word} data-on={on(t >= RF_WORD_AT[i]!)}>{word}</span>
              ))}
            </div>
          </div>
          <div className="sl-itw-rf__kick">{kick ? <><b>{kick[0]}</b> · {kick[1]}</> : null}</div>
        </div>
        <div className="sl-itw-rf__rail sl-itw-reveal" data-on={on(t >= RF_RAIL_AT)}>
          <div className="sl-itw-rf__tabs">
            <span>Source</span>
            <span data-on="">Draft</span>
            <span>Previous</span>
          </div>
          <div>
            <small className="sl-itw-rf__label">Adjust framing</small>
            <div className="sl-itw-rf__seg">
              <span data-on="">Keep full frame</span>
              <span>Fill center</span>
              <span>Fit source</span>
            </div>
          </div>
          <div className="sl-itw-rf__note">Preserve gameplay, facecam, and overlays over a blurred fill.</div>
          <div className="sl-itw-rf__note"><small className="sl-itw-rf__label">Lead-in</small>Auto</div>
          <div className="sl-itw-rf__dock">
            <span data-primary="">Download</span>
            <span>Try again</span>
            <span>Fine tune</span>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ── ClipFind: a clip found in your own recording by its sound ── */

const CF_WAVE = (() => {
  const r = seeded(3)
  const n = 150
  let d = ''
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 600
    let h = 10 + r() * 34
    if (Math.abs(i - 58) < 3) h = 62
    d += `M${x.toFixed(1)} ${35 - h / 2}V${35 + h / 2}`
  }
  return d
})()
/** Markers and clips along the 4 h 12 min recording, at their times. A phone keeps the clips' labels only: the first
 * run's ran into The clutch's at 390 px. */
const CF_MARKS = [
  { left: 9, label: 'Marker: first run', kind: 'marker', keep: false },
  { left: 38.7, label: 'The clutch', kind: 'clip', keep: true },
  { left: 58, label: 'Marker: boss', kind: 'marker', keep: false },
  { left: 79, label: 'Third split', kind: 'clip', keep: true },
] as const
const CF_AXIS = [
  { left: 0, label: '0:00' },
  { left: 23.8, label: '1:00' },
  { left: 47.6, label: '2:00' },
  { left: 71.4, label: '3:00' },
]
const CF_FIND_AT = 500
const CF_FIND_UP = 660
const CF_PROBE_AT = 700
const CF_FOUND_AT = 2700
const CF_MARK_AT = CF_MARKS.map((_, i) => 3500 + i * 220)
const CF_EXPORT_AT = 4800
const CF_EXPORT_UP = 4960
const CF_CHAPTERS_AT = 5100
const CF_TIMES = [CF_FIND_AT, CF_FIND_UP, CF_PROBE_AT, CF_FOUND_AT, ...CF_MARK_AT, CF_EXPORT_AT, CF_EXPORT_UP, CF_CHAPTERS_AT]
const CF_CHAPTERS = ['00:00:00 Start', '00:22:40 First run', '01:37:30 The clutch', '02:26:10 Boss', '03:19:05 Third split']

export function ClipFindStage(props: StageProps) {
  const t = useElapsed(props, CF_TIMES)
  const found = t >= CF_FOUND_AT
  return (
    <div className="sl-itw-stage sl-itw-cf">
      <div className="sl-itw-cf__grid">
        <div className="sl-itw-cf__row">
          <small>What is the recording?</small>
          <span className="sl-itw-cf__file"><i />speedrun-night.mkv · 4 h 12 min</span>
          <small>Clip</small>
          <span className="sl-itw-cf__file" data-clip=""><i />The clutch · 0:30</span>
        </div>
        <div className="sl-itw-cf__track">
          <svg viewBox="0 0 600 70" preserveAspectRatio="none" aria-hidden="true">
            <path d={CF_WAVE} className="sl-itw-cf__wave" vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="sl-itw-cf__probe" data-at={on(t >= CF_PROBE_AT)} data-found={on(found)} />
          <div className="sl-itw-cf__marks">
            {CF_MARKS.map((mark, i) => (
              <div
                key={mark.label}
                className="sl-itw-cf__mark"
                data-kind={mark.kind}
                data-keep={on(mark.keep)}
                data-on={on(t >= CF_MARK_AT[i]!)}
                style={{ left: `${mark.left}%` }}
              >
                <b>{mark.label}</b>
              </div>
            ))}
          </div>
          <div className="sl-itw-cf__axis" aria-hidden="true">
            {CF_AXIS.map((tick) => (
              <span key={tick.label} style={{ left: `${tick.left}%` }}>{tick.label}</span>
            ))}
            <span data-end="">4:12</span>
          </div>
        </div>
        <div className="sl-itw-cf__bottom">
          <div className="sl-itw-cf__verdict sl-itw-reveal" data-on={on(found)}>
            <span className="sl-itw-cf__k">verdict</span><span className="sl-itw-cf__ok">found</span>
            <span className="sl-itw-cf__k">timecode</span><span>01:37:30.400</span>
            <span className="sl-itw-cf__k">confidence</span><span>0.65</span>
            <span className="sl-itw-cf__k">cut</span><span>±5 s → _at_01h37m30s_preview.mp4</span>
          </div>
          <div className="sl-itw-cf__btns">
            <span className="sl-itw-cf__btn" data-press={on(t >= CF_FIND_AT && t < CF_FIND_UP)}>Find moments</span>
            <span className="sl-itw-cf__btn" data-primary="" data-press={on(t >= CF_EXPORT_AT && t < CF_EXPORT_UP)}>Export EDL, chapters and JSON</span>
            <div className="sl-itw-cf__chap sl-itw-reveal" data-on={on(t >= CF_CHAPTERS_AT)}>
              <span className="sl-itw-cf__k">YouTube chapters</span>
              {CF_CHAPTERS.map((line) => <span key={line}>{line}</span>)}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
