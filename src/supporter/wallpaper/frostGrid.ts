import type { WallpaperGrid } from '../../shared/wallpaperContract.ts'

/**
 * The wallpaper as the panel's glass islands read it for their frost
 * (src/ui/panelFrost.ts). It lives with the engine, in content/wallpaper.js,
 * since it only runs once a wallpaper is painted: twitch.js stays smaller.
 */
const lin = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}
/** lin() for each 0-255 channel value, so reading a grid takes no powers. */
const LIN = Float64Array.from({ length: 256 }, (_, c) => lin(c))

/** `l` is each cell's brightness, worked out once when the grid is read. */
interface Grid { w: number; h: number; d: Uint8ClampedArray; l: Float64Array; hi: number[] }

/** The wallpaper at one sixth of its size, or null when it can't be read. */
export function frostGrid(canvas: HTMLCanvasElement): WallpaperGrid | null {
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
    const grid: Grid = { w, h, d, l, hi }
    return { hi, under: (box, rect) => brightestUnder(grid, box, rect) }
  } catch {
    return null
  }
}

/** The brightest cell of the grid under `rect` (canvas-relative CSS pixels). */
function brightestUnder(grid: Grid, box: DOMRect, rect: DOMRect): number[] {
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
