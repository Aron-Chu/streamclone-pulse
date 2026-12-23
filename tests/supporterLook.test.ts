import { describe, expect, it } from 'vitest'
import { lookBanner, lookExtras, lookExtrasOf, lookName, lookStorage, normalizeSupporterLooks, SAMPLE_LOOK, sameExtras, sameLook, starterName, STARTER_LOOKS, SUPPORTER_MOTIONS, motionOf } from '../src/shared/supporterLook.ts'
import { normalizePulseWallpaper } from '../src/shared/storage.ts'

describe('what equipping a look stores', () => {
  const banner = { mode: 'off', intensity: 35, title: 'My panel' } as const

  it('keeps an older wave and sheen when only the backdrop changes, so the chat wave is not rewritten', () => {
    const paint = { wave: 'ripple', sheen: 'glint' } as const
    // A backdrop turned on moves as Afterglow, the default Supporter look.
    expect(lookStorage({ motion: 'shimmer', backdrop: true, intensity: 40 }, paint, banner)).toEqual({
      paint, banner: { mode: 'afterglow', intensity: 40, title: 'My panel' },
    })
  })

  it('keeps the style the person picked, Afterglow or Still, while the backdrop stays on', () => {
    const paint = { wave: 'ripple', sheen: 'glint' } as const
    for (const mode of ['afterglow', 'still'] as const) {
      expect(lookStorage({ motion: 'shimmer', backdrop: true, intensity: 40 }, paint, { ...banner, mode }), mode).toEqual({
        paint, banner: { mode, intensity: 40, title: 'My panel' },
      })
    }
  })

  it('keeps how a backdrop already moves while the motion is unchanged', () => {
    const paint = { wave: 'ripple', sheen: 'none' } as const
    expect(lookStorage({ motion: 'still', backdrop: true, intensity: 50 }, paint, { ...banner, mode: 'afterglow' })).toEqual({
      paint, banner: { mode: 'afterglow', intensity: 50, title: 'My panel' },
    })
  })

  it('writes the chosen motion and moves the backdrop with it once the motion changes', () => {
    expect(lookStorage({ motion: 'still', backdrop: true, intensity: 30 }, { wave: 'ripple', sheen: 'glint' }, { ...banner, mode: 'afterglow' })).toEqual({
      paint: { wave: 'smooth', sheen: 'none' }, banner: { mode: 'still', intensity: 30, title: 'My panel' },
    })
    expect(lookStorage({ motion: 'drift', backdrop: false, intensity: 30 }, { wave: 'smooth', sheen: 'none' }, { ...banner, mode: 'still' })).toEqual({
      paint: { wave: 'aurora', sheen: 'glint' }, banner: { mode: 'off', intensity: 30, title: 'My panel' },
    })
  })
})

