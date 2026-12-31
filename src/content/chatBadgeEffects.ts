import { CHORUS_LINE } from '../shared/brandPeak.ts'
import type { ChatNameEffectsMode } from '../shared/chatBadges.ts'
import { CHAT_LINE, type ChatStyle } from './chatLines.ts'

/**
 * Supporter name effects in chat, the "unusual effects" library (panel board
 * ★N1 ★V1): Flare, Orrery, Gold dust and Neon trail, then Press, Tide and
 * Marquee (name-effects-more board, ★E9–E11). A Supporter's effect is the
 * optional 6th field of their signed list entry; until the server publishes
 * one, nothing here runs and no stylesheet is added.
 *
 * The board's rules: an effect plays once, 1.2 s, when its line arrives, and
 * again when the name is pointed at, at least 1.7 s after it last played. At
 * most 3 play at once, so a busy chat never fills with them. Each stays inside
 * the name's own row, behind the letters, and leaves nothing behind: its layer
 * is added for the play and removed after it. Calm plays only the quiet part,
 * without particles: Neon trail's line, Gold dust's sheen, Tide, Press's inks
 * a pixel apart and Marquee's bulbs unlit. Off and reduced motion play
 * nothing.
 *
 * The same scoped exception as the crests (owner decision D3): only our own
 * aria-hidden nodes and `data-sp-ne*` attributes are added, and the
 * decorator's undecorate removes them. Sizes come from the name's letter
 * count. Neon trail in Full also goes all the way round its line (neon
 * board N3, 11 Dec): the line's box comes from an IntersectionObserver,
 * which the browser fills in after its own layout, so nothing forces a
 * reflow. Until then, and without one, the trail draws under the name.
 *
 * A new effect is one more case in `build` and its rules in `nameEffectsCss`,
 * plus its code in the signed list's 6th field.
 */

/** Effect codes 1–7 in the signed list's 6th field; 0 is none. */
export const NAME_EFFECTS = ['flare', 'orrery', 'gold', 'trail', 'press', 'tide', 'marquee'] as const
export type NameEffect = typeof NAME_EFFECTS[number]
/** The effects whose layer still plays in Calm (Tide and the sheen paint the letters). */
const CALM_LAYERS: readonly NameEffect[] = ['trail', 'press', 'marquee']
/** Press's three inks: colour, where it starts (px) and its delay (ms). */
const INKS = [['#39c2ff', -2, -3, 0], ['#ff4fa3', 2, 2, 40], ['#ffd23f', 0, 4, 80]] as const
export const MAX_PLAYING = 3
/** One play, and the hold before its layer goes and its slot frees up. */
export const PLAY_MS = 1200
const HOLD_MS = 1250
/** Neon trail all the way round the line: its play, and its hold. */
export const ROUND_MS = 2000
const ROUND_HOLD_MS = 2050
const REPLAY_MS = 1700
/** About one letter of a 13 px bold chat name, so nothing reads layout. */
const LETTER_PX = 7.2
const SVG = 'http://www.w3.org/2000/svg'
export const NAME_EFFECTS_STYLE_ID = 'streampulse-chat-name-effects'

/** The element that shows the author's name: the one the paint goes on. */
export function chatName(line: Element, style: ChatStyle): Element | null {
  return line.querySelector(style === 'native' ? '.chat-author__display-name' : '.seventv-chat-user-username')
}

/** A 7TV name that 7TV already paints keeps 7TV's paint (and gets no sheen). */
export function sevenTvPainted(name: Element): boolean {
  return Boolean(name.querySelector('.seventv-painted-content')) || /background-image/.test(name.getAttribute('style') ?? '')
}

export function reducedMotion(doc: Document): boolean {
  return doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
}

/** The board's seeded random, so a name's pieces sit the same way each time. */
function seeded(seed: number): () => number {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => (s = s * 16807 % 2147483647) / 2147483647
}

const px = (value: number) => `${value.toFixed(1)}px`
const ms = (value: number) => `${Math.round(value)}ms`

