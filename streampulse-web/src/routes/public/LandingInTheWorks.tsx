import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { buttonClass } from '../../ui/primitives'
import { useMatchMedia } from '../../ui/hooks/useMatchMedia'
import { BrainChatStage, ClipFindStage, ReplayForgeStage, type StageMode } from './LandingInTheWorksStages'
import './landingInTheWorks.css'

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
// The prerender renders this section, where a layout effect warns and does nothing.
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect
const canAnimate = () => typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function'

type Key = 'bc' | 'rf' | 'cf'
interface Product {
  key: Key
  name: string
  line: string
  note: string
  /** What the moving picture shows, read once by a screen reader in place of the picture's own words. */
  picture: string
  demoLink?: string
}

/** Board demos-1dec calls: BrainChat first as now, ReplayForge next (it starts from a StreamPulse moment), ClipFind last. */
const PRODUCTS: readonly Product[] = [
  {
    key: 'bc',
    name: 'BrainChat',
    line: 'Says what Twitch chat was about around a moment, and answers questions about a stream.',
    note: 'It runs on your own PC and isn’t connected to the extension. There’s no date and nothing to sign up for.',
    picture: 'Picture of BrainChat on a made-up stream: chat peaks at Moment 8, 41:20, and it answers “When did chat go off?”',
    demoLink: '/brainchat',
  },
  {
    key: 'rf',
    name: 'ReplayForge',
    line: 'Turns a good moment into a vertical clip you check and download.',
    note: 'You check the framing and the captions, then download it. Nothing is posted for you.',
    picture: 'Picture of ReplayForge turning a StreamPulse moment into a vertical clip with captions, ready to download.',
  },
  {
    key: 'cf',
    name: 'ClipFind',
    line: 'Finds your Twitch markers and clips in your own recording.',
    note: 'It matches your recording on your PC, and the recording never leaves it. It goes online only to read your Twitch markers and clips, after you sign in.',
    picture: 'Picture of ClipFind finding a clip at 1:37:30 in a 4 hour recording and listing YouTube chapters.',
  },
]

const STAGES = { bc: BrainChatStage, rf: ReplayForgeStage, cf: ClipFindStage } as const

function DemoLink({ to }: { to: string }) {
  return (
    <Link to={to} className={buttonClass('outline', 'sm', { className: 'sl-itw__link' })}>
      See the demo
      <ArrowRight size={14} aria-hidden="true" />
    </Link>
  )
}

/**
 * Also in the works (board demos-1dec, ★ A; replaces the BrainChat card, ★ B1 11-22): under the extension demo, the
 * three tools that aren't out yet. Names on the left, one demo on the right; on a phone the names become a three-way
 * switch over it. A demo plays once when it is first mostly in view, or when its name is picked; nothing advances on
 * its own. Replay runs it again. Reduced motion, no script or a section already on screen shows each demo's last frame.
 *
 * The switch (front accuracy board W1, 1 Dec): one highlight slides to the picked name (240 ms) and its note opens
 * (200 ms); the closed notes stay rendered, inert. The old picture fades out on top (120 ms) while the new one rises
 * 8 px into place (200 ms, after 60 ms), and on a phone the box eases to the new demo's height (200 ms). The new demo
 * starts from its opening frame. Reduced motion swaps at once.
 */