describe('a look with a style (round 2: the Style row)', () => {
  const banner = { mode: 'afterglow', intensity: 35, title: 'My panel' } as const

  it('draws the style it names, whatever the motion', () => {
    expect(lookBanner({ motion: 'shimmer', backdrop: true, intensity: 40, style: 'afterglow' }, 'My panel')).toEqual({ mode: 'afterglow', intensity: 40, title: 'My panel' })
    expect(lookBanner({ motion: 'shimmer', backdrop: true, intensity: 40, style: 'still' }, 'My panel')).toEqual({ mode: 'still', intensity: 40, title: 'My panel' })
    // Still motion stills the paint; a named Afterglow keeps moving.
    expect(lookBanner({ motion: 'still', backdrop: true, intensity: 40, style: 'afterglow' }, 'My panel').mode).toBe('afterglow')
    expect(lookBanner({ motion: 'still', backdrop: false, intensity: 40 }, 'My panel').mode).toBe('off')
    // An older look without a style wears Afterglow, and Still motion stills it.
    expect(lookBanner({ motion: 'shimmer', backdrop: true, intensity: 40 }, 'My panel').mode).toBe('afterglow')
    expect(lookBanner({ motion: 'still', backdrop: true, intensity: 40 }, 'My panel').mode).toBe('still')
  })

  it('reads the style back from what is stored', () => {
    const paint = { wave: 'smooth', sheen: 'sweep' } as const
    expect(lookExtras(paint, { ...banner, mode: 'afterglow' })).toEqual({ motion: 'shimmer', backdrop: true, intensity: 35, style: 'afterglow' })
    expect(lookExtras(paint, { ...banner, mode: 'still' }).style).toBe('still')
    expect(lookExtras(paint, { ...banner, mode: 'off' })).toEqual({ motion: 'shimmer', backdrop: false, intensity: 35 })
  })

  it('stores a changed style even when the motion stays', () => {
    const paint = { wave: 'smooth', sheen: 'sweep' } as const
    expect(lookStorage({ motion: 'shimmer', backdrop: true, intensity: 35, style: 'afterglow' }, paint, banner).banner.mode).toBe('afterglow')
    expect(lookStorage({ motion: 'shimmer', backdrop: true, intensity: 35, style: 'still' }, paint, banner).banner.mode).toBe('still')
  })

  it('tells looks apart by style only when both name one', () => {
    const at = (style?: 'afterglow' | 'still') => ({ motion: 'shimmer' as const, backdrop: true, intensity: 35, ...(style ? { style } : {}) })
    expect(sameExtras(at('afterglow'), at('still'))).toBe(false)
    expect(sameExtras(at('afterglow'), at('afterglow'))).toBe(true)
    // An older look without a style matches whatever style is worn.
    expect(sameExtras(at(), at('still'))).toBe(true)
  })

  it('starts the try-on on the card’s look: Afterglow in the default paint', () => {
    expect(SAMPLE_LOOK).toEqual({ finish: null, motion: 'shimmer', backdrop: true, intensity: 35, style: 'afterglow' })
    // Gold leaf stays a starter on the shelf.
    expect(STARTER_LOOKS.map(option => option.name)).toContain('Gold leaf')
  })

  it('names the style a saved look wears, and keeps an older look’s name', () => {
    expect(lookName({ finish: 'halo', motion: 'shimmer', backdrop: true, intensity: 35, style: 'still' })).toBe('Halo · Calm · Still 35%')
    expect(lookName({ finish: 'halo', motion: 'shimmer', backdrop: true, intensity: 35 })).toBe('Halo · Calm · backdrop 35%')
  })

  it('keeps a saved style only with the backdrop on, adds none to an older look, and reads Emote rain and Drift as Afterglow', () => {
    expect(normalizeSupporterLooks([
      { finish: 'glass', motion: 'still', backdrop: true, intensity: 45, style: 'drift' },
      { finish: 'halo', motion: 'still', backdrop: true, intensity: 45, style: 'sparkle' },
      { finish: 'halo', motion: 'drift', backdrop: false, intensity: 45, style: 'rain' },
      { finish: 'etched', motion: 'shimmer', backdrop: true, intensity: 45, style: 'still' },
    ])).toEqual([
      { finish: 'glass', motion: 'still', backdrop: true, intensity: 45, style: 'afterglow' },
      { finish: 'halo', motion: 'still', backdrop: true, intensity: 45 },
      { finish: 'halo', motion: 'drift', backdrop: false, intensity: 45 },
      { finish: 'etched', motion: 'shimmer', backdrop: true, intensity: 45, style: 'still' },
    ])
  })
})

describe('a look carried in a message or a saved choice', () => {
  it('accepts exactly a motion, a backdrop switch and a whole intensity in range', () => {
    expect(lookExtrasOf({ motion: 'still', backdrop: true, intensity: 30 })).toEqual({ motion: 'still', backdrop: true, intensity: 30 })
    expect(lookExtrasOf({ motion: 'drift', backdrop: false, intensity: 70 })).toEqual({ motion: 'drift', backdrop: false, intensity: 70 })
    for (const invalid of [
      null, [], 'still', { motion: 'still', backdrop: true }, { motion: 'still', backdrop: true, intensity: 30, title: 'x' },
      { motion: 'sparkle', backdrop: true, intensity: 30 }, { motion: 'still', backdrop: 'yes', intensity: 30 },
      { motion: 'still', backdrop: true, intensity: 9 }, { motion: 'still', backdrop: true, intensity: 71 },
      { motion: 'still', backdrop: true, intensity: 32.5 }, { motion: 'still', backdrop: true, intensity: '30' },
    ]) expect(lookExtrasOf(invalid), JSON.stringify(invalid)).toBeNull()
  })

  it('accepts a style only as a fourth key, with the backdrop on and a style it knows', () => {
    expect(lookExtrasOf({ motion: 'shimmer', backdrop: true, intensity: 35, style: 'afterglow' })).toEqual({ motion: 'shimmer', backdrop: true, intensity: 35, style: 'afterglow' })
    expect(lookExtrasOf({ motion: 'shimmer', backdrop: true, intensity: 35, style: 'still' })?.style).toBe('still')
    // A message from a build before 8 Dec may still name Drift or Emote rain.
    expect(lookExtrasOf({ motion: 'still', backdrop: true, intensity: 35, style: 'drift' })?.style).toBe('afterglow')
    for (const invalid of [
      { motion: 'shimmer', backdrop: false, intensity: 35, style: 'rain' },
      { motion: 'shimmer', backdrop: true, intensity: 35, style: 'sparkle' },
      { motion: 'shimmer', backdrop: true, intensity: 35, style: 'off' },
      { motion: 'shimmer', backdrop: true, intensity: 35, style: null },
      { motion: 'shimmer', backdrop: true, intensity: 35, style: 'rain', extra: 1 },
    ]) expect(lookExtrasOf(invalid), JSON.stringify(invalid)).toBeNull()
  })
})

