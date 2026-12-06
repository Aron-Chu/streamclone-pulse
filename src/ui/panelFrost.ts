import { useEffect } from 'react'
import type { PulseWallpaperFrost } from '../shared/storage.ts'

/**
 * G1 Frost: how dark each glass island is over the wallpaper.
 *
 * Adapts (the default) gives each island just enough dark for the panel's
 * smallest grey text (theme.textMuted, lifted to #b9b9c8 over a wallpaper) to pass 4.5:1, aiming at 4.7:1, never
 * under 42% (60% under the chart). The wallpaper is read once, at one sixth of
 * its size, each time it is painted, with each cell's brightness worked out
 * then; scrolling only compares those numbers, reuses the shade already found
 * for a colour, and writes an island's shade only when it changes. Steady works out one shade per wallpaper from its brightest cell and
 * does nothing on scroll. The shades are CSS variables theme.ts reads:
 * `--pulse-frost` and `--pulse-frost-chart` on the panel (Steady, and the
 * fallback), and `--pulse-frost` on each island (Adapts).
 */
const lin = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}
const lum = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
/** lin() for each 0-255 channel value, so reading a grid takes no powers. */
const LIN = Float64Array.from({ length: 256 }, (_, c) => lin(c))
/** The panel's smallest grey text over a wallpaper: theme.ts lifts textMuted to #b9b9c8 there. */
const META = lum(0xb9, 0xb9, 0xc8)
const TINT = [16, 14, 24] as const
const TARGET = 4.7
const FLOOR = 0.42
const CHART_FLOOR = 0.6
/** A picture that cannot be read (an emote from another site) gets the darkest Steady shade. */
const UNREAD = 0.74

/** The least dark, from `floor` up, that keeps grey text at 4.7:1 over the colour `[r, g, b]`. */
export function frostAlpha(rgb: readonly number[], floor = FLOOR): number {
  const ok = (a: number) => (META + 0.05) / (lum(...mix(rgb, a)) + 0.05) >= TARGET
  if (ok(floor)) return floor
  let lo = floor
  let hi = 0.97
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2
    if (ok(mid)) hi = mid
    else lo = mid
  }
  // Rounded up, so the rounding never takes the text under the target.
  return Math.ceil(hi * 1000) / 1000
}

const mix = (rgb: readonly number[], a: number): [number, number, number] =>
  [0, 1, 2].map(i => rgb[i]! * (1 - a) + TINT[i]! * a) as [number, number, number]

/** `l` is each cell's brightness, worked out once when the grid is read. */
interface FrostGrid { w: number; h: number; d: Uint8ClampedArray; l: Float64Array; hi: number[] }

/** The wallpaper at one sixth of its size, or null when it can't be read. */
function readGrid(canvas: HTMLCanvasElement): FrostGrid | null {
  const w = Math.max(1, Math.round(canvas.clientWidth / 6))
  const h = Math.max(1, Math.round(canvas.clientHeight / 6))
  try {
    const small = document.createElement('canvas')
    small.width = w
    small.height = h
    const ctx = small.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(canvas, 0, 0, w, h)
    const d = ctx.getImageData(0, 0, w, h).data
    const l = new Float64Array(w * h)
    let best = -1
    let hi = [0, 0, 0]
    for (let cell = 0, i = 0; cell < l.length; cell++, i += 4) {
      const v = 0.2126 * LIN[d[i]!]! + 0.7152 * LIN[d[i + 1]!]! + 0.0722 * LIN[d[i + 2]!]!
      l[cell] = v
      if (v > best) { best = v; hi = [d[i]!, d[i + 1]!, d[i + 2]!] }
    }
    return { w, h, d, l, hi }
  } catch {
    return null
  }
}

/** The brightest cell of the grid under `rect` (canvas-relative CSS pixels). */
function brightestUnder(grid: FrostGrid, box: DOMRect, rect: DOMRect): number[] {
  const sx = grid.w / box.width
  const sy = grid.h / box.height
  const x0 = Math.max(0, Math.floor((rect.left - box.left) * sx))
  const x1 = Math.min(grid.w - 1, Math.ceil((rect.right - box.left) * sx))
  const y0 = Math.max(0, Math.floor((rect.top - box.top) * sy))
  const y1 = Math.min(grid.h - 1, Math.ceil((rect.bottom - box.top) * sy))
  let best = -1
  let at = -1
  for (let y = y0; y <= y1; y++) {
    for (let x = x0, cell = y * grid.w + x0; x <= x1; x++, cell++) {
      if (grid.l[cell]! > best) { best = grid.l[cell]!; at = cell }
    }
  }
  return at < 0 ? grid.hi : [grid.d[at * 4]!, grid.d[at * 4 + 1]!, grid.d[at * 4 + 2]!]
}

