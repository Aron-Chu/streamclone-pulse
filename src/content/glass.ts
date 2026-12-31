import { PANEL_LOOK_KEY, storedPanelLook, type GlassAttach, type PanelLook } from '../shared/panelLook.ts'
import { THEATRE_CHAT_KEY } from '../shared/liveExtras.ts'
import type {} from '../shared/panelMotion.ts'
import { getPrimaryVideo } from './twitch.ts'

/**
 * Entry of `content/glass.js` (src/shared/panelLook.ts). The worker injects it
 * into a Twitch tab once the panel is on the page. It draws the two parts of the
 * panel's look the stylesheet can't:
 * - the bent rim of the bottom bar's glass, an SVG filter sized to the bar;
 * - Stream light: every 2 seconds, a 12 by 20 copy of the picture on screen,
 *   held dark enough for white text and blurred behind the panel. It is read
 *   and drawn in this tab and never kept or sent.
 * Without it the panel keeps the stylesheet's plain frosted bar on black.
 * It also asks for the panel's motion (content/motion.js), and for see-through
 * chat (content/theatre-chat.js) once someone turns that on.
 */
const COLS = 12
const ROWS = 20
const CELLS = COLS * ROWS
const SAMPLE_MS = 2000
/** The brightest a cell may be (relative luminance): white text stays above 7:1 on it. */
const BRIGHTEST = .085
/** How far the drawn colours reach past the panel, so their blur has no edge (theme.ts .pulse-field). */
const BLEED = 60
/** The bar's glass: how wide its rim is, how far the rim bends, and how soft it is, in px. */
const RIM = 18
const BEND = 44
const SOFT = 6
const LENS_ID = 'pulse-lens'

let tabs: ShadowRoot | undefined
let panel: ShadowRoot | undefined
let stored: PanelLook | undefined
let bar: HTMLElement | null = null
let field: HTMLCanvasElement | null = null
let now: Float32Array | undefined
let goal: Float32Array | undefined
let frame = 0
let timer = 0
let queued = 0
let lensSize = ''

const svg = (name: string, attributes: Record<string, string | number>, ...children: Element[]): Element => {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value))
  element.append(...children)
  return element
}

/** Where each pixel of a pill w by h is bent to: toward its middle, only along the rim. */
function rimMap(w: number, h: number): string {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const context = canvas.getContext('2d')
  if (!context) return ''
  const image = context.createImageData(w, h)
  const radius = h / 2
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x + .5 - w / 2
    const py = y + .5 - h / 2
    const ends = Math.max(0, Math.abs(px) - (w / 2 - radius))
    const far = Math.hypot(ends, py) || 1
    const amount = Math.max(0, 1 - Math.max(0, radius - far) / RIM) ** 2 * .5
    const at = (y * w + x) * 4
    image.data[at] = 128 - ends / far * Math.sign(px) * amount * 255
    image.data[at + 1] = 128 - py / far * amount * 255
    image.data[at + 2] = 128
    image.data[at + 3] = 255
  }
  context.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