/** The logo's three bars, 7 px tall, centred at x0 on a foot at y. */
function bars(x0: number, foot: number): string {
  const scale = 7 / 44
  // The shared path uses absolute M and L coordinate pairs.
  return Array.from(CHORUS_LINE.matchAll(/([\d.]+) ([\d.]+)/g), ([, x, y]) =>
    `${(x0 + (Number(x) - 32) * scale).toFixed(2)} ${(foot - (49 - Number(y)) * scale).toFixed(2)}`
  ).join(' L')
}

/** The logo at 40% of the name, on a line along the row's foot. */
function trailPath(width: number): string {
  return `M0 8.5 L${bars(0.4 * width, 8.5)} L${width.toFixed(1)} 8.5`
}

/**
 * All the way round a w×h line: from under the name (at x, n wide), through
 * the logo, along the foot, up the end, back along the top and down, home.
 */
function roundPath(w: number, h: number, x: number, n: number): string {
  const r = Math.min(7, h / 2 - 1.5)
  const f = (v: number) => v.toFixed(1)
  return `M${f(x)} ${f(h - 1.5)} L${bars(x + 0.4 * n, h - 1.5)} H${f(w - 1.5 - r)} q${f(r)} 0 ${f(r)} ${f(-r)} V${f(1.5 + r)} q0 ${f(-r)} ${f(-r)} ${f(-r)}`
    + ` H${f(1.5 + r)} q${f(-r)} 0 ${f(-r)} ${f(r)} V${f(h - 1.5 - r)} q0 ${f(r)} ${f(r)} ${f(r)} H${f(x)}`
}

const LINES = Object.values(CHAT_LINE).join()

/**
 * Full Neon trail goes round its whole line once the browser hands over the
 * line's and the name's boxes: the layer, still inside the name, is moved
 * and sized to the line. A line with no size keeps the trail under the name.
 */
function goRound(layer: HTMLElement, name: Element, line: Element): IntersectionObserver {
  const boxes = new Map<Element, DOMRectReadOnly>()
  const watch = new IntersectionObserver(entries => {
    for (const entry of entries) boxes.set(entry.target, entry.boundingClientRect)
    const box = boxes.get(line)
    const at = boxes.get(name)
    if (!box || !at) return
    watch.disconnect()
    const svg = layer.firstElementChild
    if (!layer.isConnected || !box.width || !box.height || !svg) return
    const x = at.left - box.left
    layer.classList.add('sp-ne-r')
    layer.style.cssText = `left:${px(-x)};top:${px(box.top - at.top)};width:${px(box.width)};height:${px(box.height)}`
    svg.setAttribute('class', 'sp-ne-tr sp-ne-rt')
    svg.setAttribute('viewBox', `0 0 ${box.width.toFixed(1)} ${box.height.toFixed(1)}`)
    svg.lastElementChild?.setAttribute('d', roundPath(box.width, box.height, x, at.width))
  })
  watch.observe(line)
  watch.observe(name)
  return watch
}

let gradients = 0

/**
 * One play's pieces. Calm keeps only the quiet layers; null is nothing to
 * draw in the layer (Tide only paints the letters).
 */
