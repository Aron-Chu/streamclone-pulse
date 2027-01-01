/**
 * The marks on the hub graph (L1, picked 30 Dec), as SpChart layers:
 *
 * - the bars: Twitch stacked on Kick, 2 px apart, in the chart's own bar layer;
 * - a Kick trace on the bars' count scale, broken at unmeasured samples;
 * - a hatched foot under the bars Kick was not counted on;
 * - the streamers behind the busiest bars, standing on them;
 * - the line's dot, lead and figure, at the pointed, locked or newest bar.
 *
 * Bars are drawn once in sample units and follow a zoom with the chart's group.
 * The dot and its figure follow the frame by direct writes; faces and the hatch
 * are drawn at settle.
 */
import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { buildSpLevels, compact, panelY, type SpHoverStore, type SpLayer, type SpLayerContext } from '@streampulse/pulse-charts/spchart'
import { emoteDisplaySrc } from '../../../lib/emoteAssetUrl'
import type { HubActivitySpModel } from './hubActivitySpModel'
import { kickPart, sampleMean, type HubBarKey, type HubLineKey, type HubSites } from './hubStack'
import { HubV5Avatar } from './v5/HubV5Avatar'

type Level = ReturnType<typeof buildSpLevels>[number]
export interface HubSpan { startMs: number; endMs: number }

const r1 = (v: number) => Math.round(v * 10) / 10
const r4 = (v: number) => Math.round(v * 1e4) / 1e4
/** The space between Kick's part and Twitch's, and between two narrow bars. */
const GAP_PX = 2
const barGapPx = (slotPx: number) => (slotPx >= 14 ? Math.min(8, slotPx * 0.22) : slotPx >= 8 ? GAP_PX : slotPx >= 4 ? 1 : 0.5)

const levelOf = (levels: readonly Level[], step: number) => levels.find((level) => level.step === step) ?? null

/** Bars in view and one view either side, so a drag never runs out of bars before it settles. */
function windowed(level: Level, range: { startIndex: number; endIndex: number }) {
  if (level.buckets.length <= 300) return level.buckets
  const span = range.endIndex - range.startIndex + 1
  return level.buckets.filter((b) => b.to > range.startIndex - span && b.from < range.endIndex + span)
}

const centres = (level: Level, ctx: SpLayerContext) => level.buckets.map((b) => ({ startMs: b.startMs, x: ctx.xOfIndex((b.from + b.to) / 2) }))

interface BarsInput {
  levels: readonly Level[]
  kick: HubActivitySpModel | null
  sites: HubSites
  bars: HubBarKey
  picked: HubSpan | null
  /** The bars someone stands on are brighter while nothing is picked. */
  people: readonly HubFacePerson[]
}

