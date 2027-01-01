import { PANEL_MOTION_KEY, PANEL_STILL_EVENT, storedPanelMotion, type PanelMotion } from '../shared/panelMotion.ts'

/**
 * Entry of `content/motion.js`: how the panel moves (src/shared/panelMotion.ts).
 * content/glass.js asks the worker for it and hands it the panel's two shadow
 * roots. Everything runs on the browser's animations, over the values React
 * drew: nothing here writes to the graph or the numbers, so what is on screen
 * is the real value again the moment a motion ends or is cut off.
 *
 * Every motion shows something that just happened, and none runs on for more
 * than five seconds.
 */
const EXPO = 'cubic-bezier(.16,1,.3,1)'
const HOP = 'cubic-bezier(.33,0,.2,1)'
/** The curve the graph's line and the dots riding it share. */
const DRAW = 'cubic-bezier(.33,1,.68,1)'
const REDUCED = '(prefers-reduced-motion: reduce)'

/** A spring as a CSS easing: `z` is its damping, `w` its speed. */
const spring = (z: number, w: number): string => {
  const steps = 36
  const damp = z * w
  const wave = w * Math.sqrt(1 - z * z)
  const curve = `linear(${Array.from({ length: steps + 1 }, (_, i) => {
    const at = i / steps
    return i === steps ? 1 : +(1 - Math.exp(-damp * at) * (Math.cos(wave * at) + damp / wave * Math.sin(wave * at))).toFixed(4)
  }).join()})`
  return globalThis.CSS?.supports?.('animation-timing-function', curve) ? curve : EXPO
}

const FEEL = {
  calm: { rise: 26, riseMs: 620, gap: 70, scale: .985, ease: spring(.92, 7.5), pop: spring(.72, 10), draw: 1100, press: .965, dot: 2.6, ring: 3.2 },
  lively: { rise: 54, riseMs: 820, gap: 85, scale: .93, ease: spring(.58, 11), pop: spring(.42, 14), draw: 1300, press: .92, dot: 3.2, ring: 4.4 },
}

const css = (motion: PanelMotion): string => motion === 'still'
  ? '*,*::before,*::after{animation-delay:0s!important;animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;transition-delay:0s!important}'
  // Chat | Pulse: one pill that slides between two equal halves. Light Twitch keeps its own tabs.
  : `:host(:not([data-twitch-theme="light"])) .pulse-sidebar-tabs{position:relative}
:host(:not([data-twitch-theme="light"])) .pulse-sidebar-tabs:has(>.active)::before{background:var(--pulse-user-accent,#48484a);border-radius:99px;content:"";inset:2px auto 2px 2px;position:absolute;transition:transform 380ms ${FEEL[motion].ease},background .2s;width:calc(50% - 3px)}
:host(:not([data-twitch-theme="light"])) .pulse-sidebar-tabs:has(>.active:last-child)::before{transform:translateX(calc(100% + 2px))}
:host(:not([data-twitch-theme="light"])) .pulse-sidebar-tab{flex:1 1 0;min-width:0;position:relative}
:host(:not([data-twitch-theme="light"])) .pulse-sidebar-tab.active{background:none}
.pulse-chart-trace-enter{animation-duration:.7s}
.pulse-live-ring{border-radius:50%;height:6px;margin:-3px;opacity:0;pointer-events:none;position:absolute;width:6px;will-change:transform,opacity}
[data-chart-zooming] .pulse-live-dots,[data-chart-zooming]~.pulse-live-ring{visibility:hidden}
@media ${REDUCED}{.pulse-sidebar-tabs::before{transition:none!important}}`

let motion: PanelMotion | undefined
let panel: ShadowRoot | undefined
let sheets: HTMLStyleElement[] = []
let picked: DOMRect | null = null
/** The opening draws the spikes itself, so ones added with the panel don't pop twice. */
let openUntil = 0

