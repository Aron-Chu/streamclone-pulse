import { describe, expect, it } from 'vitest'
import { DEFAULT_PULSE_WALLPAPER, PULSE_WALLPAPER_TRIAL_MS, normalizePulseLastStreamEmotes, normalizePulseWallpaper, normalizePulseWallpaperTrial } from '../src/shared/storage.ts'
import { wallpaperApi } from '../src/supporter/wallpaper/index.ts'
import { WP } from '../src/supporter/wallpaper/engine.ts'
import { chatLevel } from '../src/supporter/wallpaper/motion.ts'

describe('panel wallpaper setting', () => {
  it('keeps a known shape, and holds pattern and card shade in range', () => {
    expect(normalizePulseWallpaper(undefined)).toEqual(DEFAULT_PULSE_WALLPAPER)
    expect(normalizePulseWallpaper({ key: 'aurora', seed: 12.4, scrim: 80 })).toEqual({ key: 'aurora', seed: 12, scrim: 80 })
    expect(DEFAULT_PULSE_WALLPAPER.scrim).toBe(40)
    expect(normalizePulseWallpaper({ key: 'aurora', seed: 0, scrim: 10 })).toEqual({ key: 'aurora', seed: 1, scrim: 40 })
    expect(normalizePulseWallpaper({ key: 'aurora', seed: 500, scrim: 100 })).toEqual({ key: 'aurora', seed: 97, scrim: 95 })
    expect(normalizePulseWallpaper({ key: 'aurora', seed: Number.NaN, scrim: '80' })).toEqual({ key: 'aurora', seed: 1, scrim: 40 })
    // The card shade is a floor from 40; values stored under the old 70-95 range still read as they were.
    for (const scrim of [40, 55, 70, 78, 95]) expect(normalizePulseWallpaper({ key: 'aurora', scrim }).scrim).toBe(scrim)
    for (const key of ['', 'A', 'x', '__proto__', 'a'.repeat(17), 'night sky', 42]) expect(normalizePulseWallpaper({ key }).key).toBeNull()
    // Still (a Moving wallpaper's still frame) is kept only when set; Moving is left out.
    expect(normalizePulseWallpaper({ key: 'rain', still: true })).toEqual({ key: 'rain', seed: 1, scrim: 40, still: true })
    expect(normalizePulseWallpaper({ key: 'rain', still: 'yes' })).toEqual({ key: 'rain', seed: 1, scrim: 40 })
    // Winter (Emote City's mood) likewise: kept only when picked, Night left out.
    expect(normalizePulseWallpaper({ key: 'ecity', winter: true })).toEqual({ key: 'ecity', seed: 1, scrim: 40, winter: true })
    expect(normalizePulseWallpaper({ key: 'ecity', winter: 'december' })).toEqual({ key: 'ecity', seed: 1, scrim: 40 })
  })

  it("keeps the last stream's emotes only with a channel, a date and pictures on trusted emote CDNs", () => {
    const kekw = { name: 'KEKW', url: 'https://static-cdn.jtvnw.net/emoticons/v2/emotesv2_kekw/default/dark/2.0', n: 9 }
    expect(normalizePulseLastStreamEmotes({ channel: 'Streamer', at: 5, emotes: [kekw] })).toEqual({ channel: 'streamer', at: 5, emotes: [kekw] })
    // A picture anywhere else is dropped; with none left, nothing is kept.
    expect(normalizePulseLastStreamEmotes({ channel: 'streamer', at: 5, emotes: [{ ...kekw, url: 'https://example.com/a.png' }] })).toBeNull()
    expect(normalizePulseLastStreamEmotes({ channel: 'streamer', at: 5, emotes: [{ ...kekw, n: -1 }, { name: '', url: kekw.url }] })?.emotes).toEqual([{ ...kekw, n: 1 }])
    expect(normalizePulseLastStreamEmotes({ channel: 'no spaces', at: 5, emotes: [kekw] })).toBeNull()
    expect(normalizePulseLastStreamEmotes({ channel: 'streamer', emotes: [kekw] })).toBeNull()
    expect(normalizePulseLastStreamEmotes({ channel: 'streamer', at: 5, emotes: Array(12).fill(kekw) })?.emotes).toHaveLength(8)
    expect(normalizePulseLastStreamEmotes(undefined)).toBeNull()
  })

  it('keeps a wallpaper tried from Settings only while its hour lasts, in a paint the extension has', () => {
    const now = 1_000_000
    const until = now + 10_000
    expect(normalizePulseWallpaperTrial({ key: 'aurora', seed: 3, scrim: 80, paint: 'halo', until }, now)).toEqual({ key: 'aurora', seed: 3, scrim: 80, paint: 'halo', until })
    expect(normalizePulseWallpaperTrial({ key: 'aurora', paint: 'gold', until }, now)?.paint).toBe('none')
    // Ended, never ending, or with no wallpaper: nothing is tried.
    expect(normalizePulseWallpaperTrial({ key: 'aurora', until: now }, now)).toBeNull()
    expect(normalizePulseWallpaperTrial({ key: 'aurora', until: now + PULSE_WALLPAPER_TRIAL_MS + 5_001 }, now)).toBeNull()
    // A clock set back a few seconds since the write keeps a fresh trial.
    expect(normalizePulseWallpaperTrial({ key: 'aurora', until: now + PULSE_WALLPAPER_TRIAL_MS + 2_000 }, now)?.key).toBe('aurora')
    expect(normalizePulseWallpaperTrial({ key: 'aurora' }, now)).toBeNull()
    expect(normalizePulseWallpaperTrial({ key: null, until }, now)).toBeNull()
    expect(normalizePulseWallpaperTrial(undefined, now)).toBeNull()
  })
})

