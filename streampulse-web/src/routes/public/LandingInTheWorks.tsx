import {
  lazy,
  Suspense,
  useState,
  useEffect,
  useRef,
  type PointerEvent,
  type MouseEvent,
} from 'react'
import { Link } from 'react-router-dom'
import { Play, Pause, RotateCcw } from 'lucide-react'
import { BrainChatStage } from './LandingInTheWorksStages'
import './landingInTheWorks.css'
import './projectDemos.css'
const Tilt = lazy(() => import('./tiltup/Tiltup'))
const bound = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
function usePlayer(initial: number, start: number, end: number, speed: number) {
  const [at, seek] = useState(initial),
    [running, run] = useState(false)
  const frame = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!running) return
    let raf: number,
      prev = performance.now(),
      pos = at >= end - 0.01 || at < start ? start : at
    const tick = (t: number) => {
      pos += (Math.max(0, t - prev) * speed) / 1000
      prev = t
      seek(Math.min(pos, end))
      if (pos >= end) run(false)
      else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const obs =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(([e]) => {
            if (!e.isIntersecting) run(false)
          })
    obs?.observe(frame.current!)
    return () => {
      cancelAnimationFrame(raf)
      obs?.disconnect()
    }
  }, [running, start, end])
  return {
    at,
    frame,
    set: (n: number) => {
      run(false)
      seek(n)
    },
    play: (
      <button
        className="plPlay"
        aria-label={running ? 'Pause' : 'Play selection'}
        onClick={() => run(!running)}
      >
        {running ? <Pause size={17} /> : <Play fill="currentColor" size={16} />}
      </button>
    ),
  }
}
const label = (n: number) =>
  Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0')
