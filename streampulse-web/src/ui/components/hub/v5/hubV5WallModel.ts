/**
 * The wall of live streams behind the Hub's search (sides 2, 1 Jan 2027; board artifacts/hub-lively-board-20270101).
 * Pure functions: which live Twitch channels hang on it, in which place. Order is chat now, the same count Busiest now
 * ranks by, after the six that section opens on, so a stream is not shown twice on one screen. Kick sends no live
 * pictures, so none of its channels are here.
 */
import type { HubLiveChannel } from '../../../../lib/publicHub'
import { channelHref, channelsByViewers, hubChatBasis, rankBusiest } from './hubV5Model'

/** Columns and pictures in each, the same on the server and in the browser; CSS hides the last columns on narrower screens. */
export const WALL_COLUMNS = 7
export const WALL_ROWS = 8
export const WALL_SLOTS = WALL_COLUMNS * WALL_ROWS
/** Busiest now opens on these; the wall starts after them. */
const SHOWN_BELOW = 6
/** A game's second stream waits this many places, its third twice that, so one game never fills a corner. */
const GAME_GAP = 7
/** Every category's streams look different here, so it is not spread out. */
const MIXED = 'Just Chatting'

export interface WallStream {
  login: string
  name: string
  href: string
}

const LOGIN = /^[a-z0-9_]{1,25}$/

/** Live Twitch channels for the wall, best first. `skip` is the channel Live wire already leads with. */
export function wallPool(live: readonly HubLiveChannel[], windowKey: string | undefined, skip?: string | null): WallStream[] {
  const twitch = live.filter((c) => c.platform !== 'kick' && LOGIN.test(c.login.toLowerCase()))
  const ranked = rankBusiest(twitch, twitch.length, hubChatBasis(twitch, windowKey)).rows
  // while the counts are down hardly any channel is ranked: the most watched stand in
  const rows = ranked.length >= SHOWN_BELOW + WALL_COLUMNS
    ? ranked.map((r) => ({ login: r.login, name: r.displayName, game: r.category, href: r.href }))
    : channelsByViewers(twitch).map((c) => ({ login: c.login, name: c.displayName || c.login, game: c.category || '', href: channelHref(c) }))
  const after = rows.slice(rows.length >= SHOWN_BELOW + WALL_COLUMNS ? SHOWN_BELOW : 0)
  const seen = new Map<string, number>()
  return after
    .filter((r) => r.login.toLowerCase() !== skip)
    .map((r, index) => {
      const n = (seen.get(r.game) ?? 0) + 1
      seen.set(r.game, n)
      return { stream: { login: r.login.toLowerCase(), name: r.name, href: r.href }, at: index + (r.game === MIXED ? 0 : (n - 1) * GAME_GAP) }
    })
    .sort((a, b) => a.at - b.at)
    .map((r) => r.stream)
}

/** The wall's places, left to right then down: the pool in order, round again when it is short. Empty with too few to fill a row. */
export function wallSlots(pool: readonly WallStream[]): WallStream[] {
  if (pool.length < WALL_COLUMNS) return []
  return Array.from({ length: WALL_SLOTS }, (_, i) => pool[i % pool.length]!)
}

/**
 * The same wall after a new answer: a stream that is still live keeps its place, and only the places of those that
 * ended get new ones, so nothing jumps about while it is on screen. The same array when nothing ended.
 */
export function wallKeep(slots: readonly WallStream[], pool: readonly WallStream[], live: ReadonlySet<string>): WallStream[] {
  if (!slots.length) return wallSlots(pool)
  if (slots.every((s) => live.has(s.login))) return slots as WallStream[]
  const used = new Set(slots.map((s) => s.login))
  const spare = pool.filter((s) => !used.has(s.login))
  const swapped = new Map<string, WallStream>()
  const next = slots.map((s) => {
    if (live.has(s.login)) return s
    const to = swapped.get(s.login) ?? spare.shift()
    if (!to) return null
    swapped.set(s.login, to)
    return to
  })
  // too few left to fill the gaps: hang it again from the start
  return next.every((s): s is WallStream => s != null) ? next : wallSlots(pool)
}

/** One column's streams, top to bottom. */
export const wallColumn = (slots: readonly WallStream[], column: number): (WallStream | undefined)[] =>
  Array.from({ length: WALL_ROWS }, (_, row) => slots[row * WALL_COLUMNS + column])