describe('saved look names', () => {
  it('names every look differently, so the shelf and its Remove buttons can tell them apart', () => {
    const at = (intensity: number) => ({ finish: 'glass' as const, motion: 'shimmer' as const, backdrop: true, intensity })
    expect(lookName(at(40))).toBe('Glass · Calm · backdrop 40%')
    expect(lookName(at(45))).toBe('Glass · Calm · backdrop 45%')
    expect(lookName({ finish: null, motion: 'drift', backdrop: false, intensity: 35 })).toBe('Default · Lively · no backdrop')
    expect(lookName(STARTER_LOOKS[2].look)).toBe('Bloom')
  })

  it('keeps starters off the saved shelf, since they are always shown', () => {
    const custom = { finish: 'glass', motion: 'still', backdrop: true, intensity: 45 }
    expect(normalizeSupporterLooks([STARTER_LOOKS[0].look, custom, custom])).toEqual([custom])
  })
})

describe('Motion as one row (wallpaper rehaul call 5, 11 Dec)', () => {
  it('names the stored motions Still, Calm and Lively, so nobody\u2019s saved motion changes', () => {
    expect(SUPPORTER_MOTIONS.map(option => [option.id, option.label])).toEqual([['still', 'Still'], ['shimmer', 'Calm'], ['drift', 'Lively']])
    // Every stored wave and sheen still reads as the motion it read as before: only the names changed.
    expect(motionOf({ wave: 'smooth', sheen: 'none' })).toBe('still')
    expect(motionOf({ wave: 'smooth', sheen: 'sweep' })).toBe('shimmer')
    expect(motionOf({ wave: 'aurora', sheen: 'glint' })).toBe('drift')
  })
})

describe('a look holds its wallpaper (wallpaper rehaul call 7, 11 Dec)', () => {
  const sunrise = { key: 'sunrise', seed: 1, scrim: 40 }
  it('gives every starter its wallpaper, Quiet none', () => {
    expect(STARTER_LOOKS.map(option => [option.name, option.look.wallpaper?.key])).toEqual([['Gold leaf', 'sunrise'], ['Signal', 'aurora'], ['Bloom', 'terrazzo'], ['Quiet', null]])
  })

  it('keeps a saved look\u2019s wallpaper, read as storage reads one, and loads an older look without one', () => {
    const own = { finish: 'halo', motion: 'still', backdrop: true, intensity: 45, wallpaper: { key: 'rain', seed: 200, scrim: 12, still: true, frost: 'steady', extra: 1 } }
    const older = { finish: 'glass', motion: 'drift', backdrop: false, intensity: 35 }
    const [first, second] = normalizeSupporterLooks([own, older], normalizePulseWallpaper)
    expect(first.wallpaper).toEqual({ key: 'rain', seed: 97, scrim: 40, still: true, frost: 'steady' })
    expect(second).toEqual(older)
    expect(second.wallpaper).toBeUndefined()
    // Without a reader (the chat badge, the worker) a look stays as it was before: no wallpaper.
    expect(normalizeSupporterLooks([own])[0].wallpaper).toBeUndefined()
  })

  it('tells looks apart by their wallpaper, and lets an older look match any', () => {
    const look = { finish: 'etched' as const, motion: 'drift' as const, backdrop: true, intensity: 40, style: 'afterglow' as const }
    expect(starterName({ ...look, wallpaper: sunrise })).toBe('Gold leaf')
    expect(starterName({ ...look, wallpaper: { ...sunrise, key: 'aurora' } })).toBeUndefined()
    expect(starterName({ ...look, wallpaper: { ...sunrise, scrim: 60 } })).toBeUndefined()
    expect(sameLook(look, { ...look, wallpaper: sunrise })).toBe(true)
    // Two saved looks that differ only in wallpaper are both kept.
    const saved = normalizeSupporterLooks([{ ...look, intensity: 50, wallpaper: sunrise }, { ...look, intensity: 50, wallpaper: { ...sunrise, key: 'rain' } }], normalizePulseWallpaper)
    expect(saved.map(item => item.wallpaper?.key)).toEqual(['sunrise', 'rain'])
  })
})