const still = (): boolean => motion === 'still' || matchMedia(REDUCED).matches
const feel = () => FEEL[motion === 'lively' ? 'lively' : 'calm']
const all = <T extends Element = HTMLElement>(selector: string): T[] => [...(panel?.querySelectorAll<T>(selector) ?? [])]
const go = (element: Element | null | undefined, frames: Keyframe[], duration: number, options: KeyframeAnimationOptions = {}): Animation | undefined =>
  element?.animate(frames, { duration, easing: feel().ease, fill: 'backwards', ...options })

const CHART = '.pulse-overview-chart'
const MARK = '.pulse-chart-spike-mark'

// ---- The graph ---------------------------------------------------------------

/** The lines on screen: one each for viewers, chat and emotes, unless its series is switched off or drawn as bars. */
function lines(chart: SVGSVGElement): SVGPathElement[] {
  return ['viewers', 'chat', 'emotes'].flatMap(series => {
    const found = [...chart.querySelectorAll<SVGPathElement>(`path[data-chart-series="${series}"],[data-chart-series="${series}"] path`)].find(path => {
      const style = getComputedStyle(path)
      return style.fill === 'none' && style.stroke !== 'none' && style.visibility !== 'hidden' && +style.opacity > .05 && path.getTotalLength() > 0
    })
    return found ? [found] : []
  })
}

interface Dot { mark: SVGElement; at: DOMPoint; fill: string; line: SVGPathElement }
let dots: { chart: SVGSVGElement; group: SVGElement; list: Dot[]; shape: string } | undefined
let rings: HTMLElement[] = []

const clear = (): void => {
  dots?.group.remove()
  for (const ring of rings) ring.remove()
  dots = undefined
  rings = []
}

const svg = (name: string, attributes: Record<string, string>): SVGElement => {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name)
  for (const key in attributes) element.setAttribute(key, attributes[key])
  return element
}

function place(chart: SVGSVGElement): typeof dots {
  clear()
  const group = svg('g', { class: 'pulse-live-dots', 'aria-hidden': 'true', 'pointer-events': 'none' })
  const found = lines(chart)
  const list = found.map(line => {
    const at = line.getPointAtLength(line.getTotalLength())
    const fill = getComputedStyle(line).stroke
    const mark = svg('g', { transform: `translate(${at.x} ${at.y})` })
    mark.append(svg('circle', { r: String(feel().dot), style: `fill:${fill}` }))
    group.append(mark)
    return { mark, at, fill, line }
  })
  chart.append(group)
  dots = { chart, group, list, shape: found.map(line => line.getAttribute('d')).join() }
  return dots
}

/**
 * A soft ring from each live edge, twice: a new minute has just landed there.
 * The rings are boxes over the graph (.pulse-oc is exactly its size), not circles in it:
 * Chrome repaints the graph for every frame of a circle, for five seconds beside the video.
 */
const ring = (delay = 0): void => dots?.list.forEach(({ at, fill }, i) => {
  const { chart } = dots!
  const { width, height } = chart.viewBox.baseVal
  const box = document.createElement('i')
  box.className = 'pulse-live-ring'
  box.setAttribute('aria-hidden', 'true')
  box.style.cssText = `background:${fill};left:${at.x / width * 100}%;top:${at.y / height * 100}%`
  chart.after(box)
  rings.push(box)
  box.animate([{ scale: 1, opacity: .55 }, { scale: feel().ring, opacity: 0, offset: .75 }, { scale: feel().ring, opacity: 0 }], { duration: 2200, delay: delay + i * 160, iterations: 2, easing: 'ease-out' }).onfinish = () => box.remove()
})

/** Dots stay only at a live edge: a replay, or a zoom into the past, has none. */
function follow(): void {
  const chart = panel?.querySelector<SVGSVGElement>(CHART)
  if (!chart?.hasAttribute('data-chart-live') || still()) {
    clear()
    return
  }
  if (performance.now() < openUntil) return
  const before = dots
  if (before?.chart === chart && before.group.isConnected && before.shape === lines(chart).map(line => line.getAttribute('d')).join()) return
  place(chart)
  if (!before) return
  dots?.list.forEach((dot, i) => {
    const old = before.list.length === dots!.list.length ? before.list[i].at : undefined
    if (old) go(dot.mark, [{ transform: `translate(${old.x}px,${old.y}px)` }, { transform: `translate(${dot.at.x}px,${dot.at.y}px)` }], 520, { easing: EXPO })
  })
  ring(300)
  all('.pulse-metrics .pulse-metric-icon').forEach((icon, i) => icon.animate([{ scale: 1 }, { scale: 1.18, offset: .3 }, { scale: 1 }], { duration: 480, delay: i * 70, easing: HOP }))
}

