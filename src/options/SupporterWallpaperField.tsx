import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import {
  PULSE_LAST_STREAM_EMOTES_KEY,
  forgetPulseLastStreamEmotes,
  getPulseLastStreamEmotes,
  getPulseWallpaperPaintFollows,
  setPulseWallpaperPaintFollows,
  type PulseLastStreamEmotes,
  type PulseWallpaperFrost,
  type PulseWallpaperPreference,
} from '../shared/storage.ts'
import type { WallpaperMotion, WallpaperPaint, WallpaperRecipe } from '../shared/wallpaperContract.ts'
import { wallpaperApi } from '../supporter/wallpaper/index.ts'
import { ChoicePicker } from '../ui/ChoicePicker.tsx'
import type { SupporterFinishId } from '../ui/supporterFinish.ts'
import { SupporterLock } from './SupporterCardTag.tsx'
import { SOLID_CARDS_NOTE, useReducedTransparency } from './reducedTransparency.ts'
import { PillRange } from './PillRange.tsx'

/** Frost: Adapts shades each island for its own text; Steady keeps one shade per wallpaper. */
const FROST_OPTIONS = [{ value: 'adapt', label: 'Adapts' }, { value: 'steady', label: 'Steady' }] as const
/** A Moving wallpaper moves with chat, or shows its still frame (backgrounds board, 30 Nov). */
const MOTION_OPTIONS = [{ value: 'moving', label: 'Moving' }, { value: 'still', label: 'Still' }] as const
type WallpaperMotionChoice = typeof MOTION_OPTIONS[number]['value']
/** The sample stage plays a Moving wallpaper at this sample pace (a busy minute, against the usual), then settles. */
const SAMPLE_PACE = 1.4
const SAMPLE_MS = 4000

const SHELVES = wallpaperApi.shelves()
const RECIPES = wallpaperApi.recipes()
/** The Looks card's count (S1, 29 Nov), from the library itself: "30 wallpapers on 5 shelves". */
export const WALLPAPER_COUNT = `${RECIPES.length} wallpapers on ${SHELVES.length} shelves`
/** The line under the tiles with no wallpaper on, word for word from the board. */
const NO_WALLPAPER_LINE = 'The panel sits on Twitch as it is. Off again brings back the last one.'

/** The wallpaper a look wears, as the preview needs it; null when it wears none. */
export function wallpaperRecipe(key: string | null): WallpaperRecipe | null {
  return RECIPES.find(recipe => recipe.key === key) ?? null
}

/*
 * The Emotes wallpapers here draw the last live stream's top emotes, as the
 * panel saved them on this device (storage.ts), loaded CORS-clean so the
 * sample's frost can still read the picture. With nothing saved they draw
 * their sky alone, and the line under the shelf says why.
 */
type SavedEmotes = { saved: PulseLastStreamEmotes | null; read: boolean; epoch: number }
let savedEmotes: SavedEmotes = { saved: null, read: false, epoch: 0 }
const emoteWatchers = new Set<() => void>()
let reads = 0
function showEmotes(saved: PulseLastStreamEmotes | null, sprites: HTMLCanvasElement[]): void {
  wallpaperApi.setSprites(sprites, saved?.emotes)
  savedEmotes = { saved, read: true, epoch: savedEmotes.epoch + 1 }
  for (const watcher of emoteWatchers) watcher()
}
async function readSavedEmotes(): Promise<void> {
  const read = ++reads
  const saved = await getPulseLastStreamEmotes().catch(() => null)
  const sprites = saved ? await wallpaperApi.loadSprites(saved.emotes.map(emote => emote.url)) : []
  if (read === reads) showEmotes(saved, sprites)
}
// A stream watched in another tab while Settings is open saves new ones, and a Forget elsewhere clears them: both show here.
const onSavedEmotes = (items: Record<string, chrome.storage.StorageChange>, area: string) => {
  if (area === 'local' && items[PULSE_LAST_STREAM_EMOTES_KEY]) void readSavedEmotes()
}
function watchSavedEmotes(watcher: () => void): () => void {
  emoteWatchers.add(watcher)
  const changes = globalThis.chrome?.storage?.onChanged
  if (emoteWatchers.size === 1) {
    void readSavedEmotes()
    changes?.addListener(onSavedEmotes)
  }
  return () => {
    emoteWatchers.delete(watcher)
    if (!emoteWatchers.size) changes?.removeListener(onSavedEmotes)
  }
}
const useSavedEmotes = () => useSyncExternalStore(watchSavedEmotes, () => savedEmotes)
async function forgetSavedEmotes(): Promise<void> {
  reads += 1
  await forgetPulseLastStreamEmotes().catch(() => undefined)
  showEmotes(null, [])
}
const EMOTE_DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })

