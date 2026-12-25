import { useSyncExternalStore } from 'react'
import {
  CHART_LOOK_KEY,
  DEFAULT_CHART_LOOK,
  getChartLook,
  normalizeChartLook,
  setChartLook,
  type ChartColours,
  type ChartLook,
} from '../shared/storage.ts'
import { CHART_LANE, CHART_LINE, CHART_LINE_FILL, CHART_SIGNAL } from './chartTheme.ts'

/**
 * The chart's look, from Settings → Chart (board chart-looks-2dec, ★Q).
 * Today's look draws nothing extra. Every other look is a stylesheet the chart
 * renders beside its SVG (`chartLookCss`), plus two layers the chart draws
 * itself when asked: the Areas fill and the dim right of the pointer.
 */

/** Each preset's lanes: chat, emotes, viewers (Neon's Color Lab, board ★D). */
export const CHART_PALETTES: Record<Exclude<ChartColours, 'custom'>, ChartLook['custom']> = {
  today: [CHART_SIGNAL.chat, CHART_SIGNAL.emotes, CHART_SIGNAL.viewers],
  cash: ['#00d54b', '#f4f4f7', '#38bdf8'],
  signal: ['#fbbf24', '#34d399', '#60a5fa'],
  colorblind: ['#56b4e9', '#e69f00', '#f0e442'],
  mono: ['#fafafc', '#a1a1b2', '#71718a'],
}

let current = DEFAULT_CHART_LOOK
let confirmed = current
let revision = 0
let saving = false
let listening = false
const listeners = new Set<() => void>()

function publish(next: ChartLook): void {
  current = next
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!listening) {
    listening = true
    const at = revision
    getChartLook().then(next => {
      if (at === revision && !saving) publish(confirmed = next)
    }, () => {})
    // The Settings window saves from its own script; the chart hears it here, as does every other tab.
    globalThis.chrome?.storage?.onChanged?.addListener((changes, area) => {
      if (area !== 'sync' || !(CHART_LOOK_KEY in changes)) return
      confirmed = normalizeChartLook(changes[CHART_LOOK_KEY]!.newValue)
      if (!saving) {
        revision++
        publish(confirmed)
      }
    })
  }
  return () => { listeners.delete(listener) }
}

export function useChartLook(): ChartLook {
  return useSyncExternalStore(subscribe, () => current, () => current)
}

/** Only the latest edit may roll back the preview or ask the viewer to retry.
 * The last saved look can differ from the previous (also unsaved) preview. */
export async function saveChartLook(next: ChartLook): Promise<boolean> {
  const at = ++revision
  saving = true
  publish(next)
  try {
    await setChartLook(next)
    if (at === revision) confirmed = next
    return true
  } catch {
    if (at !== revision) return true
    publish(confirmed)
    return false
  } finally {
    if (at === revision) saving = false
  }
}

const CHART = '.pulse-overview-chart'
const LINES = `${CHART} :is(.pulse-chart-overview-path,.pulse-chart-detail-path)`
/** Dark Twitch only: the light theme keeps its own chart colours (twitchLightTheme.ts). */
const DARK = ':host(:not([data-twitch-theme=light]))'
/** The values today's lanes draw with, and the lane (chat, emotes, viewers) each belongs to. */
const LANE_VALUES: ReadonlyArray<[string, 0 | 1 | 2]> = [
  [CHART_SIGNAL.chat, 0], [CHART_LANE.chatTrend, 0], [CHART_SIGNAL.emotes, 1], [CHART_SIGNAL.viewers, 2], ['#67e8f9', 2],
  [CHART_LINE.chat, 0], [CHART_LINE_FILL.chat, 0], [CHART_LINE.emotes, 1], [CHART_LINE_FILL.emotes, 1], [CHART_LINE.viewers, 2],
]

/** The stylesheet for a look; empty for today's. */
export function chartLookCss(look: ChartLook): string {
  let css = ''
  const lanes = look.colours === 'today' ? null : look.colours === 'custom' ? look.custom : CHART_PALETTES[look.colours]
  if (lanes) {
    // The chart draws with SVG attributes, so a lane is found by its value (CSS beats an attribute).
    for (const [value, lane] of LANE_VALUES) {
      for (const attr of ['fill', 'stroke', 'stop-color']) css += `${DARK} ${CHART} [${attr}="${value}"]{${attr}:${lanes[lane]}}`
      css += `${DARK} .pulse-metric-icon[stroke="${value}"]{stroke:${lanes[lane]}}`
    }
    const [chat, emotes, viewers] = lanes
    css += `${DARK} :is(.pulse-lgk,.pulse-head-num)[data-lane=chat] i{background:${chat}}`
      + `${DARK} :is(.pulse-lgk,.pulse-head-num)[data-lane=emotes] i{background:${emotes}}`
      + `${DARK} :is(.pulse-lgk,.pulse-head-num)[data-lane=viewers] i{background:${viewers}}${DARK} .pulse-rb-kicker{color:${viewers}}`
  }
  if (look.weight !== 'regular') {
    const [line, viewers] = look.weight === 'bold' ? [3.5, 3] : [1.25, 1.25]
    css += `${LINES}{stroke-width:${line}px}${CHART} .sc-viewer-idle-line{stroke-width:${viewers}px}`
  }
  if (look.style === 'bars' || look.style === 'both') {
    // The chart's own minute bars, which today show only while a minute is picked.
    css += `${CHART} [data-chart-signal-group]{opacity:1!important}${CHART} [data-chart-bar-set=value]{opacity:${look.style === 'bars' ? 0.62 : 0.3}}`
    if (look.style === 'bars') css += `${LINES}:is([data-chart-series=chat],[data-chart-series=emotes]),${CHART} [data-chart-live-end]:not([data-chart-live-end=viewers]){opacity:0}`
  }
  if (!look.gameLine) css += `${CHART} [data-active-game-cap]{display:none}`
  if (!look.grid) css += `${CHART} [data-chart-guide]{display:none}`
  return css
}

/** Closes each run of a line down to `bottom`, so it fills as an area. */
export function areaPath(line: string, bottom: number): string {
  let area = ''
  for (const run of line.split('M')) {
    const numbers = run.match(/-?\d*\.?\d+/g)
    if (!numbers || numbers.length < 4) continue
    area += `M${run}L${numbers[numbers.length - 2]} ${bottom}L${numbers[0]} ${bottom}Z`
  }
  return area
}