function build(doc: Document, effect: NameEffect, text: string, calm: boolean): HTMLElement | null {
  if (effect === 'tide' || (calm && !CALM_LAYERS.includes(effect))) return null
  const width = Math.max(24, Array.from(text).length * LETTER_PX)
  const random = seeded(Math.round(width) * 131 + effect.length)
  const layer = doc.createElement('span')
  layer.className = 'sp-ne'
  layer.setAttribute('aria-hidden', 'true')
  const add = (name: string, props: Record<string, string> = {}) => {
    const piece = doc.createElement('i')
    piece.className = name
    for (const key in props) piece.style.setProperty(key, props[key])
    layer.append(piece)
    return piece
  }
  switch (effect) {
    case 'flare': {
      // A fuse runs under the baseline and short flames rise from below the letters.
      add('sp-ne-em')
      const count = Math.max(5, Math.min(10, Math.round(width / 9)))
      for (let i = 0; i < count; i++) {
        const at = (i + 0.5) / count
        add('sp-ne-fl', { left: `calc(${(at * 100).toFixed(1)}% + ${px((random() - 0.5) * 4)})`, '--w': px(6 + random() * 2), '--h': px(9 + random() * 3), '--dl': ms(60 + at * 600) })
      }
      break
    }
    case 'orrery':
      // One planet and a moon lap the name on a flat orbit inside the row.
      add('sp-ne-ob')
      for (let i = 0; i < 4; i++) add('sp-ne-sr', { left: `calc(2px + (100% - 4px) * ${random().toFixed(3)})`, top: `${(10 + random() * 80).toFixed(1)}%`, '--dl': ms(150 + random() * 600) })
      add('sp-ne-pl')
      add('sp-ne-mo')
      break
    case 'gold':
      // The sheen is on the name itself; the dust settles under it.
      for (let i = 0; i < 10; i++) {
        const at = random()
        add('sp-ne-gd', { left: `${(at * 100).toFixed(1)}%`, '--s': px(2.2 + random() * 1.2), '--dx': px((random() - 0.5) * 6), '--dl': ms(150 + at * 380 + random() * 40) })
      }
      break
    case 'trail': {
      // The logo draws under the name, then fades.
      const id = `sp-ne-g${++gradients}`
      const svg = doc.createElementNS(SVG, 'svg')
      svg.setAttribute('class', 'sp-ne-tr')
      svg.setAttribute('viewBox', `0 0 ${width.toFixed(1)} 9`)
      svg.setAttribute('preserveAspectRatio', 'none')
      const gradient = doc.createElementNS(SVG, 'linearGradient')
      gradient.setAttribute('id', id)
      for (const [offset, color] of [['0', '#ff86dc'], ['1', '#7ae6ff']]) {
        const stop = doc.createElementNS(SVG, 'stop')
        stop.setAttribute('offset', offset)
        stop.setAttribute('stop-color', color)
        gradient.append(stop)
      }
      const path = doc.createElementNS(SVG, 'path')
      path.setAttribute('d', trailPath(width))
      path.setAttribute('pathLength', '100')
      path.setAttribute('stroke', `url(#${id})`)
      svg.append(gradient, path)
      layer.append(svg)
      break
    }
    case 'press': {
      // Three inks start apart behind the name and slide into register, the
      // way a print lines up; Calm starts them a pixel apart. The text is each
      // piece's CSS content, so the name's own text never changes.
      const k = calm ? 0.34 : 1
      for (const [color, x, y, delay] of INKS) add('sp-ne-pr', { '--c': color, '--x': px(x * k), '--y': px(y * k), '--dl': ms(delay) }).setAttribute('data-t', text)
      break
    }
    case 'marquee':
      // Bulbs above and below the name. Light runs along the top and back
      // along the bottom once; Calm shows them unlit.
      add('sp-ne-mq')
      add('sp-ne-mq sp-ne-mb')
      if (!calm) {
        add('sp-ne-mq sp-ne-ml', { '--dl': '60ms' })
        add('sp-ne-mq sp-ne-mb sp-ne-ml', { '--dl': '540ms' })
      }
      break
  }
  return layer
}

/**
 * Plays effects on names the decorator marked with `data-sp-ne` (the code).
 * The name is positioned and its parent isolated only while it plays, so the
 * layer (z-index -1) paints behind the letters and their paint.
 */
export class NameEffects {
  mode: ChatNameEffectsMode = 'full'
  private playing = 0
  private last = new WeakMap<Element, number>()
  private current = new WeakMap<Element, number>()
  private plays = 0

  constructor(private doc: Document) {}

