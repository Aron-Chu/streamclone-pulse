import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHART_THEME } from '../src/ui/chartTheme.ts'
import { REST_LINE_OPACITY } from '../src/ui/PulseOverviewChart.tsx'
import { panelComponentCss } from '../src/ui/panelComponentStyles.ts'
import { shadowStyles, theme } from '../src/ui/theme.ts'

/**
 * Without a wallpaper the panel is one neutral black for everyone (Aron's pick, 27 Dec). It went grey unnoticed because
 * pictures and tests only looked at Solid cards while Glass had colours of its own, and a second set for readers with
 * Windows transparency off; then violet, because its greys leaned blue. These limits hold the one look that is left.
 */
type Rgb = [number, number, number]
const rgb = (hex: string): Rgb => {
  const full = hex.length === 4 ? [...hex.slice(1)].map(c => c + c).join('') : hex.slice(1)
  return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16)) as Rgb
}
const luminance = (color: Rgb) => {
  const [r, g, b] = color.map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}
const over = (top: Rgb, alpha: number, under: Rgb) => top.map((v, i) => v * alpha + under[i]! * (1 - alpha)) as Rgb

const css = shadowStyles.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector!.trim(), body: body! }))
const declared = (body: string, property: string) => body.match(new RegExp(`(?:^|[;\\s])${property}: ([^;]+)`))?.[1]
const hexes = (value: string) => value.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) ?? []

const PANEL = '.pulse-personal-panel:not([data-glass])'
const panelRule = rules.find(rule => rule.selector === PANEL)!
const card = rules.find(rule => rule.selector.startsWith('.pulse-personal-panel .pulse-workspace :is(.pulse-section-card'))!
const banner = rules.find(rule => rule.selector === '.pulse-personal-panel .pulse-workspace .pulse-personal-banner')!
const away = [...panelComponentCss().replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, selector]) => selector!.trim() === ':host(:not([data-twitch-theme="light"])) .pulse-awaycard')![2]!
/** What the reader sees for one of the theme's greys on the plain panel: its lift there, or its own hex. */
const text = (value: string) => {
  const [, name, hex] = value.match(/var\((--pulse-ink-[0-9a-f]+), (#[0-9a-f]{6})\)/)!
  return rgb(declared(panelRule.body, name!) ?? hex!)
}
const ground = rgb(hexes(declared(panelRule.body, 'background')!)[0]!)
const surface = rgb(hexes(declared(card.body, 'background')!)[0]!)

/** Twitch's own chat column: the panel stays darker than the page around it. */
const TWITCH = rgb('#18181b')

describe('a moment card over a white stream', () => {
  const frames = readFileSync('src/content/momentFrames.ts', 'utf8')
  const fade = frames.match(/;mask-image:linear-gradient\(#000 calc\(100% - (\d+)px\),rgb\(0 0 0\/([\d.]+)\) calc\(100% - (\d+)px\),transparent\)/)!
  const [solid, share, words] = fade.slice(1).map(Number) as [number, number, number]
  /** How much of the picture still shows, `up` px above its bottom edge. */
  const shown = (up: number) => up <= words ? share * up / words : Math.min(1, share + (1 - share) * (up - words) / (solid - words))
  const color = (part: string) => rgb(frames.match(new RegExp(`\\.pmf-stage\\[data-top\\][^{\\n]*\\.${part}\\{color:(#[0-9a-f]{6})`))![1]!)

  // With a game line the header's words reach 43 px up the picture; the game's own line reaches 24.
  it.each([['pulse-sel-kicker', 43], ['pulse-about', 43]] as const)('%s keeps 4.5:1', (part, up) => {
    expect(contrast(color(part), over([255, 255, 255], shown(up), rgb('#1c1c1e')))).toBeGreaterThanOrEqual(4.5)
  })
})

describe('panel contrast', () => {
  it('has one plain look, black for everyone; only Stream light, a choice in Settings, changes it', () => {
    expect(css).not.toMatch(/\[data-glass="(?!wallpaper")/)
    const copies = rules.filter(rule => rule.selector.includes(PANEL) && rule !== panelRule)
    for (const { selector } of copies) expect(selector).toMatch(/^:host\(\[data-look="light"\]\)/)
    expect(ground).toEqual([0, 0, 0])
    // A see-through card takes its shade from what is behind it, so nothing here could hold it.
    expect(declared(panelRule.body, 'background')).toMatch(/^#[0-9a-f]{6} !important$/)
    expect(declared(card.body, 'background')).toMatch(/^#[0-9a-f]{6} !important$/)
    expect(declared(card.body, 'box-shadow')).toBeUndefined()
  })

  it('the ground is darker than the cards, and both sit well under the page around them', () => {
    expect(luminance(ground)).toBeLessThan(luminance(surface))
    expect(Math.max(...surface)).toBeLessThanOrEqual(0x15)
    expect(luminance(surface)).toBeLessThan(luminance(TWITCH))
  })

  it('every card and the nameplate share one fill, with no outline', () => {
    expect(hexes(declared(banner.body, 'background')!)[0]).toBe(hexes(declared(card.body, 'background')!)[0])
    expect(declared(card.body, 'border')).toBe('0 !important')
    expect(declared(banner.body, 'border')).toBeUndefined()
    // The away card lies on Twitch's own chat, not on the panel's black: lighter glass and a shadow set it apart, never an outline.
    expect(declared(away, 'border-color')).toBeUndefined()
    expect(declared(away, 'box-shadow')).toContain('rgb(0 0 0 / .45)')
    expect(contrast(rgb('#28282b'), TWITCH)).toBeGreaterThan(1.15)
  })

  it('small text reads well over 7:1 on the cards', () => {
    expect(contrast(text(theme.textMuted), surface)).toBeGreaterThan(8)
    expect(contrast(text(theme.textSecondary), surface)).toBeGreaterThan(10)
  })

  it('the greys are neutral: no blue or violet cast on the ground, cards, edge, text or tones', () => {
    const greys = [
      ...hexes(panelRule.body), ...hexes(card.body), ...hexes(banner.body),
      ...[theme.bgCanvas, theme.panelElevated, theme.textMuted, theme.textSecondary].flatMap(hexes),
    ]
    expect(greys.length).toBeGreaterThan(8)
    for (const grey of greys) {
      const [r, g, b] = rgb(grey)
      expect(b - Math.min(r, g), grey).toBeLessThanOrEqual(2)
    }
  })

  it('the resting chat and emote lines are at least 3:1 on the graph', () => {
    const graph = rgb(CHART_THEME.background.match(/#[0-9a-f]{6}/i)![0])
    for (const line of [CHART_THEME.chat.line, CHART_THEME.emote.color]) {
      expect(contrast(over(rgb(line), REST_LINE_OPACITY, graph), graph)).toBeGreaterThanOrEqual(3)
    }
  })
})
