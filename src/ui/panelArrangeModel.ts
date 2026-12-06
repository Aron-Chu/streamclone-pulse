import type { PanelIsland, PanelLayout } from '../shared/storage.ts'

/**
 * W1 hold to move: the live panel's islands and the layout changes edit mode
 * makes. Pure, so both the content script (the class names) and
 * content/panel-arrange.js (everything) can use it.
 */

/** Each live island, by the class its element already carries, top first as the panel draws them by default. */
export const ISLAND_CLASS: Record<PanelIsland, string> = {
  now: 'pulse-now-island',
  chart: 'pulse-chart-island',
  moments: 'pulse-moments-island',
  clips: 'pulse-clips-section',
  streams: 'pulse-past-island',
}

export const ISLAND_NAME: Record<PanelIsland, string> = {
  now: 'Right now',
  chart: 'Stream activity',
  moments: 'Top moments',
  clips: 'Top clips',
  streams: 'Past streams',
}

/** What each island shows, for the Add sheet. */
export const ISLAND_ABOUT: Record<PanelIsland, string> = {
  now: 'Viewers, chat and emotes this minute. Point at the chart and they follow.',
  chart: 'The chart, the games line and the minute card. Always on the panel, since moments open here.',
  moments: 'The biggest spikes so far. Click one to open it on the chart.',
  clips: 'Clips from this stream.',
  streams: 'Earlier streams on this channel.',
}

/** Stream activity holds the panel together, so it stays. */
export const canRemove = (id: PanelIsland): boolean => id !== 'chart'

/** The islands the viewer sees, top first: kept, and drawn right now (`present`). */
export function shownIslands(layout: PanelLayout, present: ReadonlySet<PanelIsland>): PanelIsland[] {
  return layout.order.filter(id => !layout.removed.includes(id) && present.has(id))
}

/**
 * Puts the shown islands in a new order. Islands the viewer doesn't see right
 * now (removed, or with nothing to show) keep their places in between.
 */
export function withShownOrder(layout: PanelLayout, shown: readonly PanelIsland[], next: readonly PanelIsland[]): PanelLayout {
  const queue = [...next]
  return { ...layout, order: layout.order.map(id => (shown.includes(id) ? queue.shift()! : id)) }
}

/** Moves one shown island to place `to` (0 is the top) among the shown ones. */
export function moveIsland(layout: PanelLayout, present: ReadonlySet<PanelIsland>, id: PanelIsland, to: number): PanelLayout {
  const shown = shownIslands(layout, present)
  const from = shown.indexOf(id)
  if (from < 0) return layout
  const next = shown.filter(other => other !== id)
  next.splice(Math.max(0, Math.min(to, next.length)), 0, id)
  return withShownOrder(layout, shown, next)
}

/** Takes an island off the panel. It keeps its place, so Undo puts it back where it was. */
export function removeIsland(layout: PanelLayout, id: PanelIsland): PanelLayout {
  return canRemove(id) && !layout.removed.includes(id) ? { ...layout, removed: [...layout.removed, id] } : layout
}

/** Undo: back in the place it had. */
export function restoreIsland(layout: PanelLayout, id: PanelIsland): PanelLayout {
  return { ...layout, removed: layout.removed.filter(other => other !== id) }
}

/** Add: back on the panel, just below Right now (or on top when Right now is off too). */
export function addIsland(layout: PanelLayout, id: PanelIsland): PanelLayout {
  const removed = layout.removed.filter(other => other !== id)
  const order = layout.order.filter(other => other !== id)
  const at = id !== 'now' && !removed.includes('now') ? order.indexOf('now') + 1 : 0
  order.splice(at, 0, id)
  return { order, removed }
}