function bendBar(): void {
  const root = panel
  const target = bar
  const w = target?.offsetWidth ?? 0
  const h = target?.offsetHeight ?? 0
  // Firefox does not take an SVG filter behind an element: its bar stays frosted.
  if (!root || !target || !w || !h || CSS.supports('-moz-appearance', 'none')) return
  const wear = () => { target.style.setProperty('--pulse-lens', `url(#${LENS_ID}) saturate(1.8) brightness(1.1)`) }
  const size = `${w} ${h}`
  if (size === lensSize && root.getElementById(LENS_ID)) return wear()
  const href = rimMap(w, h)
  // Read once as a picture first: a page that blocks it would shift the whole bar instead of its rim.
  const probe = new Image()
  probe.onload = () => {
    if (root !== panel || target !== bar) return
    root.getElementById(LENS_ID)?.parentElement?.remove()
    root.append(svg('svg', { width: 0, height: 0, style: 'position:absolute', 'aria-hidden': 'true' },
      svg('filter', { id: LENS_ID, x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' },
        svg('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: SOFT, result: 'soft' }),
        svg('feImage', { href, x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'rim' }),
        svg('feDisplacementMap', { in: 'soft', in2: 'rim', scale: BEND, xChannelSelector: 'R', yChannelSelector: 'G' }))))
    lensSize = size
    wear()
  }
  probe.src = href
}

const linear = (value: number): number => (value /= 255) <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4

let small: CanvasRenderingContext2D | null | undefined
/** The picture on screen as 12 by 20 colours, or undefined when there is none to read. */
function sample(): Float32Array | undefined {
  const video = getPrimaryVideo()
  if (!video || video.readyState < 2 || !video.videoWidth) return undefined
  small ??= Object.assign(document.createElement('canvas'), { width: COLS, height: ROWS }).getContext('2d', { willReadFrequently: true })
  if (!small) return undefined
  try {
    small.drawImage(video, 0, 0, COLS, ROWS)
    const { data } = small.getImageData(0, 0, COLS, ROWS)
    const next = new Float32Array(CELLS * 3)
    for (let cell = 0; cell < CELLS; cell++) {
      const rgb = [data[cell * 4], data[cell * 4 + 1], data[cell * 4 + 2]]
      const mean = (rgb[0] + rgb[1] + rgb[2]) / 3
      const [r, g, b] = rgb.map(value => Math.min(255, Math.max(0, mean + (value - mean) * 1.3)))
      const bright = .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b)
      next.set([r, g, b].map(value => value * (bright > BRIGHTEST ? (BRIGHTEST / bright) ** (1 / 2.2) : 1)), cell * 3)
    }
    return next
  } catch {
    // A video from another origin can't be read. A new canvas next time: this one stays blocked.
    small = undefined
    return undefined
  }
}

function paint(): void {
  const context = field?.getContext('2d')
  if (!context || !now) return
  const image = context.createImageData(COLS, ROWS)
  for (let cell = 0; cell < CELLS; cell++) {
    image.data.set([now[cell * 3], now[cell * 3 + 1], now[cell * 3 + 2], 255], cell * 4)
  }
  context.putImageData(image, 0, 0)
  // The tabs are a host of their own, right above the panel: the colours' second row, laid out as wide as the panel's.
  const header = tabs?.host as HTMLElement | undefined
  if (!header) return
  const cell = (header.clientWidth + BLEED * 2) / COLS
  const stops = Array.from({ length: COLS }, (_, i) =>
    `rgb(${[0, 1, 2].map(channel => Math.round(now![(COLS + i) * 3 + channel])).join(' ')}) ${Math.round((i + .5) * cell - BLEED)}px`)
  header.style.setProperty('--pulse-field-top', `linear-gradient(90deg, ${stops.join(', ')})`)
}

/** Drifts from the colours drawn to the ones just read. */
function ease(): void {
  frame = 0
  if (!now || !goal) return
  let far = 0
  for (let i = 0; i < now.length; i++) {
    const gap = goal[i] - now[i]
    now[i] += gap * .07
    far = Math.max(far, Math.abs(gap))
  }
  paint()
  if (far > 1) frame = requestAnimationFrame(ease)
}

function readStream(): void {
  if (document.hidden || !field?.isConnected || !(panel?.host as HTMLElement | undefined)?.getClientRects().length) return
  const next = sample()
  // Between two streams the last colours stay; they go only when none were ever read.
  if (!next) return
  goal = next
  if (!now || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    now = next.slice()
    paint()
    dress()
  } else frame ||= requestAnimationFrame(ease)
}

/** Says on both hosts which look is drawn: Stream light only once it has colours to show and no wallpaper is on. */
function dress(): void {
  const look = stored === 'light' && !(now && field) ? 'floating' : stored
  for (const host of [tabs?.host, panel?.host] as Array<HTMLElement | undefined>) {
    if (!host || host.dataset.look === look) continue
    if (look) host.dataset.look = look
    else delete host.dataset.look
  }
  if (stored === 'light' && !timer) {
    timer = window.setInterval(readStream, SAMPLE_MS)
    readStream()
  } else if (stored !== 'light' && timer) {
    clearInterval(timer)
    cancelAnimationFrame(frame)
    timer = frame = 0
    now = goal = undefined
  }
}

const barSize = new ResizeObserver(() => bendBar())

/** The panel redraws its bar and backdrop as it opens, closes or gets a wallpaper: follow the ones on screen. */
function follow(): void {
  queued = 0
  const nextBar = panel?.querySelector<HTMLElement>('.pulse-action-bar') ?? null
  if (nextBar !== bar) {
    barSize.disconnect()
    bar = nextBar
    if (bar) barSize.observe(bar)
  }
  const nextField = panel?.querySelector<HTMLCanvasElement>('.pulse-field') ?? null
  if (nextField !== field) {
    field = nextField
    paint()
    dress()
  }
}

const redraws = new MutationObserver(() => { queued ||= requestAnimationFrame(follow) })

/** Runs a script of its own with the panel's roots, once the worker has put it in. */
function ask<T>(type: string, get: () => T | undefined, use: (script: T) => void): void {
  const hand = (): void => { const script = get(); if (script) use(script) }
  if (get()) hand()
  else void chrome.runtime.sendMessage({ type }).then(hand, () => undefined)
}

let overAsked = false
/** See-through chat in theatre mode: asked for once it is picked, then given each panel's roots. */
const over = (value?: unknown): void => {
  if (value && value !== 'beside') overAsked = true
  if (!overAsked || !tabs || !panel) return
  const roots = [tabs, panel]
  ask('THEATRE_CHAT_SCRIPT', () => globalThis.__pulseTheatreChat, run => run(roots))
}

const attach: GlassAttach = (tabsRoot, panelRoot) => {
  tabs = tabsRoot
  panel = panelRoot
  redraws.disconnect()
  redraws.observe(panel, { childList: true, subtree: true })
  follow()
  dress()
  over()
  ask('MOTION_SCRIPT', () => globalThis.__pulseMotion, motion => { if (tabs && panel) motion.attach(tabs, panel) })
}

const wear = (value: unknown): void => {
  stored = storedPanelLook(value)
  dress()
}

// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseGlass !== 'function') {
  globalThis.__pulseGlass = attach
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return
    if (changes[PANEL_LOOK_KEY]) wear(changes[PANEL_LOOK_KEY].newValue)
    over(changes[THEATRE_CHAT_KEY]?.newValue)
  })
  void chrome.storage.sync.get([PANEL_LOOK_KEY, THEATRE_CHAT_KEY]).then(items => { wear(items[PANEL_LOOK_KEY]); over(items[THEATRE_CHAT_KEY]) }, () => undefined)
}
