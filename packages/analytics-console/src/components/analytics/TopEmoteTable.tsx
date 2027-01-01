import type { CSSProperties } from 'react'
import { sameEmoteKey } from '@streampulse/pulse-core'
import type { AnalyticsTopEmote } from '../../apiTypes.ts'
import { emoteProviderField, emoteShareLabel, type SessionLayout } from '../../utils/sessionLayout.ts'
import { parseEmoteKey } from '../../emoteUtils.ts'
import { useEdgeFade } from '../../hooks/useSessionColumnFill.ts'
import { count, getEmoteImageUrl } from '../../utils/consoleFormat.ts'
import { ConsoleEmoteImg } from './ConsoleEmoteImg.tsx'
import { EmoteProviderBadge } from './ConsoleBits.tsx'
import { emoteChartColorForKey, emoteChipSelectionStyle } from './chartTheme.ts'

const GRID = 'grid grid-cols-[minmax(0,1fr)_4.5rem_3.5rem] gap-2'
/** v2: emote, provider mark, uses, share of the stream's emote uses. */
const GRID_V2 = 'grid grid-cols-[minmax(0,1fr)_4.25rem_3.25rem_3rem] gap-2'
const PROVIDER_NAMES = { twitch: 'Twitch', seventv: '7TV', bttv: 'BTTV', ffz: 'FFZ', other: 'Other' } as const

/** The key in `keys` that names this emote: the same key, else the same emote under another key form (sameEmoteKey). */
function keyIn(keys: Iterable<string>, key: string): boolean {
  for (const k of keys) if (k === key || sameEmoteKey(k, key)) return true
  return false
}
function plottedKeyFor(plottedKeys: readonly string[], key: string): string | undefined {
  return plottedKeys.find(k => k === key) ?? plottedKeys.find(k => sameEmoteKey(k, key))
}

export function TopEmoteTable({
  emotes,
  selected,
  plottedKeys,
  onSelect,
  embedded = false,
  layout = 'shipped',
  shareTotal,
}: {
  emotes: AnalyticsTopEmote[]
  /** User toggled selection (may be empty while auto-plot fills chart). */
  selected: Set<string>
  /** Keys currently drawn on the chart, in stable plot order (matches chart line colors). */
  plottedKeys: string[]
  onSelect: (key: string) => void
  embedded?: boolean
  /**
   * The session layout v2: rows match the chart's keys as the plot strip does (sameEmoteKey, not only the exact
   * key), and carry the emote map's provider mark and their share of the stream's emote uses.
   */
  layout?: SessionLayout
  /** v2: the stream's emote uses (the Emote uses tile), so a share is of all of them, not of the listed rows. */
  shareTotal?: number
}) {
  const v2 = layout === 'v2'
  const fadeRef = useEdgeFade<HTMLDivElement>()
  const plottedSet = new Set(plottedKeys)
  if (!emotes.length) {
    return (
      <div
        className={`grid min-h-44 place-items-center text-center ${
          embedded ? 'px-3 py-4' : 'rounded border border-white/10 bg-white/[0.035]'
        }`}
      >
        <div>
          <div className="text-sm font-semibold text-zinc-300">No emotes counted</div>
          <div className="mt-1 text-xs text-zinc-400">
            Collected chat has not matched known emotes yet.
          </div>
        </div>
      </div>
    )
  }
  const listed = v2 ? emotes.reduce((sum, emote) => sum + (emote.count > 0 ? emote.count : 0), 0) : 0
  const total = v2 ? Math.max(listed, shareTotal != null && shareTotal > 0 ? shareTotal : 0) : 0
  const grid = v2 ? GRID_V2 : GRID
  const rows = emotes.slice(0, 20).map((emote) => {
    const imageUrl = getEmoteImageUrl(emote)
    const isSelected = v2 ? keyIn(selected, emote.key) : selected.has(emote.key)
    const plotKey = v2 ? plottedKeyFor(plottedKeys, emote.key) : (plottedSet.has(emote.key) ? emote.key : undefined)
    const isPlotted = plotKey != null
    const plotColor = isPlotted ? emoteChartColorForKey(plotKey, plottedKeys) : undefined
    const chipStyle = emoteChipSelectionStyle(plotColor, { selected: isSelected, plotted: isPlotted })
    const provider = emote.provider || parseEmoteKey(emote.key).provider
    return (
      <button
        key={emote.key}
        type="button"
        onClick={() => onSelect(emote.key)}
        // d3-v2 session-original: a row is a toggle; pressed = plotted on the chart.
        aria-pressed={isPlotted}
        data-emote-row
        className={`${grid} min-h-11 w-full items-center border-b border-white/5 px-2 py-1.5 text-left text-xs last:border-b-0 transition hover:bg-white/[0.06]`}
        style={{
          '--c': plotColor,
          backgroundColor: chipStyle.backgroundColor,
          color: chipStyle.color,
          boxShadow: isPlotted && plotColor ? `inset 0 0 0 1px ${chipStyle.borderColor}` : undefined,
        } as CSSProperties}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded bg-black/30 p-0.5">
            <ConsoleEmoteImg
              src={imageUrl}
              name={emote.name}
              className="max-h-full max-w-full object-contain"
              fallbackClassName="inline-flex h-4 w-4 items-center justify-center rounded bg-white/10 text-xs font-black text-zinc-400"
            />
          </span>
          <span className="truncate font-semibold" title={emote.name}>
            {emote.name}
          </span>
        </span>
        {v2 ? (
          <span className="ssl-prov" data-field={emoteProviderField(provider)} data-emote-provider>
            <i aria-hidden="true" />
            {PROVIDER_NAMES[emoteProviderField(provider)]}
          </span>
        ) : <span className="flex shrink-0 items-center">
          {provider && provider !== 'unknown' ? (
            <EmoteProviderBadge provider={provider} />
          ) : (
            <span className="text-xs text-zinc-400">—</span>
          )}
        </span>}
        <span className="shrink-0 text-right font-mono text-xs font-semibold tabular-nums text-zinc-400">
          {count(emote.count)}
        </span>
        {v2 ? (
          <span className="ssl-share" data-emote-share style={{ '--ssl-share': `${total > 0 ? Math.min(100, (emote.count / total) * 100) : 0}%` } as CSSProperties}>
            <span className="sr-only">, </span>{emoteShareLabel(emote.count, total) ?? '—'}<span className="sr-only"> of emote uses</span>
          </span>
        ) : null}
      </button>
    )
  })
  const header = (
    <div className={`${grid} border-b border-white/10 px-2 py-1.5 text-xs font-semibold text-zinc-400`} data-emote-table-header>
      <span>Emote</span>
      <span>Provider</span>
      <span className="text-right">Uses</span>
      {v2 ? <span className="text-right">Share</span> : null}
    </div>
  )
  if (!embedded) {
    return (
      <div className="overflow-hidden rounded border border-white/10 bg-white/[0.035]">
        {header}
        {rows}
      </div>
    )
  }
  // Embedded in the session tabs: a tip, then a header that stays put while
  // the rows scroll under it. From 1280 px the list fills its tab (CSS).
  return (
    <div className="ssp-et-w" data-emote-table>
      <p className="m-0 px-2 pb-1 pt-2 text-xs font-semibold text-zinc-400">Select an emote to plot it on the chart</p>
      <div className="ssp-et sc-console-scroll">
        {header}
        <div ref={fadeRef} className="ssp-et-b sc-console-scroll" data-emote-table-body>
          {rows}
        </div>
      </div>
    </div>
  )
}
