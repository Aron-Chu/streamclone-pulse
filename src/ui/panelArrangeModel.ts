import type { PanelIsland, PanelLayout } from '../shared/storage.ts'

/**
 * W1 hold to move: the live panel's islands and the layout changes edit mode
 * makes. Pure, so both the content script (the class names) and
 * content/panel-arrange.js (everything) can use it.
 */

/** Each live island, by the class its element already carries, top first as the panel draws them by default. */
export const ISLAND_CLASS: Record<PanelIsland, string> = {
  follows: 'pulse-follows-island',
  now: 'pulse-now-island',
  chart: 'pulse-chart-island',
  moments: 'pulse-moments-island',
  clips: 'pulse-clips-section',
  streams: 'pulse-past-island',
  usual: 'pulse-usual-island',
  range: 'pulse-range-island',
  last: 'pulse-last-island',
  rising: 'pulse-rising-island',
  calendar: 'pulse-calendar-island',
}

export const ISLAND_NAME: Record<PanelIsland, string> = {
  follows: 'Following',
  now: 'Right now',
  chart: 'Stream activity',
  moments: 'Top moments',
  clips: 'Top clips',
  streams: 'Past streams',
  usual: 'Versus usual',
  range: 'Chat range',
  last: 'Will it last?',
  rising: 'Rising emotes',
  calendar: 'Stream calendar',
}

/** What each island shows, for the Add sheet. */
export const ISLAND_ABOUT: Record<PanelIsland, string> = {
  follows: 'Who you follow on Twitch and who is live now. Your list stays in this browser. We look up chat for up to 5 live channels.',
  now: 'Viewers, chat and emotes this minute. Point at the chart and they follow.',
  chart: 'The chart, the games line and the minute card. Always on the panel, since moments open here.',
  moments: 'The biggest spikes so far. Click one to open it on the chart.',
  clips: 'Clips from this stream.',
  streams: 'Earlier streams on this channel.',
  usual: "Viewers and chat against this channel's usual, from its past streams.",
  range: 'Where this minute of chat ranks in the last hour, or the whole stream once the chart loads it.',
  last: 'Your battery against how long this channel usually streams. Offered on battery power; the reading stays on this computer.',
  rising: 'The emotes chat just started using, by change over 5 minutes.',
  calendar: 'When this channel streamed in the last 30 days, and when it is likely back.',
}

/** The line under each card in the Add sheet (Aron's pick A, 30 Dec); ISLAND_ABOUT says the rest on hover. */
export const ISLAND_BRIEF: Record<PanelIsland, string> = {
  follows: 'Who you follow, and who is live',
  now: 'Viewers, chat and emotes this minute',
  chart: '',
  moments: 'The biggest spikes so far',
  clips: 'Clips from this stream',
  streams: 'Earlier streams on this channel',
  usual: 'This stream against earlier ones',
  range: 'How busy each minute has been',
  last: 'Your battery against a usual stream',
  rising: 'What chat is starting to use',
  calendar: 'When they usually go live',
}

/** The Add sheet's filters, in the order it shows them. */
export const ISLAND_KINDS = ['Numbers', 'Chat', 'Emotes', 'Streams'] as const
export const ISLAND_KIND: Record<PanelIsland, typeof ISLAND_KINDS[number]> = {
  follows: 'Streams',
  now: 'Numbers',
  chart: 'Numbers',
  moments: 'Chat',
  clips: 'Streams',
  streams: 'Streams',
  usual: 'Numbers',
  range: 'Chat',
  last: 'Numbers',
  rising: 'Emotes',
  calendar: 'Streams',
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

/**
 * Add (★2B): back on the panel just below Stream activity, so the chart never moves down and
 * the islands already placed keep their places. Following and Right now go back on top.
 */
export function addIsland(layout: PanelLayout, id: PanelIsland): PanelLayout {
  const removed = layout.removed.filter(other => other !== id)
  const order = layout.order.filter(other => other !== id)
  order.splice(id === 'follows' || id === 'now' ? 0 : order.indexOf('chart') + 1, 0, id)
  return { order, removed }
}
