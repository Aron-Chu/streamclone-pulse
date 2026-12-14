import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DEFAULT_PULSE_BANNER, normalizePulseBanner } from '../src/shared/storage.ts'
import { PulseBannerBackdrop } from '../src/ui/PulseBanner.tsx'
import { StreamPulseTitleBlock } from '../src/ui/StreamPulseTitleBlock.tsx'
import { shadowStyles } from '../src/ui/theme.ts'

describe('personal Pulse banner', () => {
  it('starts new and unsaved installs on Afterglow, keeps every saved style, and reads the retired ones as Afterglow', () => {
    expect(DEFAULT_PULSE_BANNER.mode).toBe('afterglow')
    expect(normalizePulseBanner(undefined).mode).toBe('afterglow')
    for (const mode of ['off', 'still', 'afterglow'] as const) expect(normalizePulseBanner({ mode }).mode).toBe(mode)
    // Emote rain's drawn faces and Drift's marks went on 8 Dec (H1).
    for (const mode of ['rain', 'drift']) expect(normalizePulseBanner({ mode }).mode).toBe('afterglow')
  })
  it('normalizes missing, corrupt and out-of-range stored preferences', () => {
    expect(normalizePulseBanner(null)).toEqual(DEFAULT_PULSE_BANNER)
    expect(normalizePulseBanner({ mode: 'invalid', intensity: NaN, title: 23 })).toEqual(DEFAULT_PULSE_BANNER)
    expect(normalizePulseBanner({ mode: 'still', intensity: 200, title: '  My Pulse  ' })).toEqual({ mode: 'still', intensity: 70, title: 'My Pulse' })
    expect(normalizePulseBanner({ intensity: -5, title: 'x'.repeat(100) })).toMatchObject({ intensity: 10, title: 'x'.repeat(40) })
  })
  it('off renders nothing and requests no image; no drawn faces or marks are left', () => {
    const off = renderToStaticMarkup(<PulseBannerBackdrop value={{ ...DEFAULT_PULSE_BANNER, mode: 'off' }} perks />)
    expect(off).not.toContain('<img')
    expect(off).not.toContain('<svg')
    expect(off).not.toContain('<canvas')
    // The backdrop's styles ship in the shared shadow stylesheet, with no rules left for the retired faces and marks.
    expect(off).not.toContain('<style')
    expect(shadowStyles).not.toMatch(/pulse-face|pulse-banner-rain|data-mode="(rain|drift)"/)
  })
  it('draws Still as the Afterglow line held still, only for verified Supporter perks', () => {
    const value = { ...DEFAULT_PULSE_BANNER, mode: 'still' as const }
    // A lapsed or non-Supporter profile may still hold an older saved choice.
    const locked = renderToStaticMarkup(<PulseBannerBackdrop value={value} perks={false} />)
    expect(locked).toContain('data-mode="off"')
    expect(locked).not.toContain('<canvas')
    const supporter = renderToStaticMarkup(<PulseBannerBackdrop value={value} perks finish="etched" />)
    expect(supporter).toContain('data-mode="still"')
    expect(supporter).toContain('data-finish="etched"')
    expect(supporter.match(/<canvas/g)).toHaveLength(1)
    expect(supporter).not.toMatch(/<svg|<img|https?:|src=|href=/)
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