/** The computer asks for less motion: Moving wallpapers show their still frame, and the Moving choice says why. */
function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const list = matchMedia(query)
    const changed = () => setReduced(list.matches)
    list.addEventListener?.('change', changed)
    return () => list.removeEventListener?.('change', changed)
  }, [])
  return reduced
}

/** Where the Emotes wallpapers' pictures come from, with Forget; with none saved, one line saying how to get them. */
function EmoteSource({ sampleSaysIt = false }: { sampleSaysIt?: boolean }) {
  const { saved, read } = useSavedEmotes()
  if (!read) return null
  // With an Emotes wallpaper worn, the sample already says how to get emotes (NoSavedEmotes, line): once, not twice.
  if (!saved && sampleSaysIt) return null
  if (!saved) return <p className="pulse-wallpaper-source" data-empty>Open a live stream with Pulse and its emotes show here.</p>
  return <p className="pulse-wallpaper-source">
    <span className="pulse-wallpaper-source-faces" aria-hidden="true">
      {saved.emotes.slice(0, 6).map(emote => <img key={emote.name} src={emote.url} alt="" width={20} height={20} referrerPolicy="no-referrer" />)}
    </span>
    <span>Emotes from <b>{saved.channel}</b>&rsquo;s stream on {EMOTE_DATE.format(saved.at)}. Saved on this device only.</span>
    <button type="button" className="pulse-link-btn" onClick={() => void forgetSavedEmotes()}>Forget</button>
  </p>
}

/**
 * An Emotes wallpaper with no emotes saved draws its sky alone, which reads as
 * broken: covers and tiles say so in a quiet word over the picture, and the
 * sample stage in the same line as the shelf (`line`). Never stand-in faces.
 */
export function NoSavedEmotes({ recipe, line = false }: { recipe: WallpaperRecipe | null; line?: boolean }) {
  const { saved, read } = useSavedEmotes()
  if (!recipe?.emotes || !read || saved) return null
  return line
    ? <p className="pulse-wallpaper-sample-empty">Open a live stream with Pulse and its emotes show here.</p>
    : <span className="pulse-wallpaper-empty" aria-hidden="true">No emotes saved yet</span>
}

/** A different pattern of the same wallpaper; seeds stay 1 to 97, as storage keeps them. */
const nextSeed = (seed: number) => 1 + ((seed * 7 + 11) % 97)
/**
 * Shuffle walks the same seeds, passing over the one shown now and any shown
 * lately (95 is the one seed the walk maps to itself), so it never brings back
 * a layout just left. A few seeds are skipped at most, so it always finds one.
 */
function shuffleSeed(seed: number, recent: Iterable<number> = []): number {
  const skip = new Set(recent).add(seed)
  let next = nextSeed(seed)
  for (let tries = 0; tries < 97 && skip.has(next); tries++) next = (next % 97) + 1
  return next
}

/*
 * What Shuffle does for each wallpaper, measured on this engine: each one drawn
 * at seeds 1, 19, 41, 61 and 88, at tile and panel size, and compared pixel by
 * pixel with seed 1.
 */
/** No pixel changes with the seed, so Shuffle would do nothing: these say One layout. None do since the backgrounds board (30 Nov). */
const ONE_LAYOUT = new Set<string>()
/**
 * Only small details move with the seed, about 5% of the picture at panel size
 * or less (measured again 30 Nov): Woodblock sea's spray and clouds, Synthwave's
 * stars, and the stars around the subject on Tonight's moon, Eclipse and the
 * Emote moon and constellation; the Moving ones change only their still frame's
 * stars (their motion is the same at every seed).
 */
