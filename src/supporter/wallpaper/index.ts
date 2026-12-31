import type { WallpaperApi, WallpaperMotion, WallpaperPaint, WallpaperRecipe, WallpaperShelf } from '../../shared/wallpaperContract.ts'
import { install as installArt } from './art.ts'
import { install as installChat } from './chat.ts'
import { WP as engine } from './engine.ts'
import { standInFaces } from './faces.ts'
import { frostGrid } from './frostGrid.ts'
import { install as installMoving } from './motion.ts'
import { install as installNight } from './night.ts'
import { install as installRetro } from './retro.ts'

/**
 * The typed face of the wallpaper engine (src/shared/wallpaperContract.ts).
 * The recipes themselves are ported from the reviewed looks board and stay
 * untyped in ./engine.ts and the shelf files.
 */
type Recipe = { n: string; d: string; sh: string; p?: string; e?: number; mv?: number; chat?: number; wi?: number; pixelArt?: boolean }
type Engine = {
  RECIPES: Record<string, Recipe>
  SHELVES: Array<{ k: string; n: string; d: string }>
  shelf: (key: string) => string[]
  paintInto: (el: HTMLCanvasElement, key: string, paint: WallpaperPaint, seed: number, bare?: boolean, winter?: boolean) => HTMLCanvasElement | null
  setChat: NonNullable<WallpaperApi['setChat']>
  sprites: (() => HTMLCanvasElement[]) | null
  counts: number[]
  epoch: number
  motion: (base: HTMLCanvasElement, key: string) => WallpaperMotion | null
  /* Emote City's drawing (./retro.ts): handed over by city(), asked for by ask() where that is set. */
  city: NonNullable<WallpaperApi['city']>
  ask?: () => Promise<unknown>
  /* The six redrawn wallpapers (./scenes.ts), the same way. */
  scenes: NonNullable<WallpaperApi['scenes']>
  askScenes?: () => Promise<unknown>
}
const WP = engine as unknown as Engine

installMoving(WP)
installNight(WP)
installChat(WP)
installRetro(WP)
installArt(WP)

const SHELF_ORDER = ['moving', 'night', 'chat', 'retro', 'art']
const PAINTS: readonly WallpaperPaint[] = ['none', 'glass', 'etched', 'halo']
/* The board drew some recipes for Paints the extension does not have; each maps to its nearest. */
const NEAREST: Record<string, WallpaperPaint> = { frost: 'glass', ember: 'etched', holo: 'halo' }
const PIXEL_ART = ['pcity', 'ecity', 'ppeaks', 'arcade', 'dither']
for (const key of PIXEL_ART) if (WP.RECIPES[key]) WP.RECIPES[key].pixelArt = true

function paintOf(p: string | undefined): WallpaperPaint {
  if (p && (PAINTS as readonly string[]).includes(p)) return p as WallpaperPaint
  return (p && NEAREST[p]) || 'none'
}

function shelves(): WallpaperShelf[] {
  return SHELF_ORDER.map(key => WP.SHELVES.find(s => s.k === key)).filter(s => s !== undefined)
    .map(s => ({ key: s.k, name: s.n, description: s.d }))
}

/** Impression, sunrise leads every list, and so its own shelf's row; the Settings preview's Sample is the first. */
const LEAD = 'sunrise'

function recipes(): WallpaperRecipe[] {
  const list = SHELF_ORDER.flatMap(shelf => WP.shelf(shelf).map(key => {
    const r = WP.RECIPES[key]
    return { key, name: r.n, description: r.d, shelf, paint: paintOf(r.p), emotes: Boolean(r.e), moving: Boolean(r.mv), pixelArt: Boolean(r.pixelArt), ...(r.chat ? { chat: true } : {}), ...(r.wi ? { winter: true } : {}) }
  }))
  const lead = list.findIndex(recipe => recipe.key === LEAD)
  return lead > 0 ? [list[lead]!, ...list.slice(0, lead), ...list.slice(lead + 1)] : list
}

/**
 * Wallpapers retired on 30 Nov (backgrounds board) and 21 Dec (wallpaper refresh): a saved
 * choice of one draws the nearest kept one, so nobody's panel goes blank.
 */
const RETIRED: Record<string, string> = {
  nebula: 'aurora', night: 'milky', constellations: 'meteors', trails: 'meteors', gazer: 'milky',
  epattern: 'enight', sticker: 'enight', beads: 'enight', popart: 'ereel',
  /* 21 Dec: Emote reel and Emote harbour took the places of Emote moon and Emote constellation
     (popart points straight to the reel: a retired key is followed one step only); the library pass retired six more. */
  emoon: 'ereel', econst: 'eharbour',
  meteorspike: 'meteors', eclipse: 'moon', lava: 'dither', memphis: 'terrazzo', ink: 'topo', mesh: 'topo',
  /* 22 Dec: Silk retired too; a saved Silk or Mesh shows Contours. */
  silk: 'topo',
}