export function hubBarsLayer({ levels, kick, sites, bars, picked, people }: BarsInput): SpLayer {
  return {
    id: 'hub-bars',
    panel: 'rates',
    mode: 'scaled',
    bars: true,
    render(ctx) {
      const level = levelOf(levels, ctx.level.step)
      const panel = ctx.layout.rates
      if (!level || !panel) return null
      const sx = ctx.xOfIndex(1) - ctx.xOfIndex(0) || 1
      const gap = barGapPx(level.step * sx) / sx
      const base = panel.y + panel.height
      const both = bars !== 'viewers' && sites.twitch && sites.kick && kick
      const top = bars === 'viewers' ? 'v' : sites.twitch ? 't' : 'k'
      // Trace the measured Kick rate on the bars' axis. Never connect
      // across an omitted slot or a zoom bucket with incomplete coverage.
      let trace = ''
      let previousEnd = -1
      const loud = picked ? [] : placeFaces(people, centres(level, ctx), level.slotMs, ctx.width).map((f) => f.person.at)
      return (
        <g className="hub-bars" data-picked={picked ? '' : undefined} style={{ '--hub-base': `${base}px` } as CSSProperties}>
          {windowed(level, ctx.range).map((b, i) => {
            const y = panelY(panel, b.avg[0]!)
            const part = kick && sites.kick && bars !== 'viewers'
              ? kickPart(kick, kick.data[bars], ctx.data.coverage, b.from, b.to)
              : null
            if (part && !part.partial && b.observed === b.expected) {
              const x = r4((b.from + b.to) / 2)
              const yKick = r1(panelY(panel, part.value))
              // A round zero-length stroke keeps an isolated reading visible.
              trace += previousEnd === b.startMs ? `L${x} ${yKick}` : `M${x} ${yKick}h0`
              previousEnd = b.startMs + level.slotMs
            }
            const share = both ? part?.value ?? 0 : 0
            const kickY = share > 0 ? Math.max(y, panelY(panel, share)) : base
            const end = b.startMs + level.slotMs
            const on = picked ? b.startMs < picked.endMs && end > picked.startMs : loud.some((ms) => ms >= b.startMs && ms < end)
            const x = r4(b.from + gap / 2)
            const width = r4(Math.max(0.6 / sx, b.to - b.from - gap))
            const round = gap * sx < 3 ? undefined : { rx: r4(3 / sx), ry: 3 }
            const partial = b.observed < b.expected ? '' : undefined
            return (
              <g key={b.startMs} className={on ? 'hub-bar on' : 'hub-bar'} style={{ animationDelay: `${Math.round((i / level.buckets.length) * 420)}ms` }} data-bar-partial={partial}>
                <rect className={`spc-bar hb-${top}`} {...round} x={x} width={width} y={r1(y)} height={r1(Math.max(0, kickY - y - (share > 0 ? GAP_PX : 0)))} />
                {share > 0 ? <rect className="spc-bar hb-k" {...round} x={x} width={width} y={r1(kickY)} height={r1(base - kickY)} /> : null}
              </g>
            )
          })}
          {trace && (
            <g className="hub-kick-trace" fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" aria-hidden="true">
              <path d={trace} vectorEffect="non-scaling-stroke" className="hub-kick-outline" />
              <path d={trace} vectorEffect="non-scaling-stroke" data-hub-kick-line={bars} />
            </g>
          )}
        </g>
      )
    },
  }
}

/** The foot under bars Kick was not counted on: a hatch, so a shorter bar is never read as less chat. */
export function hubKickHatchLayer(levels: readonly Level[], kick: HubActivitySpModel): SpLayer {
  return {
    id: 'hub-kick-hatch',
    panel: 'rates',
    mode: 'settle',
    render(ctx) {
      const level = levelOf(levels, ctx.level.step)
      if (!level) return null
      const base = ctx.box.y + ctx.box.height
      let d = ''
      for (const b of level.buckets) {
        const a = ctx.xOfIndex(b.from)
        const z = ctx.xOfIndex(b.to)
        if (z < 0 || a > ctx.width) continue
        if (!Number.isFinite(sampleMean(kick.data.chat, kick.data.coverage, b.from, b.to))) d += `M${r1(a)} ${base - 8}H${r1(z)}V${base}H${r1(a)}Z`
      }
      if (!d) return null
      return (
        <>
          <pattern id="hub-kick-gap" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V5" stroke="#b4b4bb" strokeWidth="1.5" /></pattern>
          <path d={d} className="hub-kick-under" />
          <path d={d} fill="url(#hub-kick-gap)" data-hub-kick-hatch="" />
        </>
      )
    },
  }
}

/* ---------- the line's figure ---------- */

interface LineInput {
  levels: readonly Level[]
  /** The line's real values a sample. */
  real: ArrayLike<number>
  /** The newest sample: at rest the figure is its value, as the numbers above are. */
  latest: number | null
  line: Exclude<HubLineKey, 'off'>
  coverage: ArrayLike<number>
  hover: SpHoverStore
  picked: HubSpan | null
}

/** The line's height over a bar, as the chart draws it, and its real value there. */
export function linePoint(level: Level, bar: Level['buckets'][number], overlay: ArrayLike<number>, real: ArrayLike<number>, coverage: ArrayLike<number>) {
  return { u: (bar.from + bar.to) / 2, drawn: sampleMean(overlay, coverage, bar.from, bar.to), value: sampleMean(real, coverage, bar.from, bar.to) }
}