const SMALL_CHANGE = new Set(['wave', 'synth', 'moon', 'eclipse', 'emoon', 'econst', 'emoterain', 'rain', 'snow', 'meteorspike'])
const SHUFFLE_TITLE = 'Same wallpaper, new layout'
const ONE_LAYOUT_TITLE = 'This wallpaper draws the same layout every time. Paint still changes it.'
/** Back keeps this many earlier layouts and picks, in memory while the page is open. */
const BACK_STEPS = 5
/** Shuffle passes over this many layouts shown lately, Back's own steps among them. */
const RECENT_LAYOUTS = 8

/** One step Back can return to: the wallpaper, its layout and the Paint tried with it then (and whether that Paint was its wallpaper's own). */
type BackStep = { key: string; seed: number; paint: SupporterFinishId | null; ownPaint: boolean }

function lastIndexWhere<T>(list: readonly T[], test: (item: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (test(list[i])) return i
  return -1
}

/** Each shelf's cover is one of its own wallpapers, drawn in its own Paint at one fixed layout. */
const COVER: Record<string, string> = { moving: 'snow', night: 'aurora', chat: 'enight', retro: 'pcity', art: 'wave' }
const COVER_SEED = 7
const coverOf = (shelf: string) => wallpaperRecipe(COVER[shelf] ?? null) ?? RECIPES.find(recipe => recipe.shelf === shelf) ?? null
const shelfCount = (shelf: string) => RECIPES.filter(recipe => recipe.shelf === shelf).length
/** How far one press of a covers arrow scrolls the row, about two covers. */
const COVER_STEP = 220
/** Room an arrow takes at each end of the row (its 6px inset, 28px width and a gap); the row's scroll-padding matches. */
const ARROW_CLEAR = 40

function LibraryIcon({ name }: { name: 'shuffle' | 'back' | 'left' | 'right' | 'off' }) {
  return <svg className="pulse-wallpaper-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {name === 'shuffle'
      ? <><rect x="2.5" y="2.5" width="11" height="11" rx="2.6" strokeWidth={1.5} /><circle cx="5.7" cy="5.7" r="1" fill="currentColor" stroke="none" /><circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" /><circle cx="10.3" cy="10.3" r="1" fill="currentColor" stroke="none" /></>
      : name === 'back'
        ? <><path d="M5.5 3.5 2.5 6.5l3 3" /><path d="M2.5 6.5h7.2a3.8 3.8 0 0 1 0 7.6H7.5" /></>
        : name === 'off'
          ? <><circle cx="8" cy="8" r="5.5" strokeWidth={1.4} /><path d="M4.2 11.8 11.8 4.2" strokeWidth={1.4} /></>
          : <path d={name === 'left' ? 'M10 3.5 5.5 8l4.5 4.5' : 'M6 3.5 10.5 8 6 12.5'} />}
  </svg>
}

/**
 * The shelf covers in one sideways row. An arrow at each end scrolls it while
 * covers are out of view there, smoothly unless reduced motion is asked for.
 */
