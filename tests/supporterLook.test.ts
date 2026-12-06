import { describe, expect, it } from 'vitest'
import { lookBanner, lookExtras, lookExtrasOf, lookName, lookStorage, normalizeSupporterLooks, SAMPLE_LOOK, sameExtras, STARTER_LOOKS } from '../src/shared/supporterLook.ts'

describe('what equipping a look stores', () => {
  const banner = { mode: 'off', intensity: 35, title: 'My panel' } as const

  it('keeps an older wave and sheen when only the backdrop changes, so the chat wave is not rewritten', () => {
    const paint = { wave: 'ripple', sheen: 'glint' } as const
    // A backdrop turned on moves as Afterglow, the default Supporter look.
    expect(lookStorage({ motion: 'shimmer', backdrop: true, intensity: 40 }, paint, banner)).toEqual({
      paint, banner: { mode: 'afterglow', intensity: 40, title: 'My panel' },
    })
  })

  it('keeps a moving style the person picked, Emote rain or Drift, while the backdrop stays on', () => {
    const paint = { wave: 'ripple', sheen: 'glint' } as const
    for (const mode of ['rain', 'drift', 'afterglow'] as const) {
      expect(lookStorage({ motion: 'shimmer', backdrop: true, intensity: 40 }, paint, { ...banner, mode }), mode).toEqual({
        paint, banner: { mode, intensity: 40, title: 'My panel' },
      })
    }
  })

  it('keeps how a backdrop already moves while the motion is unchanged', () => {
    const paint = { wave: 'ripple', sheen: 'none' } as const
    expect(lookStorage({ motion: 'still', backdrop: true, intensity: 50 }, paint, { ...banner, mode: 'rain' })).toEqual({
      paint, banner: { mode: 'rain', intensity: 50, title: 'My panel' },
    })
  })

  it('writes the chosen motion and moves the backdrop with it once the motion changes', () => {
    expect(lookStorage({ motion: 'still', backdrop: true, intensity: 30 }, { wave: 'ripple', sheen: 'glint' }, { ...banner, mode: 'rain' })).toEqual({
      paint: { wave: 'smooth', sheen: 'none' }, banner: { mode: 'still', intensity: 30, title: 'My panel' },
    })
    expect(lookStorage({ motion: 'drift', backdrop: false, intensity: 30 }, { wave: 'smooth', sheen: 'none' }, { ...banner, mode: 'still' })).toEqual({
      paint: { wave: 'aurora', sheen: 'glint' }, banner: { mode: 'off', intensity: 30, title: 'My panel' },
    })
  })
})