function LineFigure({ ctx, input, level }: { ctx: SpLayerContext; input: LineInput; level: Level }) {
  const dot = useRef<HTMLSpanElement>(null)
  const lead = useRef<HTMLSpanElement>(null)
  const tag = useRef<HTMLSpanElement>(null)
  const { hover, picked, real, coverage, latest } = input
  useLayoutEffect(() => {
    const overlay = ctx.data.overlay
    const { buckets } = level
    const draw = () => {
      const [d, l, t] = [dot.current, lead.current, tag.current]
      if (!d || !l || !t || !overlay) return
      const bar = hover.get()?.bar
      let hit = bar ? buckets.find((b) => b.from <= bar.fromIndex && b.to > bar.fromIndex) : picked ? buckets.find((b) => b.startMs + level.slotMs > picked.startMs && b.startMs < picked.endMs) : null
      // at rest: the newest bar in view the line reaches
      for (let i = buckets.length - 1; !hit && !bar && !picked && i >= 0; i -= 1) {
        if (buckets[i]!.from <= ctx.range.endIndex && Number.isFinite(sampleMean(real, coverage, buckets[i]!.from, buckets[i]!.to))) hit = buckets[i]
      }
      const at = hit ? linePoint(level, hit, overlay, real, coverage) : null
      const x = at ? ctx.frame.xOfIndex(at.u) : Number.NaN
      const off = !at || !Number.isFinite(at.drawn) || !Number.isFinite(at.value) || !(x >= 0 && x <= ctx.width)
      for (const el of [d, l, t]) el.hidden = off
      if (off) return
      const y = ctx.yRates(at.drawn) - ctx.box.y
      d.style.transform = `translate(${r1(x)}px, ${r1(y)}px)`
      l.style.transform = `translate(${r1(x)}px, ${r1(y)}px) scaleX(${r4(Math.max(0, ctx.width - x) / 1000)})`
      t.style.transform = `translate(0, ${r1(y)}px)`
      const now = !bar && !picked && latest != null && latest >= hit!.from && latest < hit!.to ? real[latest]! : Number.NaN
      const shown = Math.round(Number.isFinite(now) ? now : at.value)
      // the tag stands in the narrow tick column: no decimal from 100K up
      t.textContent = shown >= 1e5 && shown < 999_500 ? `${Math.round(shown / 1000)}K` : compact(shown)
    }
    draw()
    const offs = [hover.subscribe(draw), ctx.frame.subscribe(draw)]
    return () => offs.forEach((stop) => stop())
  }, [ctx, level, hover, picked, real, coverage, latest])
  return (
    <div className="hub-line-mark" data-line={input.line} aria-hidden="true">
      <span ref={lead} className="hub-line-lead" />
      <span ref={dot} className="hub-line-dot"><i /></span>
      <span ref={tag} className="hub-line-tag" style={{ left: ctx.width + 4 }} data-hub-line-figure="" />
    </div>
  )
}

export function hubLineLayer(input: LineInput): SpLayer {
  return {
    id: 'hub-line',
    panel: 'rates',
    mode: 'frame',
    surface: 'html',
    render(ctx) {
      const level = levelOf(input.levels, ctx.level.step)
      return level ? <LineFigure ctx={ctx} input={input} level={level} /> : null
    },
  }
}

/* ---------- streamers on their bars ---------- */

export interface HubFacePerson {
  key: string
  login: string
  name: string
  src?: string | null
  at: number
  chatPerMin: number
  /** "5.8× usual", when the server compared it. */
  usual: string | null
  emote?: { name: string; src?: string } | null
}

export interface PlacedFace { person: HubFacePerson; bar: number; x: number }

const FACE_PX = 34
/** Name and "× usual" over a face, so two never touch. */
const FACE_APART = { wide: 104, phone: 66 } as const
const FACE_MOST = { wide: 5, phone: 3 } as const

/**
 * Who stands on the graph: the busiest chat first, one place a streamer, spaced
 * so their names never touch. The locked bar's streamer always has a place.
 */
export function placeFaces(people: readonly HubFacePerson[], bars: readonly { startMs: number; x: number }[], slotMs: number, width: number, picked: HubSpan | null = null): PlacedFace[] {
  const size = width < 720 ? 'phone' : 'wide'
  const inPick = (p: HubFacePerson) => picked != null && p.at >= picked.startMs && p.at < picked.endMs
  const order = people.slice().sort((a, b) => Number(inPick(b)) - Number(inPick(a)) || b.chatPerMin - a.chatPerMin || a.at - b.at)
  const out: PlacedFace[] = []
  for (const person of order) {
    if (out.length >= FACE_MOST[size]) break
    const bar = bars.findIndex((b) => person.at >= b.startMs && person.at < b.startMs + slotMs)
    if (bar < 0 || out.some((f) => f.person.login === person.login)) continue
    const x = bars[bar]!.x
    if (x < 0 || x > width || out.some((f) => Math.abs(f.x - x) < FACE_APART[size])) continue
    out.push({ person, bar, x })
  }
  return out
}