  /** Whether `name` started playing. */
  play(name: Element, now = Date.now()): boolean {
    const effect = NAME_EFFECTS[Number(name.getAttribute('data-sp-ne')) - 1]
    if (!effect || this.mode === 'off' || this.playing >= MAX_PLAYING || name.hasAttribute('data-sp-ne-go') || reducedMotion(this.doc)) return false
    const calm = this.mode === 'calm'
    // Gold dust's sheen ('') and Tide's wave ('w') paint the letters; a name
    // 7TV paints keeps 7TV's paint.
    let fill: string | null = effect === 'gold' ? '' : effect === 'tide' ? 'w' : null
    if (fill !== null && sevenTvPainted(name)) fill = null
    const layer = build(this.doc, effect, name.textContent ?? '', calm)
    if (!layer && fill === null) return false
    const line = effect === 'trail' && !calm && layer && typeof IntersectionObserver === 'function' ? name.closest(LINES) : null
    this.style()
    const host = name.parentElement
    host?.setAttribute('data-sp-ne-h', '')
    name.setAttribute('data-sp-ne-go', '')
    if (fill !== null) name.setAttribute('data-sp-ne-s', fill)
    if (layer) name.append(layer)
    const watch = line && layer ? goRound(layer, name, line) : null
    this.playing += 1
    this.last.set(name, now)
    const play = ++this.plays
    this.current.set(name, play)
    setTimeout(() => {
      this.playing -= 1
      watch?.disconnect()
      layer?.remove()
      // A newer play on the same name (after an undecorate) keeps its marks.
      if (this.current.get(name) !== play) return
      name.removeAttribute('data-sp-ne-go')
      name.removeAttribute('data-sp-ne-s')
      host?.removeAttribute('data-sp-ne-h')
    }, watch ? ROUND_HOLD_MS : HOLD_MS)
    return true
  }

  /** Pointing at a name plays it again, once it has rested. */
  replay(name: Element, now = Date.now()): boolean {
    return now - (this.last.get(name) ?? -Infinity) >= REPLAY_MS && this.play(name, now)
  }

  /** The rules go in with the first play, so a list with no effects adds no stylesheet. */
  private style(): void {
    if (this.doc.getElementById(NAME_EFFECTS_STYLE_ID)) return
    const element = this.doc.createElement('style')
    element.id = NAME_EFFECTS_STYLE_ID
    element.textContent = nameEffectsCss()
    ;(this.doc.head ?? this.doc.documentElement).append(element)
  }

  /** Removes the stylesheet; the decorator's undecorate removes the rest. */
  stop(): void {
    this.doc.getElementById(NAME_EFFECTS_STYLE_ID)?.remove()
  }
}

/** The paint images per wave, used by chatBadgeCss and under Gold dust's sheen. */
export const PAINT_IMAGES = [
  'linear-gradient(100deg,var(--sp-a),var(--sp-b) 40%,var(--sp-a) 68%,var(--sp-c))',
  'repeating-linear-gradient(100deg,var(--sp-a) 0,var(--sp-b) .16em,var(--sp-c) .34em,var(--sp-a) .5em)',
  'linear-gradient(180deg,var(--sp-d) 0%,var(--sp-a) 47%,var(--sp-c) 53%,var(--sp-b) 100%)',
  'linear-gradient(90deg,var(--sp-a),var(--sp-b),var(--sp-c),var(--sp-b),var(--sp-a))',
] as const

const SHEEN = 'linear-gradient(100deg,#0000 32%,#fff1c2 43%,#ffd36b 50%,#d99a2b 57%,#0000 68%)'
const SHEEN_RUN = 'animation:sp-ne-sheen 700ms cubic-bezier(.4,.1,.2,1) both'
const TIDE_RUN = 'animation:sp-ne-tide 1100ms cubic-bezier(.5,.05,.3,1) both'

/** Tide's water: dim above a bright wave line, 14 px a wave, twice the name's height (colours as #rrggbbaa). */
const tideWave = (water: string, line: string) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 40' preserveAspectRatio='none'%3E%3Cpath d='M0 0H14V20Q10.5 23 7 20T0 20Z' fill='%23${water}'/%3E%3Cpath d='M0 20Q3.5 17 7 20T14 20' fill='none' stroke='%23${line}' stroke-width='1.2'/%3E%3C/svg%3E")`

/** One play's image over each wave's paint, for the effects that paint the letters. */
const overPaint = (attribute: string, image: string, run: string, size: string) => PAINT_IMAGES
  .map((paint, wave) => `span[data-sp-paint][data-sp-wave="${wave}"]${attribute}{background-image:${image},${paint};${run}${wave === 3 ? `;background-size:${size}300% 100%;--sp-p:50% 0` : ''}}`).join('')

/** An orbit lap as keyframes: 25 points on a flat ellipse, from `start` degrees. */
function orbit(name: string, start: number): string {
  let frames = ''
  for (let k = 0; k <= 24; k++) {
    const a = (start + k * 15) * Math.PI / 180
    frames += `${(k / 24 * 100).toFixed(2)}%{left:${(50 + 38 * Math.cos(a)).toFixed(1)}%;top:${(50 + 36 * Math.sin(a)).toFixed(1)}%;opacity:${Math.min(1, k / 2, (24 - k) / 3).toFixed(2)}}`
  }
  return `@keyframes ${name}{${frames}}`
}