function Snip() {
  const [lo, L] = useState(270),
    [hi, H] = useState(300),
    [result, preview] = useState(false)
  const { at, frame, set, play } = usePlayer(285, lo, hi, 3)
  const t = (at - 225) / 120,
    drag = useRef<{ pointer: number; handle: number } | null>(null),
    skipClick = useRef(false),
    sc = useRef<HTMLDivElement>(null)
  const x = (n: number) => 20 + (n - 225) * 8
  function center(n: number) {
    const s = sc.current
    // A queued resize may arrive after switching straight to the Tiltup deep link.
    if (!s) return
    s.scrollLeft =
      (x(n) * s.querySelector('svg')!.getBoundingClientRect().width) / 1000 -
      s.clientWidth / 2
  }
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const r = new ResizeObserver(() => center(285))
    r.observe(sc.current!)
    return () => r.disconnect()
  }, [])
  function edge(i: number, n: number) {
    const v = i ? bound(n, lo + 1, 345) : bound(n, 225, hi - 1)
    if (i) H(v)
    else L(v)
    set(v)
    preview(false)
  }
  const time = (e: MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return bound(
      Math.round((((e.clientX - r.left) * 1000) / r.width - 20) / 8) + 225,
      225,
      345,
    )
  }
  function down(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0 || drag.current) return
    skipClick.current = false
    const h = (e.target as Element).closest<SVGGElement>('[data-handle]')
    if (!h) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { pointer: e.pointerId, handle: Number(h.dataset.handle) }
    skipClick.current = true
  }
  return (
    <article className="plSnip" ref={frame}>
      <div className="plCopy">
        <img src="/samples/snip.svg" alt="Momentsnip" />
        <h3>Keep just the good part.</h3>
        <p>
          Drag the lime handles to trim a web video. Play your selection to
          check the cut.
        </p>
        <b>{hi - lo} seconds</b>
        <small>
          from {label(lo)} to {label(hi)}
        </small>
      </div>
      <div className="plVideo">
        <svg
          viewBox="0 0 1600 900"
          role="img"
          aria-label="Sample video of birds flying over a valley"
        >
          <rect width="1600" height="900" fill="#ffd9c4" />
          <circle cx={880 + t * 420} cy="318" r="118" fill="#ff895e" />
          <path
            d="M0 520 220 398 380 468 560 326 760 458 900 396 1100 500 1300 376 1600 468V900H0Z"
            fill="#e48a68"
          />
          <path
            d="M0 640Q260 520 520 600T1040 590T1600 560V900H0Z"
            fill="#b3644a"
          />
          <path d="M0 770Q400 650 820 730T1600 700V900H0Z" fill="#6b3a2b" />
          <path
            transform={
              'translate(' + (t * 710 - 370) + ' ' + 10 * Math.sin(t * 20) + ')'
            }
            d="M412 246q14-14 28 0q14-14 28 0M520 196q10-10 20 0q10-10 20 0"
            fill="none"
            stroke="#241c21"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className="plBar">
          <div
            className="plRuler"
            tabIndex={0}
            ref={sc}
            role="region"
            aria-label="Scroll the timeline to see more seconds"
          >
            <svg
              viewBox="0 0 1000 86"
              preserveAspectRatio="none"
              width="1000"
              height="86"
              onPointerDown={down}
              onPointerMove={(e) => {
                if (drag.current?.pointer === e.pointerId) {
                  edge(drag.current.handle, time(e))
                  const r = sc.current!.getBoundingClientRect()
                  if (e.clientX > r.right - 21) sc.current!.scrollLeft += 10
                  if (e.clientX < r.left + 21) sc.current!.scrollLeft -= 10
                }
              }}
              onLostPointerCapture={(e) => {
                if (drag.current?.pointer === e.pointerId) drag.current = null
              }}
              onClick={(e) => {
                if (
                  !(e.target as Element).closest<SVGGElement>(
                    '[data-handle]',
                  ) &&
                  !skipClick.current &&
                  !drag.current
                ) {
                  set(time(e))
                  preview(false)
                }
              }}
            >
              <path d="M20 8H980" stroke="#55555a" strokeWidth="3" />
              <path
                d={'M' + x(lo) + ' 8H' + x(hi)}
                stroke="#e7ff5a"
                strokeWidth={3}
              />
              <rect
                x={x(lo)}
                y="19"
                width={x(hi) - x(lo)}
                height="39"
                fill="#efff570e"
              />
              {Array.from({ length: 121 }, (_, j) => j + 225).map((n) => (
                <g key={n}>
                  <path
                    d={
                      'M' +
                      x(n) +
                      ' 56V' +
                      (n % 15 === 0 ? 19 : n % 5 === 0 ? 30 : 42)
                    }
                    stroke={n >= lo && n <= hi ? '#d9eb51' : '#7d797d'}
                  />
                  {n % 15 === 0 && (
                    <text
                      x={x(n)}
                      y="75"
                      fontSize="12"
                      textAnchor="middle"
                      fill="#fff"
                    >
                      {label(n)}
                    </text>
                  )}
                </g>
              ))}
              <path d={'M' + x(at) + ' 5V59'} stroke="white" strokeWidth="2" />
              <circle cx={x(at)} cy="8" r="4" fill="white" />
              {[lo, hi].map((v, i) => (
                <g
                  key={i}
                  data-handle={i}
                  tabIndex={0}
                  role="slider"
                  aria-label={i ? 'Out point' : 'In point'}
                  aria-valuemin={i ? lo + 1 : 225}
                  aria-valuemax={i ? 345 : hi - 1}
                  aria-valuenow={v}
                  aria-valuetext={label(v)}
                  transform={'translate(' + x(v) + ' 0)'}
                  onKeyDown={(e) => {
                    const low = i ? lo + 1 : 225
                    const high = i ? 345 : hi - 1
                    const values: Record<string, number> = {
                      ArrowLeft: v - 1,
                      ArrowRight: v + 1,
                      ArrowUp: v + 1,
                      ArrowDown: v - 1,
                      Home: low,
                      End: high,
                    }
                    if (typeof values[e.key] !== 'number') return
                    e.preventDefault()
                    const n = bound(values[e.key], low, high)
                    edge(i, n)
                    center(n)
                  }}
                >
                  <rect
                    x="-14"
                    y="11"
                    width="28"
                    height="52"
                    fill="transparent"
                  />
                  <rect
                    x="-7"
                    y="17"
                    width="14"
                    height="41"
                    rx="4"
                    fill="#eaff53"
                  />
                  <path
                    stroke="#17151a"
                    strokeWidth="2"
                    d="M-2 31v13M2 31v13"
                  />
                </g>
              ))}
            </svg>
          </div>
          <div className="plTools">
            {play}
            <button
              onClick={() => {
                set(lo)
                center(lo)
              }}
            >
              In {label(lo)}
            </button>
            <button
              onClick={() => {
                set(hi)
                center(hi)
              }}
            >
              Out {label(hi)}
            </button>
            <strong>{hi - lo}s</strong>
            <button
              className="plSave"
              onClick={() => {
                set(lo)
                center(lo)
                preview(true)
              }}
            >
              Save clip
            </button>
          </div>
          <small role="status">
            {result
              ? 'Sample only · ' +
                label(lo) +
                ' – ' +
                label(hi) +
                ' selected. No file downloaded.'
              : 'Try the controls · Sample only'}
          </small>
        </div>
      </div>
    </article>
  )
}
export function LandingInTheWorks() {
  const [page, change] = useState(0)
  useEffect(() => {
    if (location.hash === '#tiltup') change(1)
  }, [])
  const [run, start] = useState(0)
  return (
    <section
      className="sl-section sl-itw-section"
      aria-labelledby="in-the-works-title"
    >
      <div className="sl-container sl-itw playShelf">
        <div className="sl-itw__head">
          <h2 id="in-the-works-title">Also in the works</h2>
        </div>
        <nav aria-label="Project demos">
          {['Momentsnip', 'Tiltup', 'BrainChat'].map((v, i) => (
            <button key={i} aria-pressed={i === page} onClick={() => change(i)}>
              <span />
              {v}
            </button>
          ))}
        </nav>
        <div className="plDemo" id="tiltup">
          {page === 0 ? (
            <Snip />
          ) : page === 1 ? (
            <Suspense fallback={<p>Loading Tiltup…</p>}>
              <Tilt />
            </Suspense>
          ) : (
            <div className="plBrain">
              <div>
                <h3>Ask about a moment.</h3>
                <p>
                  BrainChat looks through chat on your PC to explain what
                  happened.
                </p>
                <Link to="/brainchat">Explore BrainChat →</Link>
              </div>
              <div>
                <div className="sl-itw__shot" data-mode="play">
                  <BrainChatStage
                    key={run}
                    mode={
                      window.matchMedia?.('(prefers-reduced-motion: reduce)')
                        ?.matches
                        ? 'still'
                        : 'play'
                    }
                    run={run}
                  />
                </div>
                <button onClick={() => start((v) => v + 1)}>
                  <RotateCcw size={14} /> Replay
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