export function LandingInTheWorks() {
  const reduced = useMatchMedia(REDUCED_MOTION)
  const [pick, setPick] = useState<Key>('bc')
  const [mode, setMode] = useState<StageMode>('still')
  const [run, setRun] = useState(0)
  const stage = useRef<HTMLDivElement>(null)
  const settled = useRef(false)
  const nav = useRef<HTMLDivElement>(null)
  const mark = useRef<HTMLSpanElement>(null)
  const notes = useRef(new Map<Key, HTMLDivElement>())
  const pickRef = useRef(pick)
  pickRef.current = pick
  const [placed, setPlaced] = useState(false)
  const [glide, setGlide] = useState(false)
  // The demo on its way out: kept as it was (same props) on top of the new one until it has faded.
  const [leaving, setLeaving] = useState<{ key: Key; mode: StageMode; run: number; height: number } | null>(null)

  useEffect(() => {
    if (reduced) {
      settled.current = true
      setMode('still')
      return undefined
    }
    const el = stage.current
    if (settled.current || !el || typeof IntersectionObserver === 'undefined') return undefined
    const box = el.getBoundingClientRect()
    if (box.bottom > 0 && box.top < window.innerHeight) {
      settled.current = true
      return undefined
    }
    setMode('ready')
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      io.disconnect()
      settled.current = true
      setRun((n) => n + 1)
      setMode('play')
    }, { threshold: 0.45 })
    io.observe(el)
    return () => io.disconnect()
  }, [reduced])

  const play = () => {
    settled.current = true
    if (reduced) {
      setMode('still')
      return
    }
    setRun((n) => n + 1)
    setMode('play')
  }

  const choose = (key: Key) => {
    if (key === pick) return
    setLeaving(reduced || !canAnimate() ? null : { key: pick, mode, run, height: stage.current?.offsetHeight ?? 0 })
    setPick(key)
    play()
  }

  // The highlight goes where the picked name will be once its note is open (the board's measure).
  useClientLayoutEffect(() => {
    const box = nav.current
    const hl = mark.current
    if (!box || !hl) return undefined
    const place = () => {
      const items = Array.from(box.querySelectorAll<HTMLElement>('.sl-itw__item'))
      const at = PRODUCTS.findIndex((p) => p.key === pickRef.current)
      const li = items[at]
      const list = li?.parentElement
      if (!li || !list) return
      const css = getComputedStyle(list)
      let y = li.offsetTop
      let h = li.offsetHeight
      if (css.flexDirection !== 'row') {
        const gap = Number.parseFloat(css.rowGap) || 0
        y = items[0]!.offsetTop
        items.forEach((item, i) => {
          const more = item.querySelector<HTMLElement>('.sl-itw__more')
          const full = item.offsetHeight - (more?.offsetHeight ?? 0) + (i === at ? more?.firstElementChild?.scrollHeight ?? 0 : 0)
          if (i < at) y += full + gap
          if (i === at) h = full
        })
      }
      hl.style.transform = `translate(${li.offsetLeft}px, ${y}px)`
      hl.style.width = `${li.offsetWidth}px`
      hl.style.height = `${h}px`
    }
    place()
    setPlaced(true)
    const sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    sized?.observe(box)
    void document.fonts?.ready.then(place)
    return () => sized?.disconnect()
  }, [pick])

  // Transitions only after the first placement, and never with reduced motion.
  useEffect(() => {
    if (!placed || reduced) { setGlide(false); return undefined }
    const frame = requestAnimationFrame(() => setGlide(true))
    return () => cancelAnimationFrame(frame)
  }, [placed, reduced])

  // A closed note is collapsed and inert (React 18 has no inert prop).
  useClientLayoutEffect(() => {
    notes.current.forEach((el, key) => { el.inert = key !== pick })
  }, [pick])

  // The swap of pictures.
  useClientLayoutEffect(() => {
    const box = stage.current
    if (!box || !leaving) return undefined
    const incoming = box.querySelector<HTMLElement>(':scope > [data-stage="in"]')
    const outgoing = box.querySelector<HTMLElement>(':scope > [data-stage="out"]')
    const runs: Animation[] = []
    if (incoming) {
      runs.push(incoming.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
        { duration: 200, delay: 60, easing: EASE, fill: 'backwards' }))
    }
    const to = box.offsetHeight
    if (leaving.height && Math.abs(to - leaving.height) > 1) {
      runs.push(box.animate([{ height: `${leaving.height}px` }, { height: `${to}px` }], { duration: 200, easing: EASE }))
    }
    if (outgoing) {
      const fade = outgoing.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-out', fill: 'forwards' })
      fade.onfinish = () => setLeaving(null)
      runs.push(fade)
    } else setLeaving(null)
    return () => runs.forEach((a) => { a.onfinish = null; a.cancel() })
  }, [leaving])

  const current = PRODUCTS.find((p) => p.key === pick)!
  const Stage = STAGES[pick]
  const Leaving = leaving ? STAGES[leaving.key] : null

  return (
    <section className="sl-section sl-itw-section" aria-labelledby="in-the-works-title">
      <div className="sl-container sl-itw" data-testid="landing-in-the-works">
        <div className="sl-itw__head">
          <div>
            <h2 id="in-the-works-title">Also in the works</h2>
            <p>Three tools we’re building next to the extension. None is out yet.</p>
          </div>
          <span className="sl-itw__soon">Coming later</span>
        </div>
        <div className="sl-itw__card">
          <div className="sl-itw__nav" ref={nav} data-placed={placed ? '' : undefined} data-glide={glide ? '' : undefined}>
          <span className="sl-itw__hl" ref={mark} aria-hidden="true" />
          <ul className="sl-itw__list" aria-label="Tools in the works">
            {PRODUCTS.map((p) => (
              <li key={p.key} className="sl-itw__item" data-on={p.key === pick ? '' : undefined}>
                <button
                  type="button"
                  className="sl-itw__pick"
                  aria-pressed={p.key === pick}
                  aria-controls="in-the-works-demo"
                  onClick={() => choose(p.key)}
                >
                  <span className="sl-itw__name" style={{ '--dot': `var(--sl-itw-${p.key})` } as CSSProperties}>{p.name}</span>
                  <span className="sl-itw__line">{p.line}</span>
                </button>
                <div
                  className="sl-itw__more"
                  aria-hidden={p.key === pick ? undefined : true}
                  ref={(el) => { if (el) notes.current.set(p.key, el); else notes.current.delete(p.key) }}
                >
                  <div className="sl-itw__clip">
                    <p><b>It isn’t out yet.</b> {p.note}</p>
                    {p.demoLink ? <DemoLink to={p.demoLink} /> : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          </div>
          <div className="sl-itw__stage" id="in-the-works-demo">
            <div className="sl-itw__copy">
              <p>{current.line} <b>Not out yet.</b></p>
              {current.demoLink ? <DemoLink to={current.demoLink} /> : null}
            </div>
            <div ref={stage} className="sl-itw__shot" data-mode={mode} role="img" aria-label={current.picture}>
              <div key={pick} data-stage="in"><Stage mode={mode} run={run} /></div>
              {leaving && Leaving ? (
                <div key={leaving.key} data-stage="out" aria-hidden="true"><Leaving mode={leaving.mode} run={leaving.run} /></div>
              ) : null}
            </div>
            <div className="sl-itw__foot">
              <p>Made-up stream and clips. A simplified picture of the app’s real screen.</p>
              {reduced ? null : (
                <button type="button" className="sl-itw__replay" onClick={play}>Replay</button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