/** A spike's mark pops off the line. */
const pop = (mark: Element, delay = 0): Animation | undefined => go(mark, [
  { scale: 0, translate: '0 9px', opacity: 0 }, { opacity: 1, offset: .3 }, { scale: 1, translate: '0 0', opacity: 1 },
], motion === 'lively' ? 700 : 480, { delay, easing: feel().pop })

/** The lines draw from the left with a dot riding the front of each, and every spike pops as the line passes it. */
function draw(chart: SVGSVGElement, delay: number): Array<Animation | undefined> {
  const plot = chart.querySelector<SVGRectElement>('clipPath[id$="plot-clip"] rect')
  const wide = Number(plot?.getAttribute('width'))
  if (!plot || !wide) return []
  const left = Number(plot.getAttribute('x'))
  const duration = feel().draw
  const timing = { delay, easing: DRAW }
  const runs = [go(plot, [{ width: '0px' }, { width: `${wide}px` }], duration, timing)]
  const riders = place(chart)
  for (const { mark, line } of riders?.list ?? []) {
    const points = Array.from({ length: 121 }, (_, i) => line.getPointAtLength(line.getTotalLength() * i / 120))
    const frames = Array.from({ length: 41 }, (_, i) => {
      const x = left + wide * i / 40
      const next = Math.max(1, points.findIndex(point => point.x >= x))
      const [a, b] = points[points.length - 1].x < x ? points.slice(-2) : [points[next - 1], points[next]]
      const share = b.x > a.x ? Math.max(0, Math.min(1, (x - a.x) / (b.x - a.x))) : 1
      return { transform: `translate(${Math.max(points[0].x, Math.min(points[points.length - 1].x, x))}px,${a.y + (b.y - a.y) * share}px)` }
    })
    runs.push(go(mark, frames, duration, timing))
  }
  const box = chart.getBoundingClientRect()
  for (const mark of chart.querySelectorAll(MARK)) {
    const at = mark.getBoundingClientRect()
    const share = Math.max(0, Math.min(1, (at.x + at.width / 2 - box.x) / (box.width || 1)))
    // When an ease-out cubic reaches that far across.
    runs.push(pop(mark, delay + duration * (1 - Math.cbrt(1 - share))))
  }
  if (chart.hasAttribute('data-chart-live')) ring(delay + duration)
  else if (riders) {
    const end = riders.group.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: delay + duration, fill: 'forwards' })
    end.onfinish = end.oncancel = () => riders.group.remove()
  }
  return runs
}

// ---- Opening -----------------------------------------------------------------

function open(islands: HTMLElement[]): Animation[] {
  if (still()) return []
  const { rise, riseMs, gap, scale, pop: snap, draw: drawMs } = feel()
  const runs: Array<Animation | undefined> = islands.map((island, i) => go(island, [
    { opacity: 0, translate: `0 ${rise}px`, scale }, { opacity: 1, offset: .5 }, { opacity: 1, translate: '0 0', scale: 1 },
  ], riseMs, { delay: i * gap }))
  runs.push(go(panel?.querySelector('.pulse-action-bar'), [{ translate: '0 90px' }, { translate: '0 0' }], riseMs + 120, { delay: 220 }))
  all('.pulse-action-bar > *').forEach((button, i) => runs.push(go(button, [{ scale: .3, opacity: 0 }, { scale: 1, opacity: 1 }], 420, { delay: 340 + i * 45, easing: snap })))
  // Each digit rolls up from 0 to the one React drew.
  all('.pulse-metrics .pulse-roll-d').forEach((digit, i) => runs.push(go(digit, [{ transform: 'none', offset: 0 }], 900, { delay: 120 + i * 45, easing: EXPO, pseudoElement: '::after' })))
  const chart = panel?.querySelector<SVGSVGElement>(CHART)
  openUntil = performance.now() + 260 + drawMs
  if (chart) runs.push(...draw(chart, 260))
  return runs.filter(run => run !== undefined)
}