function ShelfCovers({ shelf, disabled, onShelf }: { shelf: string; disabled: boolean; onShelf: (shelf: string) => void }) {
  const row = useRef<HTMLDivElement>(null)
  const earlier = useRef<HTMLButtonElement>(null)
  const more = useRef<HTMLButtonElement>(null)
  const [ends, setEnds] = useState({ start: true, end: true })
  /** handOff: called from a scroll or a resize, outside React's own updates. */
  const measure = useCallback((handOff = false) => {
    const el = row.current
    if (!el) return
    const start = el.scrollLeft < 4
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4
    const next = (was: typeof ends) => was.start === start && was.end === end ? was : { start, end }
    const active = document.activeElement
    const hiding = (active === earlier.current && start) || (active === more.current && end)
    if (!handOff || !hiding) { setEnds(next); return }
    // An arrow about to hide under keyboard focus, by a scroll or a resize, hands
    // focus to the other one (or to the open shelf's cover when both hide),
    // before the browser drops it.
    flushSync(() => setEnds(next))
    const checked = () => el.querySelector<HTMLInputElement>('input:checked')
    if (active === earlier.current) (end ? checked() : more.current)?.focus()
    else (start ? checked() : earlier.current)?.focus()
  }, [])
  useEffect(() => {
    const el = row.current
    if (!el) return
    measure()
    const onScroll = () => measure(true)
    el.addEventListener('scroll', onScroll, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => measure(true))
    observer?.observe(el)
    return () => { el.removeEventListener('scroll', onScroll); observer?.disconnect() }
  }, [measure])
  // The open shelf's cover is kept in view, clear of the arrows (a cover under one counts as out of view).
  useEffect(() => {
    const el = row.current
    const cover = el?.querySelector<HTMLElement>(`[data-shelf="${shelf}"]`)
    if (!el || !cover) return
    const x = cover.offsetLeft - el.offsetLeft
    if (x < el.scrollLeft + ARROW_CLEAR || x + cover.offsetWidth > el.scrollLeft + el.clientWidth - ARROW_CLEAR) {
      el.scrollLeft = Math.max(0, x - ARROW_CLEAR)
      measure()
    }
  }, [shelf, measure])
  function scroll(dir: 1 | -1) {
    const el = row.current
    if (!el) return
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    if (typeof el.scrollBy === 'function') el.scrollBy({ left: dir * COVER_STEP, behavior: reduced ? 'auto' : 'smooth' })
    else { el.scrollLeft += dir * COVER_STEP; measure(true) }
  }
  return <div className="pulse-wallpaper-covers-wrap">
    <fieldset className="pulse-wallpaper-set" disabled={disabled}>
      <legend className="pulse-visually-hidden">Shelf</legend>
      <div className="pulse-wallpaper-covers" ref={row}>
        {SHELVES.map(option => {
          const cover = coverOf(option.key)
          const count = shelfCount(option.key)
          return <label key={option.key} className="pulse-wallpaper-cover" data-shelf={option.key}>
            <input type="radio" name="supporter-wallpaper-shelf" value={`shelf-${option.key}`} aria-label={`${option.name}, ${count} wallpapers`} checked={shelf === option.key} onChange={() => onShelf(option.key)} />
            {cover ? <WallpaperCanvas recipe={cover} paint={cover.paint} seed={COVER_SEED} /> : null}
            <NoSavedEmotes recipe={cover} />
            <b>{option.name}</b>
            <small>{count} wallpapers</small>
          </label>
        })}
      </div>
    </fieldset>
    <button type="button" ref={earlier} className="pulse-wallpaper-covers-arrow" data-dir="-1" aria-label="Earlier shelves" hidden={ends.start} onClick={() => scroll(-1)}><LibraryIcon name="left" /></button>
    <button type="button" ref={more} className="pulse-wallpaper-covers-arrow" data-dir="1" aria-label="More shelves" hidden={ends.end} onClick={() => scroll(1)}><LibraryIcon name="right" /></button>
  </div>
}

/**
 * One wallpaper drawn into a canvas at its laid-out size, here on this
 * computer. It redraws when the wallpaper, paint or pattern changes, once
 * the canvas settles at a new size, and when the saved emotes change.
 * `play` (the sample stage only): a Moving wallpaper plays at a sample pace
 * for a few seconds on each pick and each new value, then settles. Without
 * it, or under reduced motion, it is its still frame.
 */
