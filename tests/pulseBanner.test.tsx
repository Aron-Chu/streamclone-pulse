import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DEFAULT_PULSE_BANNER, normalizePulseBanner } from '../src/shared/storage.ts'
import { PulseBannerBackdrop } from '../src/ui/PulseBanner.tsx'
import { StreamPulseTitleBlock } from '../src/ui/StreamPulseTitleBlock.tsx'
import { shadowStyles } from '../src/ui/theme.ts'

describe('personal Pulse banner', () => {
  it('starts new and unsaved installs on Afterglow, and keeps every saved style', () => {
    expect(DEFAULT_PULSE_BANNER.mode).toBe('afterglow')
    expect(normalizePulseBanner(undefined).mode).toBe('afterglow')
    for (const mode of ['off', 'still', 'rain', 'drift', 'afterglow'] as const) expect(normalizePulseBanner({ mode }).mode).toBe(mode)
  })
  it('normalizes missing, corrupt and out-of-range stored preferences', () => {
    expect(normalizePulseBanner(null)).toEqual(DEFAULT_PULSE_BANNER)
    expect(normalizePulseBanner({ mode: 'invalid', intensity: NaN, title: 23 })).toEqual(DEFAULT_PULSE_BANNER)
    expect(normalizePulseBanner({ mode: 'rain', intensity: 200, title: '  My Pulse  ' })).toEqual({ mode: 'rain', intensity: 70, title: 'My Pulse' })
    expect(normalizePulseBanner({ intensity: -5, title: 'x'.repeat(100) })).toMatchObject({ intensity: 10, title: 'x'.repeat(40) })
  })
  it('off renders no marks or image requests; the backdrop stays bounded and fetches nothing', () => {
    const off = renderToStaticMarkup(<PulseBannerBackdrop value={{ ...DEFAULT_PULSE_BANNER, mode: 'off' }} perks />)
    expect(off).not.toContain('<img')
    expect(off).not.toContain('<svg')
    const rain = renderToStaticMarkup(<PulseBannerBackdrop value={{ ...DEFAULT_PULSE_BANNER, mode: 'rain' }} perks />)
    expect(rain).not.toContain('<img')
    expect(rain.match(/<svg/g)).toHaveLength(6)
    // Original inline marks: nothing in the markup points at another origin.
    expect(rain).not.toMatch(/https?:|src=|href=|2x_static/)
    // The backdrop's styles, reduced motion included, ship in the shared shadow stylesheet.
    expect(rain).not.toContain('<style')
    expect(shadowStyles).toMatch(/prefers-reduced-motion: reduce\) \{ \.pulse-banner-art:is\(\[data-mode="rain"\], \[data-mode="drift"\]\) svg \{ animation: none/)
  })
  it('draws the backdrop, still or drifting, only for verified Supporter perks', () => {
    for (const mode of ['rain', 'drift', 'still'] as const) {
      // A lapsed or non-Supporter profile may still hold an older saved choice.
      const locked = renderToStaticMarkup(<PulseBannerBackdrop value={{ ...DEFAULT_PULSE_BANNER, mode }} perks={false} />)
      expect(locked, mode).toContain('data-mode="off"')
      expect(locked, mode).not.toContain('<img')
      expect(locked, mode).not.toContain('<svg')
      const supporter = renderToStaticMarkup(<PulseBannerBackdrop value={{ ...DEFAULT_PULSE_BANNER, mode }} perks finish="etched" />)
      expect(supporter, mode).toContain(`data-mode="${mode}"`)
      expect(supporter, mode).toContain('data-finish="etched"')
      expect(supporter, mode).not.toContain('<img')
      expect(supporter.match(/<svg/g), mode).toHaveLength(6)
    }
  })
  it('draws Afterglow as one canvas of light, and nothing without verified perks', () => {
    const value = { ...DEFAULT_PULSE_BANNER, mode: 'afterglow' as const }
    const locked = renderToStaticMarkup(<PulseBannerBackdrop value={value} perks={false} />)
    expect(locked).toContain('data-mode="off"')
    expect(locked).not.toContain('<canvas')
    const supporter = renderToStaticMarkup(<PulseBannerBackdrop value={value} perks finish="halo" />)
    expect(supporter).toContain('data-mode="afterglow"')
    expect(supporter.match(/<canvas/g)).toHaveLength(1)
    expect(supporter).not.toContain('<svg')
    expect(supporter).not.toMatch(/https?:|src=|href=/)
  })
  it('renders personal titles as text, never markup', () => {
    const html = renderToStaticMarkup(<StreamPulseTitleBlock title={'<script>hello</script>'} statusLabel="Live chart" />)
    expect(html).toContain('&lt;script&gt;hello&lt;/script&gt;')
    expect(html).not.toContain('<script>')
  })
})
