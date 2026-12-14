import { t } from './uiText.ts'
import { useMemo, type ReactNode } from 'react'
import type { ExtensionRollup } from '../shared/messages.ts'
import { extensionRollupViewerCount } from './extensionChartAdapter.ts'

const COMPACT_NUMBER = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
})
const STANDARD_NUMBER = new Intl.NumberFormat('en-US', {
  notation: 'standard',
  maximumFractionDigits: 1,
})

export function formatNumber(value: number): string {
  return (value >= 10_000 ? COMPACT_NUMBER : STANDARD_NUMBER).format(value)
}

/**
 * The chart's line switches (Chat / Emotes / Viewers), each key drawn like its
 * mark, the viewer range beside the Viewers key, and the chart's top at the
 * right. A key that is off hides its line; at least one stays on.
 */
export function ChartLineSwitches({
  hidden,
  onToggle,
  showViewers,
  rollups,
  scaleTop,
  overlayLegend,
}: {
  hidden: ReadonlySet<string>
  onToggle: (key: string) => void
  showViewers: boolean
  rollups: readonly ExtensionRollup[]
  scaleTop: number | null
  overlayLegend?: ReactNode
}) {
  const viewerRange = useMemo(() => {
    if (!showViewers) return null
    let lo = Infinity
    let hi = -Infinity
    for (const rollup of rollups) {
      const count = extensionRollupViewerCount(rollup)
      if (count == null || !Number.isFinite(count)) continue
      if (count < lo) lo = count
      if (count > hi) hi = count
    }
    if (!Number.isFinite(lo)) return null
    return lo === hi ? formatNumber(hi) : `${formatNumber(lo)}–${formatNumber(hi)}`
  }, [rollups, showViewers])
  const keys = (showViewers ? ['chat', 'emotes', 'viewers'] : ['chat', 'emotes']) as Array<'chat' | 'emotes' | 'viewers'>
  const names = { chat: 'Chat', emotes: 'Emotes', viewers: 'Viewers' }
  return (
    <>
      <div className="pulse-lg" data-chart-legend="true">
        <div className="pulse-lg-k" role="group" aria-label={t('Lines on the chart')}>
          {keys.map(key => {
            const on = !hidden.has(key)
            const last = on && keys.filter(k => !hidden.has(k)).length === 1
            return (
              <span key={key} className="pulse-lg-item">
                <button
                  type="button"
                  className="pulse-lgk"
                  data-lane={key}
                  data-chart-action="true"
                  aria-pressed={on}
                  aria-disabled={last ? true : undefined}
                  title={last ? 'One line stays on' : on ? `Hide ${names[key].toLowerCase()}` : `Show ${names[key].toLowerCase()}`}
                  onClick={() => { if (!last) onToggle(key) }}
                >
                  <i aria-hidden="true" />
                  {t(names[key])}
                </button>
              </span>
            )
          })}
          {/* Its own item, so a tight row drops the range and keeps the Viewers switch. */}
          {showViewers && viewerRange && !hidden.has('viewers') ? <span className="pulse-lg-r">{viewerRange}</span> : null}
        </div>
        {scaleTop != null && !hidden.has('chat') ? (
          <span className="pulse-lg-top" title="Chart scale in messages per minute">{formatNumber(scaleTop)} / min</span>
        ) : null}
      </div>
      {/* Plotted emotes get their own row: the switches' row clips, and these must never drop out. */}
      {overlayLegend ? <div className="pulse-ch-overlay-legend">{overlayLegend}</div> : null}
    </>
  )
}
