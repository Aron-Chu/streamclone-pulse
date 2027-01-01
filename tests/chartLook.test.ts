import { describe, expect, it } from 'vitest'
import { DEFAULT_CHART_LOOK, normalizeChartLook } from '../src/shared/storage.ts'
import { CHART_PALETTES, areaPath, chartLookCss } from '../src/ui/chartLook.ts'

describe('chart look (Settings window → Chart)', () => {
  it('reads anything stored as a look the chart can draw', () => {
    expect(normalizeChartLook(undefined)).toEqual(DEFAULT_CHART_LOOK)
    expect(normalizeChartLook('cash')).toEqual(DEFAULT_CHART_LOOK)
    const look = normalizeChartLook({ colours: 'custom', custom: ['#ABCDEF', 'red', '#123456;}x{'], style: 'heat', weight: 'bold', dim: true, gameLine: 'no', peak: false })
    expect(look.colours).toBe('custom')
    // A colour goes into a stylesheet, so only #rrggbb gets through; anything else keeps today's.
    expect(look.custom).toEqual(['#abcdef', DEFAULT_CHART_LOOK.custom[1], DEFAULT_CHART_LOOK.custom[2]])
    expect(look.style).toBe('lines')
    expect(look.weight).toBe('bold')
    expect(look.dim).toBe(true)
    expect(look.gameLine).toBe(true)
    // Peak number is gone (2 Dec): an old stored value is dropped.
    expect('peak' in look).toBe(false)
    // So is the one-line graph (31 Dec): a browser that chose it gets the three lines back.
    expect(normalizeChartLook({ graph: 'one', lane: 'emotes' })).toEqual(DEFAULT_CHART_LOOK)
  })

  it('draws nothing extra for today’s look', () => {
    expect(chartLookCss(DEFAULT_CHART_LOOK)).toBe('')
  })

  it('recolours each lane on dark Twitch only, chart, icons and legend alike', () => {
    const css = chartLookCss({ ...DEFAULT_CHART_LOOK, colours: 'signal' })
    const [chat, emotes, viewers] = CHART_PALETTES.signal
    const rules = css.split('}').filter(Boolean)
    for (const rule of rules) expect(rule.startsWith(':host(:not([data-twitch-theme=light])) '), rule).toBe(true)
    expect(css).toContain(`.pulse-overview-chart [stroke="#c4b5fd"]{stroke:${chat}`)
    expect(css).toContain(`.pulse-overview-chart [stroke="#a78bfa"]{stroke:${chat}`)
    expect(css).toContain(`.pulse-overview-chart [fill="#34d399"]{fill:${emotes}`)
    expect(css).toContain(`.pulse-overview-chart [stop-color="#22d3ee"]{stop-color:${viewers}`)
    expect(css).toContain(`.pulse-metric-icon[stroke="#a78bfa"]{stroke:${chat}`)
    expect(css).toContain(`.pulse-lgk[data-lane=viewers]>i{background:${viewers}`)
    expect(css).toContain(`.pulse-rb-kicker{color:${viewers}`)
  })

  it('uses the stored custom colours', () => {
    const css = chartLookCss({ ...DEFAULT_CHART_LOOK, colours: 'custom', custom: ['#ff0000', '#00ff00', '#0000ff'] })
    expect(css).toContain('[stroke="#c4b5fd"]{stroke:#ff0000}')
    expect(css).toContain('[fill="#34d399"]{fill:#00ff00}')
    expect(css).toContain('[stroke="#22d3ee"]{stroke:#0000ff}')
  })

  it('sets weight, bars and the marks you switch off', () => {
    expect(chartLookCss({ ...DEFAULT_CHART_LOOK, weight: 'bold' })).toContain('{stroke-width:3px}')
    expect(chartLookCss({ ...DEFAULT_CHART_LOOK, weight: 'thin' })).toContain('{stroke-width:1.25px}')
    const bars = chartLookCss({ ...DEFAULT_CHART_LOOK, style: 'bars' })
    expect(bars).toContain('[data-chart-bar-set=value]{opacity:0.62}')
    expect(bars).toContain(':is([data-chart-series=chat],[data-chart-series=emotes]){opacity:0}')
    const both = chartLookCss({ ...DEFAULT_CHART_LOOK, style: 'both' })
    expect(both).toContain('[data-chart-bar-set=value]{opacity:0.3}')
    expect(both).not.toContain('{opacity:0}')
    // Areas are drawn by the chart itself, not by a stylesheet.
    expect(chartLookCss({ ...DEFAULT_CHART_LOOK, style: 'areas' })).toBe('')
    const off = chartLookCss({ ...DEFAULT_CHART_LOOK, gameLine: false, grid: false })
    expect(off).not.toContain('data-chart-emote-clip')
    expect(off).toContain('[data-active-game-cap]{display:none}')
    expect(off).toContain('[data-chart-guide]{display:none}')
  })

  it('closes each run of a line down to the lane bottom', () => {
    expect(areaPath('M0 10 C2 8 4 6 6 4', 20)).toBe('M0 10 C2 8 4 6 6 4L6 20L0 20Z')
    expect(areaPath('M0 5 L4 3M10 6 L14 2', 9)).toBe('M0 5 L4 3L4 9L0 9ZM10 6 L14 2L14 9L10 9Z')
    expect(areaPath('M1 2', 9)).toBe('')
    expect(areaPath('', 9)).toBe('')
  })
})