/**
 * The board's effect rules, renamed to sp-ne-*. A keyframe that leaves out a
 * property starts or ends at the piece's own value: opacity 0 (`.sp-ne>*`),
 * no scale or translate, and whatever its rule sets.
 */
export function nameEffectsCss(): string {
  const light = 'html.tw-root--theme-light '
  return '[data-sp-ne-h]{isolation:isolate}[data-sp-ne-go]{position:relative}'
    + '.sp-ne{position:absolute;left:0;right:0;top:-5px;bottom:-5px;z-index:-1;overflow:hidden;pointer-events:none}.sp-ne>*{position:absolute;display:block;opacity:0}'
    // E1 Flare
    + '.sp-ne-em{left:4px;bottom:5px;width:5px;height:5px;margin-left:-2.5px;border-radius:50%;background:#fff3c4;box-shadow:0 0 5px 2px #ff9a3d;animation:sp-ne-fuse 760ms cubic-bezier(.4,0,.6,1) both}'
    + '.sp-ne-fl{bottom:2px;width:var(--w);height:var(--h);margin-left:calc(var(--w)/-2);border-radius:50% 50% 45% 45%/70% 70% 30% 30%;transform-origin:50% 100%;background:linear-gradient(to top,#ffe08a,#ff8a1f 45%,#ff460000);filter:drop-shadow(0 0 2px #ff781ecc);animation:sp-ne-flame 480ms ease-out var(--dl) both}'
    + '@keyframes sp-ne-fuse{8%,92%{opacity:1}to{left:calc(100% - 4px)}}'
    + '@keyframes sp-ne-flame{0%{scale:.7 .15}30%{opacity:1;scale:1}60%{scale:.9 1.1}to{scale:.6 .3}}'
    // E2 Orrery
    + '.sp-ne-ob{left:12%;right:12%;top:3px;bottom:3px;border-radius:50%;box-shadow:inset 0 0 0 1px #8ff0dc4d;animation:sp-ne-glow 1200ms ease-out both}'
    + '.sp-ne-pl{width:7px;height:7px;margin:-3.5px 0 0 -3.5px;border-radius:50%;background:radial-gradient(circle at 34% 30%,#fff 0 8%,#8ff0dc 40%,#1f8f9e);box-shadow:0 0 4px #8ff0dc99;animation:sp-ne-o1 1200ms linear both}'
    + ".sp-ne-pl::after{content:'';position:absolute;left:-55%;right:-55%;top:40%;bottom:40%;border-radius:50%;box-shadow:0 0 0 .8px #ffe2a8e6;rotate:-18deg}"
    + '.sp-ne-mo{width:3px;height:3px;margin:-1.5px 0 0 -1.5px;border-radius:50%;background:#d8b4ff;animation:sp-ne-o2 1200ms linear both}'
    + '.sp-ne-sr{width:2px;height:2px;border-radius:50%;background:#e8f6ff;box-shadow:0 0 3px #9fd8ff;animation:sp-ne-tw 900ms ease-in-out var(--dl) both}'
    + '@keyframes sp-ne-glow{20%,70%{opacity:1}}@keyframes sp-ne-tw{0%,to{scale:.4}50%{opacity:.9;scale:1}}'
    + orbit('sp-ne-o1', 200) + orbit('sp-ne-o2', 20)
    // E7 Gold dust: the sheen crosses the paint (or the name's own colour) once.
    + `span[data-sp-ne-s]{-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;background-image:${SHEEN},linear-gradient(currentColor,currentColor);background-size:300% 100%,auto;background-repeat:no-repeat;${SHEEN_RUN}}`
    + overPaint('[data-sp-ne-s]', SHEEN, SHEEN_RUN, '')
    + '@keyframes sp-ne-sheen{from{background-position:100% 0,var(--sp-p,0 0)}to{background-position:0 0,var(--sp-p,0 0)}}'
    + '.sp-ne-gd{top:6px;width:var(--s);height:var(--s);border-radius:50%;background:#ffe3a0;box-shadow:0 0 3px #ffb83a;animation:sp-ne-dust 600ms ease-in var(--dl) both}'
    + '@keyframes sp-ne-dust{20%{opacity:1}to{translate:var(--dx) 17px}}'
    // E8 Neon trail
    + '.sp-ne>.sp-ne-tr{left:0;bottom:0;width:100%;height:9px;overflow:visible;opacity:1;filter:drop-shadow(0 0 2px #ff6edcb3)}'
    + '.sp-ne-tr path{fill:none;stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round;stroke-dasharray:100;stroke-dashoffset:100;opacity:0;animation:sp-ne-draw 1200ms linear both}'
    + '@keyframes sp-ne-draw{0%,75%{opacity:1}50%,to{stroke-dashoffset:0}}'
    // Full: round the whole line, 2 s: drawn by 62%, held, then gone.
    + '.sp-ne.sp-ne-r{overflow:visible}.sp-ne>.sp-ne-rt{top:0;height:100%;filter:drop-shadow(0 0 2px #ff6edcb3) drop-shadow(0 0 5px #7ae6ff55)}'
    + '.sp-ne-rt path{animation:sp-ne-round 2s cubic-bezier(.45,0,.25,1) both}@keyframes sp-ne-round{0%,78%{opacity:1}62%,to{stroke-dashoffset:0}}'
    // E9 Press: the inks print as light on dark chat and as ink on light chat.
    + '.sp-ne-pr{left:0;top:5px;bottom:5px;display:flex;align-items:center;line-height:normal;white-space:nowrap;-webkit-text-fill-color:var(--c);mix-blend-mode:screen;animation:sp-ne-press 1100ms cubic-bezier(.2,.75,.25,1) var(--dl) both}'
    + `.sp-ne-pr::before{content:attr(data-t)}${light}.sp-ne-pr{mix-blend-mode:multiply}`
    + '@keyframes sp-ne-press{0%{translate:var(--x) var(--y)}10%,58%{opacity:.95}58%{translate:0}}'
    // E10 Tide: the paint (or the name's own colour) rises under a wave line, once.
    + `span[data-sp-ne-s=w]{--sp-tw:${tideWave('18181bb3', 'ffffffeb')};background-image:var(--sp-tw),linear-gradient(currentColor,currentColor);background-size:14px 200%,auto;background-repeat:repeat-x;${TIDE_RUN}}`
    + `${light}span[data-sp-ne-s=w]{--sp-tw:${tideWave('ffffffb8', '0e0e1080')}}`
    + overPaint('[data-sp-ne-s=w]', 'var(--sp-tw)', TIDE_RUN, '14px 200%,')
    + '@keyframes sp-ne-tide{from{background-position:0 0,var(--sp-p,0 0)}to{background-position:-42px 100%,var(--sp-p,0 0)}}'
    // E11 Marquee: unlit bulbs, then one lap of light along the top and back along the bottom.
    + '.sp-ne-mq{left:0;right:0;top:1px;height:4px;--sp-q:#6e5a37;background:radial-gradient(circle at 3px 2px,var(--sp-q) 0 1.1px,#0000 1.7px) 0 0/6px 4px space no-repeat;animation:sp-ne-mqd 1200ms ease-out both}.sp-ne-mb{top:auto;bottom:1px;scale:-1 1}'
    + '.sp-ne-ml{--sp-q:#fff0c8;filter:drop-shadow(0 0 1.5px #ffa63a);mask:linear-gradient(90deg,#0000 40%,#00000047 52%,#000 59.5%,#0000 61%) 100% 0/250% 100% no-repeat;animation:sp-ne-mqr 520ms linear var(--dl) both}'
    + `${light}.sp-ne-mq{--sp-q:#cdb98f}${light}.sp-ne-ml{--sp-q:#f08c00}`
    + '@keyframes sp-ne-mqd{8%,84%{opacity:1}}@keyframes sp-ne-mqr{4%,to{opacity:1}to{mask-position:0}}'
    + '@media (prefers-reduced-motion:reduce){.sp-ne{display:none}[data-sp-ne-s]{animation:none!important}}'
}