/** Half a name's width over a face, and the space it keeps from the plot's edge. */
const NAME_HALF_PX = 46

/** Whether the line drawn through `points` runs through a name's box: its middle `x`, its bottom and its height. */
export function lineCrossesName(points: readonly { x: number; y: number }[], x: number, bottom: number, height: number): boolean {
  const [left, right, top] = [x - NAME_HALF_PX, x + NAME_HALF_PX, bottom - height]
  return points.some((b, i) => {
    const a = points[i - 1]
    if (!a || !Number.isFinite(a.y) || !Number.isFinite(b.y) || b.x < left || a.x > right) return false
    const yAt = (at: number) => a.y + (b.y - a.y) * (b.x > a.x ? (Math.min(b.x, Math.max(a.x, at)) - a.x) / (b.x - a.x) : 0)
    const [from, to] = [yAt(left), yAt(right)]
    return Math.min(from, to) < bottom && Math.max(from, to) > top
  })
}

/** A face stands on the taller of its bar and the line there, so it never covers the line; a name the line would run through stays off, unless its bar is picked. */
export function hubPeopleLayer(levels: readonly Level[], people: readonly HubFacePerson[], picked: HubSpan | null): SpLayer | null {
  if (!people.length) return null
  return {
    id: 'hub-people',
    panel: 'rates',
    mode: 'settle',
    surface: 'html',
    render(ctx) {
      const level = levelOf(levels, ctx.level.step)
      if (!level) return null
      const { buckets } = level
      const { overlay, coverage } = ctx.data
      const faces = placeFaces(people, centres(level, ctx), level.slotMs, ctx.width, picked)
      const phone = ctx.width < 720
      const lineAt = (at: Level['buckets'][number]) => {
        const value = overlay ? sampleMean(overlay, coverage, at.from, at.to) : Number.NaN
        return { x: ctx.xOfIndex((at.from + at.to) / 2), y: Number.isFinite(value) ? ctx.yRates(value) - ctx.box.y : Number.NaN }
      }
      const linePoints = overlay && faces.length ? buckets.map(lineAt) : []
      return faces.map(({ person, bar, x: barX }, n) => {
        const b = buckets[bar]!
        // the whole face stays on the plot, at the first and last bar too
        const x = Math.min(Math.max(barX, FACE_PX / 2), ctx.width - FACE_PX / 2 - 2)
        const line = overlay ? sampleMean(overlay, coverage, b.from, b.to) : Number.NaN
        const y = Math.min(ctx.yRates(b.avg[0]!), Number.isFinite(line) ? ctx.yRates(line) - 5 : Infinity) - ctx.box.y - 7
        const on = picked != null && b.startMs < picked.endMs && b.startMs + level.slotMs > picked.startMs
        const words = person.usual
        // a name at the plot's edge leans inward, over its own face
        const half = NAME_HALF_PX
        const lean = x < half ? half - x : x > ctx.width - half ? ctx.width - half - x : 0
        const named = on || ((!phone || (n === 0 && !picked)) && !lineCrossesName(linePoints, x + lean, y - FACE_PX - 4, words ? 32 : 16))
        const emoteSrc = person.emote?.src ? emoteDisplaySrc(person.emote.src, 18) : undefined
        return (
          <span key={person.key} className={`hub-face${on ? ' on' : picked ? ' dim' : ''}`} style={{ left: r1(x), top: r1(y), animationDelay: `${480 + n * 110}ms` }}
            role="img" aria-label={`${person.name}${words ? `, ${words}` : ''}`} data-hub-person="">
            {named ? (
              <span className="hub-face-t" style={lean ? { transform: `translateX(calc(-50% + ${r1(lean)}px))` } : undefined} aria-hidden="true">
                <b>{person.name}</b>
                {words ? <span>{words}</span> : null}
              </span>
            ) : null}
            <span className="hub-face-a">
              <HubV5Avatar login={person.login} name={person.name} src={person.src} size={FACE_PX} />
              {emoteSrc ? <img className="hub-face-e" loading="lazy" src={emoteSrc} alt="" width={18} height={18} decoding="async" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none' }} /> : null}
            </span>
          </span>
        )
      })
    },
  }
}