describe('wallpaper engine', () => {
  it('lists five shelves, Moving first, each wallpaper on one of them, in a paint the extension has', () => {
    const shelves = wallpaperApi.shelves().map(shelf => shelf.key)
    expect(shelves).toEqual(['moving', 'night', 'chat', 'retro', 'art'])
    expect(wallpaperApi.shelves().map(shelf => shelf.name)).toEqual(['Moving', 'Night sky', 'Emotes', 'Pixel & retro', 'Art & patterns'])
    const recipes = wallpaperApi.recipes()
    expect(new Set(recipes.map(recipe => recipe.key)).size).toBe(recipes.length)
    for (const recipe of recipes) {
      expect(shelves).toContain(recipe.shelf)
      expect(['none', 'glass', 'etched', 'halo']).toContain(recipe.paint)
      // Storage keeps only keys of this shape.
      expect(recipe.key).toMatch(/^[a-z]{2,16}$/)
    }
    expect(recipes.filter(recipe => recipe.emotes).map(recipe => recipe.key)).toEqual(['emoterain', 'enight', 'eharbour', 'ereel', 'ecity'])
    const keys = (shelf: string) => recipes.filter(recipe => recipe.shelf === shelf).map(recipe => recipe.key)
    expect(keys('moving')).toEqual(['emoterain', 'rain', 'snow'])
    // Emote City (Pixel & retro) moves with chat too, and alone has chat and Winter.
    expect(recipes.filter(recipe => recipe.moving).map(recipe => recipe.key)).toEqual([...keys('moving'), 'ecity'])
    expect(recipes.filter(recipe => recipe.chat || recipe.winter).map(recipe => [recipe.key, recipe.chat, recipe.winter])).toEqual([['ecity', true, true]])
    expect(keys('night')).toEqual(['aurora', 'moon', 'planet', 'milky', 'meteors'])
    expect(keys('chat')).toEqual(['enight', 'eharbour', 'ereel'])
    // The 22 Dec refresh retired seven, leaving 24.
    expect(recipes).toHaveLength(24)
    // No spaced capitals or eyebrow names anywhere.
    for (const recipe of recipes) expect(recipe.name).not.toMatch(/^[A-Z ]{4,}$/)
  })

  it('maps each retired wallpaper to the nearest kept one on its shelf, so a saved choice keeps drawing', () => {
    const shelf = (key: string) => wallpaperApi.recipes().find(recipe => recipe.key === key)?.shelf
    const retired = {
      nebula: 'aurora', night: 'milky', constellations: 'meteors', trails: 'meteors', gazer: 'milky',
      epattern: 'enight', sticker: 'enight', beads: 'enight', popart: 'ereel',
      emoon: 'ereel', econst: 'eharbour',
      meteorspike: 'meteors', eclipse: 'moon', lava: 'dither', memphis: 'terrazzo', ink: 'topo', mesh: 'topo', silk: 'topo',
    }
    for (const [old, kept] of Object.entries(retired)) {
      expect(wallpaperApi.canonical(old)).toBe(kept)
      // Each lands on a kept wallpaper (lava's retro plasma goes to Dither sunset, the art four to Topographic).
      expect(shelf(kept)).toBeDefined()
      // Saved keys pass storage's shape check, so they reach the engine.
      expect(normalizePulseWallpaper({ key: old }).key).toBe(old)
    }
    for (const key of ['aurora', 'moon', 'emoterain', 'sunrise']) expect(wallpaperApi.canonical(key)).toBe(key)
    for (const key of [null, undefined, '', 'constructor', 'gone']) expect(wallpaperApi.canonical(key)).toBeNull()
    // A retired key draws (here: a canvas with no size draws nothing, but it is not refused as unknown).
    const sized = { clientWidth: 0, clientHeight: 0 } as HTMLCanvasElement
    expect(wallpaperApi.paint(sized, 'sticker', 'none', 1)).toBe(false)
  })

  it("gives each emote picture its own use count, found by its address when a picture failed to load", () => {
    const kekw = { url: 'https://static-cdn.jtvnw.net/emoticons/v2/kekw/default/dark/2.0', n: 9 }
    const pog = { url: 'https://cdn.7tv.app/emote/pogu/2x.webp', n: 4 }
    // A loaded picture carries its address (loadSprite sets it); this file runs without a DOM, so plain objects stand in.
    const face = { dataset: { src: pog.url } } as unknown as HTMLCanvasElement
    wallpaperApi.setSprites([face], [kekw, pog])
    expect(WP.counts).toEqual([4])
    // Pictures with no address (stand-ins) take the counts in order when every one loaded.
    const plain = [{ dataset: {} }, { dataset: {} }] as unknown as HTMLCanvasElement[]
    wallpaperApi.setSprites(plain, [kekw, pog])
    expect(WP.counts).toEqual([9, 4])
    wallpaperApi.setSprites([])
    expect(WP.counts).toEqual([])
  })

  it("reads the panel's chat as a level: chat/min against the average of the last ten finished minutes", () => {
    const minutes = [10, 10, 10, 20].map(chatCount => ({ chatCount, finalized: true }))
    // The last finished minute (20) against the average (12.5), until chat/min now is known.
    expect(chatLevel(minutes)).toBe(1.6)
    expect(chatLevel(minutes, 5)).toBe(0.4)
    // A minute still running or missing never counts; only the last ten do.
    expect(chatLevel([...minutes, { chatCount: 500, finalized: false }, { chatCount: 0, finalized: true, missing: true }])).toBe(1.6)
    expect(chatLevel([...Array(20).fill({ chatCount: 1000, finalized: true }), ...Array(10).fill({ chatCount: 10, finalized: true })])).toBe(1)
    // No minutes yet: quiet.
    expect(chatLevel(undefined, 30)).toBe(0)
  })

  it('never starts motion for a still wallpaper or an unknown one', () => {
    const canvas = { clientWidth: 0, clientHeight: 0 } as HTMLCanvasElement
    expect(wallpaperApi.motion(canvas, 'aurora')).toBeNull()
    expect(wallpaperApi.motion(canvas, 'gone')).toBeNull()
  })

  it('draws nothing for an unknown wallpaper or paint, or a canvas with no size', () => {
    const canvas = { clientWidth: 0, clientHeight: 0 } as HTMLCanvasElement
    expect(wallpaperApi.paint(canvas, 'constructor', 'none', 1)).toBe(false)
    expect(wallpaperApi.paint(canvas, 'aurora', 'gold' as never, 1)).toBe(false)
    expect(wallpaperApi.paint(canvas, 'aurora', 'none', 1)).toBe(false)
  })
})
