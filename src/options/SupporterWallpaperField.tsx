import { t } from '../ui/uiText.ts'
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react'
import {
  PULSE_LAST_STREAM_EMOTES_KEY,
  forgetPulseLastStreamEmotes,
  getPulseLastStreamEmotes,
  getPulseWallpaperPaintFollows,
  setPulseWallpaperPaintFollows,
  type PulseLastStreamEmotes,
  type PulseWallpaperPreference,
} from '../shared/storage.ts'
import type { WallpaperMotion, WallpaperPaint, WallpaperRecipe } from '../shared/wallpaperContract.ts'
import { wallpaperApi } from '../supporter/wallpaper/withCity.ts'
import { ChoicePicker } from '../ui/ChoicePicker.tsx'
import { SUPPORTER_FINISH_OPTIONS, type SupporterFinishId } from '../ui/supporterFinish.ts'

/** Emote City's mood (Emote City board, 10 Dec): Night, its usual sky in the chosen Paint, or Winter, only when picked. */
const MOOD_OPTIONS = [{ value: 'night', label: 'Night' }, { value: 'winter', label: 'Winter' }] as const
type WallpaperMood = typeof MOOD_OPTIONS[number]['value']
/** The sample stage plays a Moving wallpaper at this sample pace (a busy minute, against the usual), then settles. */
const SAMPLE_PACE = 1.4
const SAMPLE_MS = 4000

const RECIPES = wallpaperApi.recipes()

/**
 * Six families (call 2 ★B, 11 Dec). Finished pictures come first and the ones
 * drawn from your own emotes last (Supporter board, 27 Dec): with no emotes
 * saved those start as a plain sky. The keys are the engine's
 * own, so saved picks and the panel are untouched. A family only filters the
 * grid; it tries nothing. A wallpaper no family lists (one added later) joins
 * the family its shelf maps to, so every wallpaper stays reachable.
 */
const FAMILY_LIST = [
  { key: 'paintings', name: 'Paintings', styles: ['swirl', 'wave', 'sunrise'] },
  { key: 'night', name: 'Night sky', styles: ['aurora', 'moon', 'planet', 'milky', 'meteors', 'synth'] },
  { key: 'weather', name: 'Weather', styles: ['rain', 'snow'] },
  { key: 'retro', name: 'Pixel & retro', styles: ['pcity', 'ppeaks', 'arcade', 'dither'] },
  { key: 'patterns', name: 'Patterns', styles: ['bauhaus', 'seigaiha', 'terrazzo', 'topo'] },
  { key: 'emotes', name: 'Your emotes', styles: ['ecity', 'eharbour', 'enight', 'ereel', 'emoterain'] },
] as const
const SHELF_FAMILY: Record<string, string> = { moving: 'weather', night: 'night', chat: 'emotes', retro: 'retro', art: 'patterns' }
const listed = new Set<string>(FAMILY_LIST.flatMap(family => family.styles))
export const WALLPAPER_FAMILIES: ReadonlyArray<{ key: string; name: string; styles: WallpaperRecipe[] }> = FAMILY_LIST.map(family => ({
  key: family.key,
  name: family.name,
  styles: [
    ...family.styles.flatMap(key => RECIPES.filter(recipe => recipe.key === key)),
    ...RECIPES.filter(recipe => !listed.has(recipe.key) && (SHELF_FAMILY[recipe.shelf] ?? 'patterns') === family.key),
  ],
})).filter(family => family.styles.length > 0)
/** The grid's All: one from each family first, so the first rows show the range, and the emote ones last. */
const ALL_FIRST = ['swirl', 'wave', 'aurora', 'planet', 'rain', 'synth', 'sunrise', 'milky', 'bauhaus', 'snow', 'moon', 'pcity', 'seigaiha', 'meteors', 'ppeaks', 'terrazzo', 'arcade', 'topo', 'dither']
const allRank = (recipe: WallpaperRecipe) => { const at = ALL_FIRST.indexOf(recipe.key); return at < 0 ? ALL_FIRST.length : at }
const ALL_STYLES = WALLPAPER_FAMILIES.flatMap(family => family.styles).sort((a, b) => allRank(a) - allRank(b))
/** Each picture's fixed layout, in its own Paint. */
const TILE_SEED = 7
/** Format the current library size in the language selected when the card renders. */
export function wallpaperCount(): string {
  return t('{count} wallpapers').replace('{count}', String(RECIPES.length))
}