describe('a look with a style (round 2: the Style row)', () => {
  const banner = { mode: 'rain', intensity: 35, title: 'My panel' } as const

  it('draws the style it names, whatever the backdrop moved as before', () => {
    expect(lookBanner({ motion: 'shimmer', backdrop: true, intensity: 40, style: 'afterglow' }, 'My panel', 'rain')).toEqual({ mode: 'afterglow', intensity: 40, title: 'My panel' })
    expect(lookBanner({ motion: 'shimmer', backdrop: true, intensity: 40, style: 'rain' }, 'My panel', 'afterglow')).toEqual({ mode: 'rain', intensity: 40, title: 'My panel' })
    expect(lookBanner({ motion: 'drift', backdrop: true, intensity: 40, style: 'drift' }, 'My panel', 'rain')).toEqual({ mode: 'drift', intensity: 40, title: 'My panel' })
    // Still motion holds Drift still, as Quick settings does; it never stills Afterglow or Emote rain.
    expect(lookBanner({ motion: 'still', backdrop: true, intensity: 40, style: 'drift' }, 'My panel', 'rain').mode).toBe('still')
    expect(lookBanner({ motion: 'still', backdrop: true, intensity: 40, style: 'afterglow' }, 'My panel', 'rain').mode).toBe('afterglow')
    expect(lookBanner({ motion: 'still', backdrop: false, intensity: 40 }, 'My panel', 'rain').mode).toBe('off')
  })

  it('reads the style back from what is stored, with Still as Drift', () => {
    const paint = { wave: 'smooth', sheen: 'sweep' } as const
    expect(lookExtras(paint, { ...banner, mode: 'afterglow' })).toEqual({ motion: 'shimmer', backdrop: true, intensity: 35, style: 'afterglow' })
    expect(lookExtras(paint, { ...banner, mode: 'still' }).style).toBe('drift')
    expect(lookExtras(paint, { ...banner, mode: 'off' })).toEqual({ motion: 'shimmer', backdrop: false, intensity: 35 })
  })

  it('stores a changed style even when the motion stays', () => {
    const paint = { wave: 'smooth', sheen: 'sweep' } as const
    expect(lookStorage({ motion: 'shimmer', backdrop: true, intensity: 35, style: 'afterglow' }, paint, banner).banner.mode).toBe('afterglow')
    expect(lookStorage({ motion: 'shimmer', backdrop: true, intensity: 35, style: 'rain' }, paint, banner).banner.mode).toBe('rain')
  })

  it('tells looks apart by style only when both name one', () => {
    const at = (style?: 'afterglow' | 'rain') => ({ motion: 'shimmer' as const, backdrop: true, intensity: 35, ...(style ? { style } : {}) })
    expect(sameExtras(at('afterglow'), at('rain'))).toBe(false)
    expect(sameExtras(at('afterglow'), at('afterglow'))).toBe(true)
    // An older look without a style matches whatever style is worn.
    expect(sameExtras(at(), at('rain'))).toBe(true)
  })

  it('starts the try-on on the card’s look: Afterglow in the default paint', () => {
    expect(SAMPLE_LOOK).toEqual({ finish: null, motion: 'shimmer', backdrop: true, intensity: 35, style: 'afterglow' })
    // Gold leaf stays a starter on the shelf.
    expect(STARTER_LOOKS.map(option => option.name)).toContain('Gold leaf')
  })

  it('names the style a saved look wears, and keeps an older look’s name', () => {
    expect(lookName({ finish: 'halo', motion: 'shimmer', backdrop: true, intensity: 35, style: 'rain' })).toBe('Halo · Shimmer · Emote rain 35%')
    expect(lookName({ finish: 'halo', motion: 'shimmer', backdrop: true, intensity: 35 })).toBe('Halo · Shimmer · backdrop 35%')
  })

  it('keeps a saved style only with the backdrop on, and adds none to an older look', () => {
    expect(normalizeSupporterLooks([
      { finish: 'glass', motion: 'still', backdrop: true, intensity: 45, style: 'drift' },
      { finish: 'halo', motion: 'still', backdrop: true, intensity: 45, style: 'sparkle' },
      { finish: 'halo', motion: 'drift', backdrop: false, intensity: 45, style: 'rain' },
    ])).toEqual([
      { finish: 'glass', motion: 'still', backdrop: true, intensity: 45, style: 'drift' },
      { finish: 'halo', motion: 'still', backdrop: true, intensity: 45 },
      { finish: 'halo', motion: 'drift', backdrop: false, intensity: 45 },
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
    expect(lookExtrasOf({ motion: 'still', backdrop: true, intensity: 35, style: 'drift' })?.style).toBe('drift')
    for (const invalid of [
      { motion: 'shimmer', backdrop: false, intensity: 35, style: 'rain' },
      { motion: 'shimmer', backdrop: true, intensity: 35, style: 'still' },
      { motion: 'shimmer', backdrop: true, intensity: 35, style: 'off' },
      { motion: 'shimmer', backdrop: true, intensity: 35, style: null },
      { motion: 'shimmer', backdrop: true, intensity: 35, style: 'rain', extra: 1 },
    ]) expect(lookExtrasOf(invalid), JSON.stringify(invalid)).toBeNull()
  })
})

describe('saved look names', () => {
  it('names every look differently, so the shelf and its Remove buttons can tell them apart', () => {
    const at = (intensity: number) => ({ finish: 'glass' as const, motion: 'shimmer' as const, backdrop: true, intensity })
    expect(lookName(at(40))).toBe('Glass · Shimmer · backdrop 40%')
    expect(lookName(at(45))).toBe('Glass · Shimmer · backdrop 45%')
    expect(lookName({ finish: null, motion: 'drift', backdrop: false, intensity: 35 })).toBe('Default · Drift · no backdrop')
    expect(lookName(STARTER_LOOKS[2].look)).toBe('Bloom')
  })

  it('keeps starters off the saved shelf, since they are always shown', () => {
    const custom = { finish: 'glass', motion: 'still', backdrop: true, intensity: 45 }
    expect(normalizeSupporterLooks([STARTER_LOOKS[0].look, custom, custom])).toEqual([custom])
  })
})