// ---- What the reader does ----------------------------------------------------

/** A moment's card opens out of the row that was pressed. */
function grow(card: HTMLElement): void {
  const box = card.getBoundingClientRect()
  const from = picked
  picked = null
  if (!from || !box.height) return
  const top = Math.max(0, Math.min(box.height - 44, from.top - box.top))
  const bottom = Math.max(0, box.height - top - from.height)
  go(card, [{ clipPath: `inset(${top}px 0 ${bottom}px round 14px)`, opacity: .4 }, { clipPath: 'inset(0 0 0 round 14px)', opacity: 1 }], motion === 'lively' ? 620 : 480, { easing: EXPO })
  ;[...card.querySelectorAll('button,a,strong')].slice(0, 9).forEach((item, i) => go(item, [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], 420, { delay: 110 + i * 35 }))
}

const ROW = '.pulse-moment-row-button'
const CHIP = '.pulse-seven-tv-chip'

/** A new moment drops into the list and the ones after it make room. A longer list just opened is not news. */
function land(rows: HTMLElement[]): void {
  for (const row of rows) {
    const list = row.parentElement
    if (!list || list.children.length <= rows.length) continue
    const height = row.offsetHeight
    if (!height) continue
    go(row, [{ opacity: 0, translate: '0 -22px', scale: .94 }, { opacity: 1, translate: '0 0', scale: 1 }], 620, { delay: 120 })
    for (let next = row.nextElementSibling, i = 0; next && i < 12; next = next.nextElementSibling, i++) go(next, [{ translate: `0 -${height}px` }, { translate: '0 0' }], 520)
  }
}

let queued = 0
const changes = new MutationObserver(records => {
  if (still()) { if (dots) follow(); return }
  const rows: HTMLElement[] = []
  const chips: Element[] = []
  const marks: Element[] = []
  for (const record of records) for (const node of record.addedNodes) {
    if (!(node instanceof Element) || node.classList.contains('pulse-live-dots')) continue
    const has = (selector: string) => node.matches(selector) ? [node] : [...node.querySelectorAll(selector)]
    if (node instanceof SVGElement) { if (!node.matches(CHART)) marks.push(...has(MARK)); continue }
    const card = has('.pulse-moment-selection-card')[0]
    if (card) { grow(card as HTMLElement); continue }
    chips.push(...has(CHIP))
    if (node.matches(ROW) || node.firstElementChild?.matches(ROW)) rows.push(node as HTMLElement)
    const menu = node.matches('[role="listbox"]:not(.pulse-emote-picker-grid)') ? node : null
    go(menu, [{ opacity: 0, scale: .9, translate: '0 -8px' }, { opacity: 1, scale: 1, translate: '0 0' }], 380)
  }
  if (performance.now() > openUntil) {
    if (rows.length <= 2) land(rows)
    if (chips.length > 2) chips.slice(0, 24).forEach((chip, i) => go(chip, [{ opacity: 0, scale: .7, translate: '0 12px' }, { opacity: 1, scale: 1, translate: '0 0' }], 440, { delay: 60 + i * 32, easing: feel().pop }))
    marks.slice(0, 12).forEach((mark, i) => pop(mark, i * 55))
  }
  // The graph redraws a line at a time: look once it is done.
  queued ||= window.setTimeout(() => { queued = 0; follow() }, 60)
})

function press(event: Event): void {
  if (still()) return
  const path = event.composedPath()
  const button = path.find((node): node is HTMLElement => node instanceof HTMLElement && node.matches('button,a[href],[role="button"],[role="option"]'))
  if (!button || button.matches(':disabled')) return
  const { press: small, pop: snap } = feel()
  const down = button.animate([{ scale: 1 }, { scale: small }], { duration: 90, fill: 'forwards', easing: 'ease-out' })
  const up = (): void => {
    removeEventListener('pointerup', up, true)
    removeEventListener('pointercancel', up, true)
    down.cancel()
    button.animate([{ scale: small }, { scale: 1 }], { duration: 460, easing: snap })
  }
  addEventListener('pointerup', up, true)
  addEventListener('pointercancel', up, true)
}