const ISLANDS = '.pulse-workspace :is(.pulse-section-card, .pulse-clips-section, .pulse-personal-banner)'

/**
 * Runs the frost for the panel `shell` whenever its wallpaper `canvas` has
 * just been painted (`painted` counts the paints). Also keeps `--pulse-panel-h`
 * on the panel for the open sky's height.
 */
export function usePanelFrost(
  shell: HTMLElement | null,
  canvas: HTMLCanvasElement | null,
  painted: number,
  mode: PulseWallpaperFrost,
  scrim: number,
): void {
  useEffect(() => {
    if (!shell || !canvas || painted === 0) return
    // The card shade slider (percent) is a floor: islands never go lighter.
    const least = scrim / 100
    const grid = readGrid(canvas)
    const steady = Math.max(least, grid ? frostAlpha(grid.hi) : UNREAD)
    const steadyChart = Math.max(least, grid ? frostAlpha(grid.hi, CHART_FLOOR) : UNREAD)
    shell.style.setProperty('--pulse-frost', String(steady))
    shell.style.setProperty('--pulse-frost-chart', String(steadyChart))
    const body = shell.querySelector<HTMLElement>('.pulse-panel-body')
    const islands = () => [...shell.querySelectorAll<HTMLElement>(ISLANDS)]
    const clear = () => { for (const island of islands()) island.style.removeProperty('--pulse-frost') }
    // The island list is kept between frames and found again when the workspace resizes or an island leaves.
    let list = islands()
    // The shade for each colour under an island (and whether it is the chart's floor), and the last one written.
    const shades = new Map<number, string>()
    const written = new WeakMap<HTMLElement, string>()
    if (mode === 'steady' || !grid || !body) {
      clear()
      return () => {
        shell.style.removeProperty('--pulse-frost')
        shell.style.removeProperty('--pulse-frost-chart')
      }
    }
    let frame = 0
    const frost = () => {
      frame = 0
      const box = canvas.getBoundingClientRect()
      const view = body.getBoundingClientRect()
      if (!box.width || !box.height) return
      if (list.some(island => !island.isConnected)) list = islands()
      for (const island of list) {
        const rect = island.getBoundingClientRect()
        // Islands well out of view keep their last shade.
        if (rect.bottom < view.top - 40 || rect.top > view.bottom + 40) continue
        const chart = island.classList.contains('pulse-chart-island')
        const [r, g, b] = brightestUnder(grid, box, rect)
        const key = (chart ? 0x1000000 : 0) + (r! << 16 | g! << 8 | b!)
        let shade = shades.get(key)
        if (shade === undefined) {
          shade = String(frostAlpha([r!, g!, b!], Math.max(least, chart ? CHART_FLOOR : FLOOR)))
          shades.set(key, shade)
        }
        if (written.get(island) === shade) continue
        written.set(island, shade)
        island.style.setProperty('--pulse-frost', shade)
      }
    }
    const soon = () => { if (!frame) frame = requestAnimationFrame(frost) }
    frost()
    body.addEventListener('scroll', soon, { passive: true })
    // Islands grow and shrink as data arrives; their shade follows.
    const workspace = body.querySelector('.pulse-workspace')
    const resize = new ResizeObserver(() => { list = islands(); soon() })
    if (workspace) resize.observe(workspace)
    return () => {
      cancelAnimationFrame(frame)
      body.removeEventListener('scroll', soon)
      resize.disconnect()
      clear()
      shell.style.removeProperty('--pulse-frost')
      shell.style.removeProperty('--pulse-frost-chart')
    }
  }, [shell, canvas, painted, mode, scrim])

  // The open sky's height follows the panel's (panelComponentStyles.ts: clamp(.., H - 693px, ..)).
  useEffect(() => {
    if (!shell) return
    const set = () => shell.style.setProperty('--pulse-panel-h', `${Math.round(shell.clientHeight)}px`)
    set()
    const observer = new ResizeObserver(set)
    observer.observe(shell)
    return () => { observer.disconnect(); shell.style.removeProperty('--pulse-panel-h') }
  }, [shell])
}