function canonical(key: string | null | undefined): string | null {
  if (!key) return null
  const next = Object.prototype.hasOwnProperty.call(WP.RECIPES, key) ? key : RETIRED[key]
  return next && Object.prototype.hasOwnProperty.call(WP.RECIPES, next) ? next : null
}

function paint(canvas: HTMLCanvasElement, key: string, paint: WallpaperPaint, seed: number, bare = false, winter = false): boolean {
  const known = canonical(key)
  if (!known || !PAINTS.includes(paint)) return false
  try {
    return WP.paintInto(canvas, known, paint, Math.max(1, Math.round(seed) || 1), bare, winter) !== null
  } catch {
    return false
  }
}

let sprites: HTMLCanvasElement[] = []
WP.sprites = () => sprites

function setSprites(next: readonly HTMLCanvasElement[], emotes: ReadonlyArray<{ url: string; n: number }> = []): void {
  // Each picture's use count, found by its address (loadSprites leaves out pictures that fail), else by its place.
  const counts = next.map((c, i) => (emotes.find(e => e.url === c.dataset?.src) ?? (next.length === emotes.length ? emotes[i] : undefined))?.n ?? 0)
  const same = next.length === sprites.length && next.every((c, i) => c === sprites[i]) && counts.every((n, i) => n === (WP.counts[i] ?? 0))
  if (same) return
  sprites = [...next]
  WP.counts = counts
  WP.epoch += 1
}

/* Pictures keep their own size up to 128 px, so the engine scales them with hard pixels and they stay crisp. */
const SPRITE = 128
/* A picture that has not arrived by then is left out, so one stalled image never holds up the wallpaper. */
const SPRITE_WAIT_MS = 5000

function loadSprite(url: string): Promise<HTMLCanvasElement | null> {
  return new Promise(resolve => {
    const img = new Image()
    const timer = setTimeout(() => { img.onload = img.onerror = null; img.src = ''; resolve(null) }, SPRITE_WAIT_MS)
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onerror = () => { clearTimeout(timer); resolve(null) }
    img.onload = () => {
      clearTimeout(timer)
      try {
        const w = img.naturalWidth, h = img.naturalHeight
        if (!w || !h) return resolve(null)
        const k = Math.min(1, SPRITE / Math.max(w, h))
        const c = document.createElement('canvas')
        c.dataset.src = url // setSprites matches each picture to its use count by it
        c.width = Math.max(1, Math.round(w * k))
        c.height = Math.max(1, Math.round(h * k))
        const g = c.getContext('2d')
        if (!g) return resolve(null)
        g.imageSmoothingQuality = 'high'
        g.drawImage(img, 0, 0, c.width, c.height)
        g.getImageData(0, 0, 1, 1) // throws when the picture is not CORS-clean; a canvas read for its colours must stay readable
        resolve(c)
      } catch {
        resolve(null)
      }
    }
    img.src = url
  })
}

/* The same list gives the same canvases, so a new paint or pattern does not reload them or redraw the faces. */
let lastList = ''
let lastLoad: Promise<HTMLCanvasElement[]> | null = null

function loadSprites(urls: readonly string[]): Promise<HTMLCanvasElement[]> {
  const list = urls.slice(0, 8)
  const id = list.join('\n')
  if (id !== lastList || !lastLoad) {
    lastList = id
    const load: Promise<HTMLCanvasElement[]> = Promise.all(list.map(loadSprite)).then(loaded => loaded.filter((c): c is HTMLCanvasElement => c !== null))
    // Some pictures missing (failed or too slow): the next ask tries them again.
    void load.then(sprites => { if (sprites.length < list.length && lastLoad === load) lastLoad = null })
    lastLoad = load
  }
  return lastLoad
}

export const wallpaperApi: WallpaperApi = {
  shelves,
  recipes,
  paint,
  setSprites,
  loadSprites,
  standInSprites: standInFaces,
  setChat: minutes => WP.setChat(minutes),
  city: make => WP.city(make),
  scenes: make => WP.scenes(make),
  grid: frostGrid,
  canonical,
  motion: (canvas, key) => {
    const known = canonical(key)
    return known && WP.RECIPES[known]?.mv ? WP.motion(canvas, known) : null
  },
}

/**
 * On Twitch only (src/content/wallpaper.ts): how the engine asks the worker for
 * Emote City's drawing, content/wallpaper-city.js, the first time it draws
 * Emote City. Extension pages hand it over at once instead (./withCity.ts).
 */
export function askForCityWith(ask: () => Promise<unknown>): void {
  WP.ask = ask
}

/** The same for the six redrawn wallpapers, content/wallpaper-scenes.js. */
export function askForScenesWith(ask: () => Promise<unknown>): void {
  WP.askScenes = ask
}