export function WallpaperCanvas({ recipe, paint, seed, className, onPaint, play }: { recipe: WallpaperRecipe; paint: WallpaperPaint; seed: number; className?: string; onPaint?: (canvas: HTMLCanvasElement) => void; play?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  // Told after each paint (the Settings sample frosts its cards from it); kept in a ref so a new callback never repaints.
  const painted = useRef(onPaint)
  painted.current = onPaint
  const { key, emotes } = recipe
  const { epoch } = useSavedEmotes()
  const faces = emotes ? epoch : 0
  const animate = play !== undefined && recipe.moving === true
  const sample = useRef<{ motion: WallpaperMotion | null; timer?: ReturnType<typeof setTimeout> }>({ motion: null })
  const playSample = useCallback(() => {
    const { motion } = sample.current
    if (!motion) return
    clearTimeout(sample.current.timer)
    motion.pace(SAMPLE_PACE, (samples += 1))
    sample.current.timer = setTimeout(() => motion.pace(0), SAMPLE_MS)
  }, [])
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    let size = ''
    let timer: ReturnType<typeof setTimeout> | undefined
    const draw = () => {
      size = `${canvas.clientWidth}x${canvas.clientHeight}`
      if (!canvas.clientWidth || !canvas.clientHeight) return
      // Moving: the sky alone here, the particles on the layer over it (none under reduced motion: the still frame).
      if (animate && !sample.current.motion && (sample.current.motion = wallpaperApi.motion(canvas, key))) playSample()
      canvas.dataset.drawn = String(wallpaperApi.paint(canvas, key, paint, seed, sample.current.motion !== null))
      painted.current?.(canvas)
    }
    draw()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (`${canvas.clientWidth}x${canvas.clientHeight}` === size) return
      clearTimeout(timer)
      timer = setTimeout(draw, 120)
    })
    observer?.observe(canvas)
    return () => {
      clearTimeout(timer)
      observer?.disconnect()
      clearTimeout(sample.current.timer)
      sample.current.motion?.stop()
      sample.current = { motion: null }
    }
  }, [key, emotes, paint, seed, animate, faces, playSample])
  // Play sample: the same wallpaper again at the sample pace.
  const played = useRef(play)
  useEffect(() => {
    if (played.current === play) return
    played.current = play
    playSample()
  }, [play, playSample])
  return <canvas ref={ref} className={className} aria-hidden="true" />
}
/* Each sample play is a new spike, so a Meteor on a spike crosses each time. */
let samples = 0

/** Paint follows the wallpaper: on unless it was turned off in this browser. */
export function usePaintFollows(): [boolean, (next: boolean) => void] {
  const [follows, setFollows] = useState(true)
  const touched = useRef(false)
  useEffect(() => {
    let live = true
    void getPulseWallpaperPaintFollows().then(value => { if (live && !touched.current) setFollows(value) }, () => undefined)
    return () => { live = false }
  }, [])
  return [follows, next => {
    touched.current = true
    setFollows(next)
    void setPulseWallpaperPaintFollows(next).catch(() => undefined)
  }]
}

/** Paint follows the wallpaper, a row in the Look & paint tab (A, 1 Dec): picking a wallpaper also tries its Paint. */
export function PaintFollowsRow({ follows, disabled, onChange }: { follows: boolean; disabled: boolean; onChange: (next: boolean) => void }) {
  return <div className="pulse-settings-toggle-row pulse-wallpaper-follows">
    <div>
      <label className="pulse-settings-label" htmlFor="supporter-wallpaper-paint-follows">Paint follows the wallpaper</label>
      <span className="pulse-settings-hint">Picking a wallpaper also tries the Paint it looks best in.</span>
    </div>
    <input id="supporter-wallpaper-paint-follows" type="checkbox" className="pulse-settings-toggle" checked={follows} disabled={disabled} onChange={event => onChange(event.target.checked)} />
  </div>
}

/**
 * Wallpaper, the first tab of Your look's library (S1, 29 Nov): the sample
 * panel on the Supporter banner is its preview (A, 1 Dec). Shelf covers in one sideways row, then
 * the shelf's wallpapers four a row with their whole names, each drawn in the
 * Paint it looks best in, with a lock on each while Supporter is not yours; picking one tries that Paint too unless Paint follows the
 * wallpaper (its row is in the Look & paint tab) is off. The line under them names the pick and what it shows:
 * Shuffle draws another layout of it, Back steps back through the last few
 * layouts and picks, and Off takes the wallpaper away (pressed again, it brings
 * the last one back). Anyone may try one here, and only here: the Twitch
 * panel does not change (A1, 30 Nov). A Supporter's Equip look keeps it.
 * Supporter is not sold from here.
 * Frost and Card shade show only while a wallpaper is on, and take no room
 * without one. No paragraph closes the tab (A, 1 Dec): the banner says what
 * Supporter is, once.
 */
