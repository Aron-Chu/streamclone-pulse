/**
 * The row under the hub's numbers (L1, picked 30 Dec): which site is which
 * colour, each site's part of the bar being read, and what the line is. A site
 * is a switch, and one always stays on. The line's own switch stands with the
 * graph's other controls (sides 2, picked 1 Jan).
 */
import { useSyncExternalStore } from 'react'
import type { SpHoverStore } from '@streampulse/pulse-charts/spchart'
import { formatHubCardInt, hubCardClock, hubCardClockRange } from '../../../lib/hubBucketCardModel'
import type { HubActivitySpModel } from './hubActivitySpModel'
import { HUB_LINE_NAMES, kickPart, sampleMean, type HubBarKey, type HubGap, type HubLineKey, type HubSites } from './hubStack'

export interface HubActivityKeyProps {
  twitch: HubActivitySpModel
  kick: HubActivitySpModel | null
  sites: HubSites
  onSites: (next: HubSites) => void
  bars: HubBarKey
  line: HubLineKey
  hover: SpHoverStore
  /** The locked bar's or range's samples. */
  held: { from: number; to: number } | null
  gap: HubGap | null
  /** When Kick's first count is, if the graph starts earlier. */
  since: number | null
  onGap: (gap: HubGap) => void
}

const noHit = () => null
const day = (ms: number) => new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' })
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()

export function kickGapWords(gap: HubGap, nowMs = Date.now()): string {
  if (!sameDay(gap.startMs, gap.endMs - 1)) return `Kick gap, ${day(gap.startMs)} to ${day(gap.endMs)}`
  return `Kick gap, ${sameDay(gap.startMs, nowMs) ? '' : `${day(gap.startMs)}, `}${hubCardClockRange(gap.startMs, gap.endMs)}`
}

export function HubActivityKey({ twitch, kick, sites, onSites, bars, line, hover, held, gap, since, onGap }: HubActivityKeyProps) {
  const hit = useSyncExternalStore(hover.subscribe, hover.get, noHit)
  const from = hit?.bar?.fromIndex ?? held?.from ?? twitch.latest?.index ?? 0
  const to = hit?.bar?.toIndex ?? held?.to ?? from + 1
  const t = sampleMean(twitch.data[bars], bars === 'viewers' ? [] : twitch.data.coverage, from, to)
  const alone = !sites.twitch || !Number.isFinite(t)
  const part = kick && !alone ? kickPart(kick, kick.data[bars], twitch.data.coverage, from, to) : null
  const k = part ? part.value : kick && alone ? sampleMean(kick.data[bars], kick.data.coverage, from, to) : Number.NaN
  const both = t + k > 0 ? t + k : null
  const pct = (v: number) => (both ? `${Math.round((v / both) * 100)}%` : '')
  const site = (key: 'twitch' | 'kick', name: string, value: number) => {
    const on = sites[key]
    const last = on && !sites[key === 'twitch' ? 'kick' : 'twitch']
    return (
      <button type="button" className={`hk-site ${key}`} aria-pressed={on} data-trace={key === 'kick' && bars !== 'viewers' ? '' : undefined} title={last ? `${name} is the only site shown` : `${on ? 'Hide' : 'Show'} ${name}`} aria-disabled={last || undefined}
        onClick={() => { if (!last) onSites({ ...sites, [key]: !on }) }}>
        <i aria-hidden="true" />
        <span>{name}</span>
        {Number.isFinite(value) ? <b>{key === 'kick' && part?.partial ? '≥' : ''}{formatHubCardInt(value)}</b> : <em>{key === 'kick' && bars === 'viewers' ? 'viewers not counted' : 'not counted'}</em>}
        {Number.isFinite(value) && both ? <small>{pct(value)}</small> : null}
      </button>
    )
  }
  return (
    <div className="hub-key">
      {kick ? (
        <div className="hk-sites" role="group" aria-label="Sites on the graph">
          {site('twitch', 'Twitch', t)}
          {site('kick', 'Kick', k)}
          {gap ? <button type="button" className="hk-gap" data-hub-kick-gap="" title="Go to the time Kick was not counted" onClick={() => onGap(gap)}>{kickGapWords(gap)}</button>
            : since != null ? <span className="hk-since">Kick counted from {sameDay(since, Date.now()) ? hubCardClock(since) : day(since)}</span> : null}
        </div>
      ) : null}
      {line !== 'off' ? <span className="hk-ln" data-line={line}><i aria-hidden="true" />{HUB_LINE_NAMES[line]}</span> : null}
    </div>
  )
}

/** Which line runs over the bars. */
export function HubActivityLine({ line, lines, onLine }: { line: HubLineKey; lines: readonly HubLineKey[]; onLine: (next: HubLineKey) => void }) {
  return (
    <div className="seg hk-seg" role="group" aria-label="Line over the bars">
      {lines.map((key) => (
        <button key={key} type="button" aria-pressed={line === key} data-line={key} onClick={() => onLine(key)}>{HUB_LINE_NAMES[key]}</button>
      ))}
    </div>
  )
}