/** The family a wallpaper sits in. */
const familyOf = (recipe: WallpaperRecipe | null) => recipe ? WALLPAPER_FAMILIES.find(family => family.styles.includes(recipe))?.key : undefined

/** The wallpaper a look wears, as the preview needs it; null when it wears none. A retired key is the one it draws (the engine's canonical). */
export function wallpaperRecipe(key: string | null): WallpaperRecipe | null {
  const known = wallpaperApi.canonical(key)
  return RECIPES.find(recipe => recipe.key === known) ?? null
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
 * or less (measured again 30 Nov): Woodblock sea's spray and clouds, the stars
 * around Tonight's moon, and the stars of Emote rain and Snow that settles
 * (their motion is the same at every seed).
 */
const SMALL_CHANGE = new Set(['wave', 'moon', 'emoterain', 'snow'])
const SHUFFLE_TITLE = 'Same wallpaper, new layout'
const ONE_LAYOUT_TITLE = 'This wallpaper draws the same layout every time. Paint still changes it.'
/** Undo wallpaper keeps this many earlier layouts and picks, in memory while the page is open. */
const BACK_STEPS = 5
/** Shuffle passes over this many layouts shown lately, Undo's own steps among them. */
const RECENT_LAYOUTS = 8

/** One step Undo wallpaper can return to: the wallpaper, its layout and the title colour tried with it then. */
type BackStep = { key: string; seed: number; paint: SupporterFinishId | null }

function lastIndexWhere<T>(list: readonly T[], test: (item: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (test(list[i])) return i
  return -1
}

function LibraryIcon({ name }: { name: 'shuffle' | 'back' | 'off' }) {
  return <svg className="pulse-wallpaper-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {name === 'shuffle'
      ? <><rect x="2.5" y="2.5" width="11" height="11" rx="2.6" strokeWidth={1.5} /><circle cx="5.7" cy="5.7" r="1" fill="currentColor" stroke="none" /><circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" /><circle cx="10.3" cy="10.3" r="1" fill="currentColor" stroke="none" /></>
      : name === 'back'
        ? <><path d="M5.5 3.5 2.5 6.5l3 3" /><path d="M2.5 6.5h7.2a3.8 3.8 0 0 1 0 7.6H7.5" /></>
        : <><circle cx="8" cy="8" r="5.5" strokeWidth={1.4} /><path d="M4.2 11.8 11.8 4.2" strokeWidth={1.4} /></>}
  </svg>
}

/** The grid's filters: All, then the six families. */
const FILTERS = [{ key: 'all', name: 'All' }, ...WALLPAPER_FAMILIES.map(family => ({ key: family.key, name: family.name }))]

/**
 * The family tabs over the pictures (Browsing ★A, 22 Dec): All, then the six
 * families. A tab only filters the grid and tries nothing. Arrow keys, Home
 * and End move along the tabs and show each one they land on.
 */
function FamilyTabs({ family, panel, onFamily }: { family: string; panel: string; onFamily: (next: string) => void }) {
  const list = useRef<HTMLDivElement>(null)
  function step(event: KeyboardEvent<HTMLDivElement>) {
    const at = FILTERS.findIndex(tab => tab.key === family)
    const next = event.key === 'ArrowRight' ? at + 1 : event.key === 'ArrowLeft' ? at - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? FILTERS.length - 1 : null
    if (next === null) return
    event.preventDefault()
    const tab = FILTERS[(next + FILTERS.length) % FILTERS.length]!
    onFamily(tab.key)
    list.current?.querySelector<HTMLButtonElement>(`[data-family="${tab.key}"]`)?.focus()
  }
  return <div ref={list} role="tablist" aria-label={t('Wallpaper families')} className="pulse-wallpaper-tabs" onKeyDown={step}>
    {FILTERS.map(tab => <button key={tab.key} type="button" role="tab" id={`${panel}-${tab.key}`} className="pulse-wallpaper-tab" data-family={tab.key}
      aria-selected={family === tab.key} aria-controls={panel} tabIndex={family === tab.key ? 0 : -1} onClick={() => onFamily(tab.key)}>{t(tab.name)}</button>)}
  </div>
}

/** The small mark on a wallpaper that moves with chat (Browsing ★A): a pulse line, as on the board. */
function MovesMark() {
  return <svg className="pulse-wallpaper-moves" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M1.5 8.5h2.8l1.9-4.5 3.2 8 1.9-4.6h3.2" />
  </svg>
}

/** The light behind the one worn: its own picture, copied small and blurred by the stylesheet. */
function PictureGlow({ from, painted }: { from: HTMLCanvasElement; painted: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => { ref.current?.getContext('2d')?.drawImage(from, 0, 0, 32, 20) }, [from, painted])
  return <canvas ref={ref} width={32} height={20} className="pulse-wallpaper-pic-glow" aria-hidden="true" />
}

/** The white tick on the picture worn. */
const WornTick = () => <svg className="pulse-wallpaper-pic-tick" viewBox="0 0 26 26" aria-hidden="true" focusable="false"><circle cx="13" cy="13" r="13" /><path d="m7.8 13.4 3.5 3.5 7-7.4" /></svg>

/**
 * One wallpaper as a picture (Browsing ★A): its still frame in its own Paint
 * at one fixed layout, and its name under it. The one worn comes forward, lit
 * by its own colours with a white tick, while the rest sit back (★ Lift, 30 Dec), with
 * the mark when it moves with chat. No lock (27 Dec): every one can be tried.
 * Pressing it tries it. Pictures far down the grid draw as they near the view.
 */
function WallpaperPicture({ recipe, checked, onPick }: { recipe: WallpaperRecipe; checked: boolean; onPick: (recipe: WallpaperRecipe) => void }) {
  const [drawn, setDrawn] = useState<{ canvas: HTMLCanvasElement; n: number } | null>(null)
  const onPaint = useCallback((canvas: HTMLCanvasElement) => setDrawn(last => ({ canvas, n: (last?.n ?? 0) + 1 })), [])
  return <label className="pulse-wallpaper-pic" title={recipe.description} data-wallpaper={recipe.key}>
    <input type="radio" name="supporter-wallpaper" value={`wallpaper-${recipe.key}`} checked={checked} onChange={() => onPick(recipe)} />
    <span className="pulse-wallpaper-pic-stage" aria-hidden="true">
      {checked && drawn ? <PictureGlow from={drawn.canvas} painted={drawn.n} /> : null}
      <span className="pulse-wallpaper-pic-art">
        <WallpaperCanvas recipe={recipe} paint={recipe.paint} seed={TILE_SEED} lazy onPaint={onPaint} />
        <NoSavedEmotes recipe={recipe} />
      </span>
      {checked ? <WornTick /> : null}
    </span>
    <span className="pulse-wallpaper-pic-name">
      <span>{recipe.name}</span>
      {recipe.moving ? <><MovesMark /><span className="pulse-visually-hidden">, {t('moves with chat')}</span></> : null}
    </span>
  </label>
}

/** None: no wallpaper, first in every tab, picked like any picture. */
function NoWallpaperPicture({ checked, onPick }: { checked: boolean; onPick: () => void }) {
  return <label className="pulse-wallpaper-pic pulse-wallpaper-none" title={t('No wallpaper')} data-wallpaper="none">
    <input type="radio" name="supporter-wallpaper" value="wallpaper-none" checked={checked} onChange={onPick} />
    <span className="pulse-wallpaper-pic-stage" aria-hidden="true">
      <span className="pulse-wallpaper-pic-art"><LibraryIcon name="off" /></span>
      {checked ? <WornTick /> : null}
    </span>
    <span className="pulse-wallpaper-pic-name"><span>{t('None')}</span></span>
  </label>
}

/**
 * One wallpaper drawn into a canvas at its laid-out size, here on this
 * computer. It redraws when the wallpaper, paint or pattern changes, once
 * the canvas settles at a new size, and when the saved emotes change.
 * `play` (the sample stage only): a Moving wallpaper plays at a sample pace
 * for a few seconds on each pick and each new value, then settles. Without
 * it, or under reduced motion, it is its still frame. `winter`: its Winter mood, when it has one.
 * `lazy`: its first draw waits until it nears the view (the grid's pictures).
 */
export function WallpaperCanvas({ recipe, paint, seed, className, onPaint, play, winter = false, lazy = false }: { recipe: WallpaperRecipe; paint: WallpaperPaint; seed: number; className?: string; onPaint?: (canvas: HTMLCanvasElement) => void; play?: number; winter?: boolean; lazy?: boolean }) {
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
      canvas.dataset.drawn = String(wallpaperApi.paint(canvas, key, paint, seed, sample.current.motion !== null, winter))
      painted.current?.(canvas)
    }
    // The first mount includes a stage, a preview and a grid of pictures. Give
    // Settings its first paint before drawing them. Later choices still update in place.
    let idle: number | undefined
    const start = () => {
      if (!canvas.hasAttribute('data-drawn') && typeof window.requestIdleCallback === 'function') {
        size = `${canvas.clientWidth}x${canvas.clientHeight}`
        idle = window.requestIdleCallback(() => { idle = undefined; draw() }, { timeout: 350 })
      } else {
        draw()
      }
    }
    // A picture far down the grid waits until it nears the view.
    let near: IntersectionObserver | null = null
    if (lazy && !canvas.hasAttribute('data-drawn') && typeof IntersectionObserver === 'function') {
      near = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return
        near?.disconnect()
        near = null
        start()
      }, { rootMargin: '320px 0px' })
      near.observe(canvas)
    } else {
      start()
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (`${canvas.clientWidth}x${canvas.clientHeight}` === size) return
      if (idle !== undefined || near) return
      clearTimeout(timer)
      timer = setTimeout(draw, 120)
    })
    observer?.observe(canvas)
    return () => {
      if (idle !== undefined) window.cancelIdleCallback(idle)
      near?.disconnect()
      clearTimeout(timer)
      observer?.disconnect()
      clearTimeout(sample.current.timer)
      sample.current.motion?.stop()
      sample.current = { motion: null }
    }
  }, [key, emotes, paint, seed, animate, faces, playSample, winter, lazy])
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