function click(event: Event): void {
  if (still()) return
  const path = event.composedPath()
  const at = (selector: string) => path.find((node): node is HTMLElement => node instanceof HTMLElement && node.matches(selector))
  picked = at(ROW)?.getBoundingClientRect() ?? null
  at(CHIP)?.querySelector('img')?.animate([{ translate: '0 0', scale: 1 }, { translate: '0 -11px', scale: 1.25, offset: .35 }, { translate: '0 0', scale: 1 }], { duration: 520, easing: HOP })
}

// ---- Chat goes wild ----------------------------------------------------------

function spike(src?: string): void {
  if (still() || document.hidden || !panel) return
  panel.querySelector('.pulse-top-emote')?.animate([
    { translate: '0 0', scale: 1 }, { translate: '0 -9px', scale: 1.35, offset: .3 }, { translate: '0 0', scale: 1, offset: .55 }, { translate: '0 -4px', scale: 1.12, offset: .72 }, { translate: '0 0', scale: 1 },
  ], { duration: 1000, easing: HOP })
  const top = panel.querySelector<HTMLElement>('.pulse-sky')
  // A Supporter's own spike effect is already drawing emotes here.
  if (motion !== 'lively' || !src || !top?.offsetHeight || panel.querySelector('.pulse-spike-fx')) return
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText = `position:absolute;inset:${top.offsetTop}px 0 auto;height:${top.offsetHeight + 120}px;overflow:hidden;pointer-events:none;z-index:5`
  for (let i = 0; i < 6; i++) {
    const emote = new Image(22, 22)
    emote.src = src
    emote.alt = ''
    emote.style.cssText = `position:absolute;bottom:8px;left:${20 + Math.random() * 65}%`
    emote.animate([
      { translate: '0 0', scale: .2, opacity: 0 }, { scale: 1.1, opacity: 1, offset: .2 },
      { translate: `${Math.random() * 90 - 45}px -${90 + Math.random() * 60}px`, rotate: `${Math.random() * 70 - 35}deg`, scale: .8, opacity: 0 },
    ], { duration: 1500 + Math.random() * 700, delay: i * 90, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'both' })
    layer.append(emote)
  }
  ;(top.offsetParent ?? top.parentElement)?.append(layer)
  setTimeout(() => layer.remove(), 3200)
}

// ---- Setting up --------------------------------------------------------------

const wear = (value: unknown): void => {
  motion = storedPanelMotion(value)
  const held = globalThis.__pulseStill === true
  globalThis.__pulseStill = motion === 'still'
  if (held !== globalThis.__pulseStill) dispatchEvent(new Event(PANEL_STILL_EVENT))
  for (const sheet of sheets) sheet.textContent = css(motion)
  follow()
}

function attach(tabs: ShadowRoot, next: ShadowRoot): void {
  sheets.forEach(sheet => sheet.remove())
  sheets = [tabs, next].map(root => {
    const sheet = document.createElement('style')
    if (motion) sheet.textContent = css(motion)
    root.append(sheet)
    return sheet
  })
  if (panel === next) return
  changes.disconnect()
  panel?.removeEventListener('pointerdown', press, true)
  panel?.removeEventListener('click', click, true)
  panel = next
  panel.addEventListener('pointerdown', press, true)
  panel.addEventListener('click', click, true)
  changes.observe(panel, { childList: true, subtree: true, attributes: true, attributeFilter: ['d', 'data-chart-live'] })
  follow()
}

// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseMotion?.attach !== 'function') {
  globalThis.__pulseMotion = { attach, open, spike }
  chrome.storage.onChanged.addListener((items, area) => {
    if (area === 'sync' && items[PANEL_MOTION_KEY]) wear(items[PANEL_MOTION_KEY].newValue)
  })
  void chrome.storage.sync.get(PANEL_MOTION_KEY).then(items => wear(items[PANEL_MOTION_KEY]), () => wear(undefined))
}