export function SupporterWallpaperLibrary({ value, finish, paintIsWallpapers = false, follows = true, locked = false, disabled, onChange, onPaint, onPlaySample }: {
  value: PulseWallpaperPreference
  /** The Paint being tried, kept with each Back step. */
  finish: SupporterFinishId | null
  /** That Paint came with a wallpaper pick (Paint follows the wallpaper), not by hand: Back hands it back as the wallpaper's. */
  paintIsWallpapers?: boolean
  /** Paint follows the wallpaper (its row is in the Look & paint tab): a pick also tries its Paint. */
  follows?: boolean
  /** Known not to be a Supporter: each tile wears a lock, and still tries on click. */
  locked?: boolean
  disabled: boolean
  onChange: (next: PulseWallpaperPreference) => void
  /** Try a Paint, as the Paint row above does; fromWallpaper says it is a wallpaper's own Paint rather than one picked by hand. */
  onPaint: (finish: SupporterFinishId | null, fromWallpaper: boolean) => void
  /** Plays the sample stage's Moving wallpaper again. */
  onPlaySample?: () => void
}) {
  const worn = wallpaperRecipe(value.key)
  // The computer asks for no transparency: the panel keeps every card solid, so Frost and Card shade change nothing.
  const solid = useReducedTransparency()
  const reducedMotion = useReducedMotion()
  const [shelf, setShelf] = useState(() => worn?.shelf ?? SHELVES[0]?.key ?? 'night')
  // A wallpaper chosen elsewhere, or a Revert, opens its own shelf.
  useEffect(() => { if (worn) setShelf(worn.shelf) }, [worn?.shelf])
  const onShelf = RECIPES.filter(recipe => recipe.shelf === shelf)
  // Back: the last few layouts and picks, held in memory while this page is open.
  const [history, setHistory] = useState<BackStep[]>([])
  // Layouts shown lately, the ones Back left included: Shuffle passes over them.
  const seen = useRef<Array<{ key: string; seed: number }>>([])
  // A step that matches what is shown now (after a Revert, Equip look or a change
  // from another tab) is passed over: Back always changes something.
  const backAt = lastIndexWhere(history, step => step.key !== value.key || step.seed !== value.seed)
  const last = backAt >= 0 ? history[backAt] : undefined
  const lastRecipe = last ? wallpaperRecipe(last.key) : null
  const backTitle = last && lastRecipe && last.key !== value.key ? `Back to ${lastRecipe.name}` : 'Back to the last layout'
  // Shuffle and Back say what they did; a pick is said by the line itself.
  const [said, setSaid] = useState({ text: '', n: 0 })
  const say = (text: string) => setSaid(was => ({ text, n: was.n + 1 }))
  const controls = useRef<HTMLDivElement>(null)
  const backButton = useRef<HTMLButtonElement>(null)
  const shuffleButton = useRef<HTMLButtonElement>(null)
  const refocus = useRef(false)
  // Back that leaves nothing more to go back to hands focus on: to Shuffle, or
  // on a One layout wallpaper to its tile, on its own shelf.
  useEffect(() => {
    if (!refocus.current) return
    const active = document.activeElement as HTMLButtonElement | null
    if (active && active !== document.body && active.isConnected && !active.disabled) { refocus.current = false; return }
    const target = [backButton.current, shuffleButton.current].find(button => button && !button.disabled)
      ?? controls.current?.querySelector<HTMLInputElement>('.pulse-wallpaper-grid input:checked')
    if (!target) return
    refocus.current = false
    target.focus()
  })
  function see(key: string | null, seed: number) {
    if (key) seen.current = [...seen.current, { key, seed }].slice(-RECENT_LAYOUTS)
  }
  function remember() {
    const key = value.key
    see(key, value.seed)
    if (key) setHistory(list => [...list, { key, seed: value.seed, paint: finish, ownPaint: paintIsWallpapers }].slice(-BACK_STEPS))
  }
  function pick(recipe: WallpaperRecipe) {
    remember()
    onChange({ ...value, key: recipe.key })
    if (follows) onPaint(recipe.paint === 'none' ? null : recipe.paint, true)
  }
  function shuffle() {
    if (!worn) return
    const recent = [...seen.current, ...history].filter(step => step.key === worn.key).map(step => step.seed)
    remember()
    onChange({ ...value, seed: shuffleSeed(value.seed, recent) })
    say(`New layout of ${worn.name}`)
  }
  /** Back, or Off pressed again: the step before, in the Paint tried with it then. */
  function back(fromBack: boolean) {
    if (!last) return
    see(value.key, value.seed)
    setHistory(history.slice(0, backAt))
    // Its own shelf opens at once, so focus can land on its tile.
    if (lastRecipe && lastRecipe.shelf !== shelf) setShelf(lastRecipe.shelf)
    refocus.current = fromBack
    onChange({ ...value, key: last.key, seed: last.seed })
    if (last.key === value.key) say(`Last layout of ${lastRecipe?.name ?? 'it'}`)
    else if (follows) onPaint(last.paint, last.ownPaint)
  }
  function turnOff() {
    remember()
    onChange({ ...value, key: null })
  }
  const off = value.key === null
  const oneLayout = worn ? ONE_LAYOUT.has(worn.key) : false
  const offTitle = !off ? 'No wallpaper' : lastRecipe ? `Turn ${lastRecipe.name} back on` : 'Pick a wallpaper to turn one on'
  const showsEmotes = shelf === 'chat' || worn?.emotes === true
  const motionChoice: WallpaperMotionChoice = value.still ? 'still' : 'moving'
  /** Every change keeps Frost, Shade and Still; Still is left out when it moves. */
  const withMotion = (next: WallpaperMotionChoice): PulseWallpaperPreference => {
    const { still: _still, ...rest } = value
    return next === 'still' ? { ...rest, still: true } : rest
  }
  return <div className="pulse-wallpaper-library" data-supporter-wallpaper={value.key ?? 'off'}>
      <div className="pulse-wallpaper-controls" ref={controls}>
        <ShelfCovers shelf={shelf} disabled={disabled} onShelf={setShelf} />
        <fieldset className="pulse-wallpaper-set" disabled={disabled}>
          <legend className="pulse-visually-hidden">Wallpaper</legend>
          <div className="pulse-wallpaper-grid">
            {onShelf.map(recipe => <label key={recipe.key} className="pulse-supporter-wallpaper-thumb">
              <input type="radio" name="supporter-wallpaper" value={`wallpaper-${recipe.key}`} checked={value.key === recipe.key} onChange={() => pick(recipe)} />
              <WallpaperCanvas recipe={recipe} paint={recipe.paint} seed={value.seed} />
              {/* Said once: where the shelf's cover already says it (Emotes), its tiles don't repeat it; Emote rain on Moving still does (1 Dec). */}
              {coverOf(shelf)?.emotes ? null : <NoSavedEmotes recipe={recipe} />}
              <span>{recipe.name}</span>
              {locked ? <SupporterLock /> : null}
            </label>)}
            {/* No hidden filler slots (A1 check, 30 Nov): they left a blank row under the grid at every column count. */}
          </div>
          {/* The bar under the tiles (S1, 29 Nov): the pick and its line, Shuffle, Back and Off, then Shade while a wallpaper is on. */}
          <div className="pulse-wallpaper-caption" data-wallpaper-caption>
            <p aria-live="polite">{worn
              ? <><b>{worn.name}</b> <span>{worn.description}</span></>
              : <><b>No wallpaper</b> <span>{NO_WALLPAPER_LINE}</span></>}</p>
            <div className="pulse-wallpaper-caption-acts">
              {oneLayout
                ? <span className="pulse-wallpaper-one" title={ONE_LAYOUT_TITLE}>One layout<span className="pulse-visually-hidden">: {ONE_LAYOUT_TITLE}</span></span>
                : <button type="button" ref={shuffleButton} className="pulse-secondary-btn pulse-wallpaper-ghost" title={worn && SMALL_CHANGE.has(worn.key) ? `${SHUFFLE_TITLE} (only small details change on this one)` : SHUFFLE_TITLE} disabled={!worn} onClick={shuffle}><LibraryIcon name="shuffle" />Shuffle</button>}
              <button type="button" ref={backButton} className="pulse-secondary-btn pulse-wallpaper-ghost" title={backTitle} disabled={!last} onClick={() => back(true)}><LibraryIcon name="back" />Back</button>
              {/* Off is its own button, outside the tiles' arrow keys: pressed while no wallpaper shows, and pressed again it brings back the one before. */}
              <button type="button" className="pulse-secondary-btn pulse-wallpaper-ghost pulse-wallpaper-off" value="wallpaper-off" aria-label="Wallpaper off" aria-pressed={off} aria-disabled={off && !last ? true : undefined} title={offTitle} onClick={() => { if (!off) turnOff(); else back(false) }}>
                <LibraryIcon name="off" />Off
              </button>
            </div>
            <span className="pulse-visually-hidden" aria-live="polite">{said.text ? <span key={said.n}>{said.text}</span> : null}</span>
            {/* The card shade is a floor under Frost: the cards are never lighter than it says. Only over a wallpaper, and no room without one. */}
            {worn ? <PillRange className="pulse-wallpaper-shade" label="Shade" min={40} max={95} step={5} value={value.scrim} disabled={disabled || solid} ariaLabel={`Card shade, at least ${value.scrim}%`} onChange={scrim => onChange({ ...value, scrim })} /> : null}
          </div>
        </fieldset>
        {/* Motion only for a Moving wallpaper (backgrounds board, 30 Nov): Moving or its still frame; greyed with the reason under reduced motion. */}
        {worn?.moving ? <fieldset className="pulse-wallpaper-shade pulse-wallpaper-frost pulse-wallpaper-motion" disabled={disabled || reducedMotion}>
          <span>Motion</span>
          <ChoicePicker<WallpaperMotionChoice>
            kind="density"
            groupLabel="Motion"
            options={MOTION_OPTIONS}
            value={reducedMotion ? 'still' : motionChoice}
            onChange={next => onChange(withMotion(next))}
          />
          <span className="pulse-settings-hint">{reducedMotion
            ? 'Your computer asks for less motion, so it shows its still frame.'
            : motionChoice === 'still'
              ? 'Its still frame, whatever chat is doing.'
              : <>Moves with chat and settles when it&rsquo;s quiet. The preview plays a sample pace.{onPlaySample ? <> <button type="button" className="pulse-link-btn pulse-wallpaper-replay" onClick={onPlaySample}>Play sample</button></> : null}</>}</span>
        </fieldset> : null}
        {showsEmotes ? <EmoteSource sampleSaysIt={worn?.emotes === true} /> : null}
        {/* Frost only means something over a wallpaper: with none on it is left out and takes no room. */}
        {worn ? <fieldset className="pulse-wallpaper-shade pulse-wallpaper-frost" disabled={disabled || solid}>
          <span>Frost</span>
          <ChoicePicker<PulseWallpaperFrost>
            kind="density"
            groupLabel="Frost"
            options={FROST_OPTIONS}
            value={value.frost ?? 'adapt'}
            onChange={frost => onChange({ key: value.key, seed: value.seed, scrim: value.scrim, ...(frost === 'steady' ? { frost } : null), ...(value.still ? { still: true as const } : null) })}
          />
          <span className="pulse-settings-hint">{solid ? SOLID_CARDS_NOTE : (value.frost ?? 'adapt') === 'adapt'
            ? 'Each card darkens as much as its grey text needs over the part of the picture behind it, and never less than the card shade.'
            : 'One shade for the whole wallpaper, set by its brightest part, never less than the card shade. Nothing changes as you scroll.'}</span>
        </fieldset> : null}
      </div>
    </div>
}