type TitleColour = SupporterFinishId | 'follow' | 'none'

/**
 * Title colour, one row (Supporter board, 27 Dec; it replaces the "Paint
 * follows the wallpaper" switch and the paint tiles). Follows picture wears the
 * colour each wallpaper looks best in; a colour picked by hand stays put when
 * the picture changes. With no wallpaper there is nothing to follow.
 */
export function TitleColourField({ finish, wallpaper, follows, disabled, onChange }: {
  finish: SupporterFinishId | null
  wallpaper: WallpaperRecipe | null
  follows: boolean
  disabled: boolean
  /** `follows` is undefined where the row had no such choice, so it is left as it was. */
  onChange: (finish: SupporterFinishId | null, follows?: boolean) => void
}) {
  const pictures = wallpaper && wallpaper.paint !== 'none' ? wallpaper.paint : null
  const value: TitleColour = wallpaper && follows && finish === pictures ? 'follow' : finish ?? 'none'
  const options: ReadonlyArray<{ id: TitleColour; label: string }> = [
    ...(wallpaper ? [{ id: 'follow', label: 'Follows picture' } as const] : []),
    ...SUPPORTER_FINISH_OPTIONS,
    { id: 'none', label: 'Plain' },
  ]
  const choose = (id: TitleColour) => id === 'follow' ? onChange(pictures, true) : onChange(id === 'none' ? null : id, wallpaper ? false : undefined)
  return <fieldset className="pulse-supporter-look-row pulse-supporter-seg-row" disabled={disabled}>
    <legend>{t('Title colour')}</legend>
    <div className="pulse-supporter-tiles pulse-supporter-seg">
      {options.map(option => <label key={option.id} className="pulse-supporter-tile">
        <input type="radio" name="supporter-title-colour" value={option.id} checked={value === option.id}
          onChange={() => choose(option.id)}
          // A saved colour can show as chosen while the next picture would still change it: pressing it keeps it.
          onClick={() => { if (value === option.id && value !== 'follow' && follows) choose(option.id) }} />
        <small>{t(option.label)}</small>
      </label>)}
    </div>
  </fieldset>
}

/**
 * Wallpaper in Looks (call 2 ★B, 11 Dec; Browsing and Sample ★A, 22 Dec):
 * every wallpaper as a picture in one grid, with family tabs that only filter
 * it, and the live preview pinned beside it (`preview`, from the Looks studio).
 * Pressing a picture tries it, in the title colour it looks best in unless a
 * colour was chosen by hand. The picture row (`rest` places it, in Fine-tune
 * since 27 Dec; under the pictures without it) names the pick and what
 * it shows: Shuffle draws another layout of it, Undo wallpaper steps back
 * through the last few layouts and picks, and the None tile takes the
 * wallpaper away. Anyone may try one: here, or on the panel beside the
 * Settings window until it closes (panelTryOn.ts). Use on Twitch keeps it.
 * Supporter is not sold from here. Motion and Card
 * darkness are rows of their own under it (calls 5 and 3).
 */
export function SupporterWallpaperLibrary({ value, finish, follows = true, disabled, onChange, onPaint, lead, preview, rest }: {
  value: PulseWallpaperPreference
  /** The title colour being tried, kept with each Undo step. */
  finish: SupporterFinishId | null
  /** Title colour follows the picture: a pick also tries the colour it looks best in. */
  follows?: boolean
  disabled: boolean
  onChange: (next: PulseWallpaperPreference) => void
  /** Try the title colour that goes with a picture. */
  onPaint: (finish: SupporterFinishId | null) => void
  /** Above the tabs, in the pictures' column: a Supporter's own saved looks. */
  lead?: ReactNode
  /** The live preview, pinned beside the pictures; left out when the panel itself is the preview. */
  preview?: ReactNode
  /** What goes under the pictures, beside the preview, given the picture row (the pick's name, Shuffle, Undo wallpaper and its Mood). */
  rest?: (pictureRow: ReactNode) => ReactNode
}) {
  const worn = wallpaperRecipe(value.key)
  const [family, setFamily] = useState('all')
  // A wallpaper chosen elsewhere (a look, a Revert) that the open tab hides opens its own family.
  const wornFamily = familyOf(worn)
  useEffect(() => { if (wornFamily) setFamily(open => open === 'all' || open === wornFamily ? open : wornFamily) }, [wornFamily])
  const styles = family === 'all' ? ALL_STYLES : WALLPAPER_FAMILIES.find(option => option.key === family)?.styles ?? []
  const panel = useId()
  // Undo wallpaper: the last few layouts and picks, held in memory while this page is open.
  const [history, setHistory] = useState<BackStep[]>([])
  // Layouts shown lately, the ones Undo left included: Shuffle passes over them.
  const seen = useRef<Array<{ key: string; seed: number }>>([])
  // A step that matches what is shown now (after a Revert, a save or a change
  // from another tab) is passed over: Undo always changes something.
  const backAt = lastIndexWhere(history, step => step.key !== value.key || step.seed !== value.seed)
  const last = backAt >= 0 ? history[backAt] : undefined
  const lastRecipe = last ? wallpaperRecipe(last.key) : null
  const backTitle = last && lastRecipe && last.key !== value.key ? `Back to ${lastRecipe.name}` : 'Back to the last layout'
  // Shuffle and Undo say what they did; a pick is said by the line itself.
  const [said, setSaid] = useState({ text: '', n: 0 })
  const say = (text: string) => setSaid(was => ({ text, n: was.n + 1 }))
  const controls = useRef<HTMLDivElement>(null)
  const backButton = useRef<HTMLButtonElement>(null)
  const shuffleButton = useRef<HTMLButtonElement>(null)
  const refocus = useRef(false)
  // Undo that leaves nothing more to go back to hands focus on: to Shuffle, or
  // on a One layout wallpaper to its picture.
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
    if (key) setHistory(list => [...list, { key, seed: value.seed, paint: finish }].slice(-BACK_STEPS))
  }
  function pick(recipe: WallpaperRecipe) {
    remember()
    onChange({ ...value, key: recipe.key })
    if (follows) onPaint(recipe.paint === 'none' ? null : recipe.paint)
  }
  function shuffle() {
    if (!worn) return
    const recent = [...seen.current, ...history].filter(step => step.key === worn.key).map(step => step.seed)
    remember()
    onChange({ ...value, seed: shuffleSeed(value.seed, recent) })
    say(`New layout of ${worn.name}`)
  }
  /** Undo wallpaper: the step before, in the title colour tried with it then. */
  function back() {
    if (!last) return
    see(value.key, value.seed)
    setHistory(history.slice(0, backAt))
    // A tab that hides it opens its own family at once, so focus can land on its picture.
    const lastFamily = familyOf(lastRecipe)
    if (lastFamily && family !== 'all' && lastFamily !== family) setFamily(lastFamily)
    refocus.current = true
    onChange({ ...value, key: last.key, seed: last.seed })
    if (last.key === value.key) say(`Last layout of ${lastRecipe?.name ?? 'it'}`)
    else if (follows) onPaint(last.paint)
  }
  function pickNone() {
    remember()
    onChange({ ...value, key: null })
  }
  const off = value.key === null
  const oneLayout = worn ? ONE_LAYOUT.has(worn.key) : false
  const showsEmotes = family === 'emotes' || worn?.emotes === true
  const mood: WallpaperMood = value.winter ? 'winter' : 'night'
  /** Every change keeps the shade, Still and the rest; Winter is left out when it is Night. */
  const withMood = (next: WallpaperMood): PulseWallpaperPreference => {
    const { winter: _winter, ...rest } = value
    return next === 'winter' ? { ...rest, winter: true } : rest
  }
  useEffect(() => {
    if (window.location.hash !== '#wallpapers') return
    const frame = requestAnimationFrame(() => {
      const el = controls.current
      el?.scrollIntoView({ block: 'start' })
      el?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  const familyName = FILTERS.find(option => option.key === family)?.name ?? 'All'
  const pictureRow = <>
    {/* The picture row (S1, 29 Nov): the pick and its line, Shuffle (with one on) and Undo wallpaper. */}
    <fieldset className="pulse-wallpaper-caption" data-wallpaper-caption disabled={disabled}>
      <legend className="pulse-visually-hidden">{t('Picture')}</legend>
      <p aria-live="polite">{worn
        ? <><b>{worn.name}</b> <span>{worn.description}</span></>
        : <><b>{t('No wallpaper')}</b> <span>{t('The panel sits on Twitch as it is.')}</span></>}</p>
      <div className="pulse-wallpaper-caption-acts">
        {!worn ? null : oneLayout
          ? <span className="pulse-wallpaper-one" title={ONE_LAYOUT_TITLE}>One layout<span className="pulse-visually-hidden">: {ONE_LAYOUT_TITLE}</span></span>
          : <button type="button" ref={shuffleButton} className="pulse-secondary-btn pulse-wallpaper-ghost" title={SMALL_CHANGE.has(worn.key) ? `${SHUFFLE_TITLE} (only small details change on this one)` : SHUFFLE_TITLE} onClick={shuffle}><LibraryIcon name="shuffle" />Shuffle</button>}
        <button type="button" ref={backButton} className="pulse-secondary-btn pulse-wallpaper-ghost" title={backTitle} disabled={!last} onClick={back}><LibraryIcon name="back" />{t('Undo wallpaper')}</button>
      </div>
      <span className="pulse-visually-hidden" aria-live="polite">{said.text ? <span key={said.n}>{said.text}</span> : null}</span>
    </fieldset>
    {/* Mood only for a wallpaper that has one (Emote City board, 10 Dec): Night, or Winter, only ever picked here. */}
    {worn?.winter ? <fieldset className="pulse-wallpaper-shade pulse-wallpaper-frost pulse-wallpaper-mood" disabled={disabled}>
      <span>Mood</span>
      <ChoicePicker<WallpaperMood>
        kind="density"
        groupLabel="Mood"
        options={MOOD_OPTIONS}
        value={mood}
        onChange={next => onChange(withMood(next))}
      />
      <span className="pulse-settings-hint">{mood === 'winter'
        ? 'Its own cold blues, with snow, string lights and your top emote in the lantern of a harbour tower.'
        : 'The night sky, in the title colour you chose.'}</span>
    </fieldset> : null}
  </>
  return <div className="pulse-wallpaper-library" data-supporter-wallpaper={value.key ?? 'off'}>
    <div className="pulse-wallpaper-browse" data-preview={preview ? '' : undefined}>
      <div className="pulse-wallpaper-controls" ref={controls}>
        {lead}
        <FamilyTabs family={family} panel={panel} onFamily={setFamily} />
        <fieldset className="pulse-wallpaper-set" disabled={disabled}>
          <legend className="pulse-visually-hidden">{family === 'all' ? t('All wallpapers') : family === 'emotes' ? t(familyName) : t('{family} wallpapers').replace('{family}', t(familyName))}</legend>
          <div role="tabpanel" id={panel} aria-labelledby={`${panel}-${family}`} className="pulse-wallpaper-grid">
            <NoWallpaperPicture checked={off} onPick={pickNone} />
            {styles.map(recipe => <WallpaperPicture key={recipe.key} recipe={recipe} checked={worn?.key === recipe.key} onPick={pick} />)}
          </div>
        </fieldset>
        {showsEmotes ? <EmoteSource sampleSaysIt={worn?.emotes === true} /> : null}
        {rest ? rest(pictureRow) : pictureRow}
      </div>
      {preview}
    </div>
  </div>
}
