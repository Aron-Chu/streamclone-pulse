import { describe, expect, it } from 'vitest'
import type { HubActivityPoint } from '../src/lib/publicHub'
import {
  dayCellLevel,
  dayGridAt,
  dayGridCellAt,
  dayGridDuration,
  dayGridGapRun,
  dayRowSpan,
  dayRowUnit,
  emoteDayGrid,
  emoteMapData,
  emoteMapId,
  emoteTintFromPixels,
  emoteTintRamp,
  type DayGrid,
} from '../src/ui/components/hub/v5/hubV5EmoteMapModel'

const MIN = 60_000
const T0 = Date.UTC(2026, 9, 29, 12, 0)
const POG = { name: 'Pog', provider: 'twitch' }
const ID = { id: emoteMapId(POG) }

/** n closed intervals of bm minutes and the open edge; KEKW in every list, Pog where `pog` says. */
function points(n: number, bm: number, pog: Record<number, number> = {}): HubActivityPoint[] {
  return Array.from({ length: n + 1 }, (_, i) => ({
    t: T0 + i * bm * MIN,
    bucketComplete: i < n,
    emotes: 1000,
    topEmotes: [{ name: 'KEKW', provider: 'seventv', count: 100 }, ...(pog[i] ? [{ ...POG, count: pog[i]! }] : [])],
  })) as unknown as HubActivityPoint[]
}

function grid(pts: HubActivityPoint[], bm: number, win: Parameters<typeof emoteDayGrid>[3] = 'all'): DayGrid {
  return emoteDayGrid(pts, emoteMapData(pts, bm)!, ID, win)
}

/** Each cell's pieces cover its own length of time, however the rows fall on the local clock. */
function piecesCoverTime(g: DayGrid) {
  for (const c of g.cells) {
    const covered = c.pieces.reduce((s, p) => {
      const row = g.rows[p.r]!
      const len = g.unit === 'month' || g.unit === 'half' ? { half: 30 * MIN, month: 31 * 1440 * MIN }[g.unit] : row.end - row.start
      return s + (p.x1 - p.x0) * len
    }, 0)
    expect(Math.round(covered / MIN)).toBe(g.slot / MIN)
  }
}

describe('dayRowUnit: a handful of rows, never hundreds', () => {
  it('steps from 30-minute rows to months as the window grows', () => {
    expect([30, 60, 61, 420, 421, 1560, 1561, 12240, 12241, 64800, 64801].map(dayRowUnit))
      .toEqual(['half', 'half', 'hour', 'hour', 'six', 'six', 'day', 'day', 'week', 'week', 'month'])
  })
})

describe('emoteDayGrid (1C)', () => {
  it('lays a 24 h answer out in 6-hour rows on the local clock, a cell per interval', () => {
    const g = grid(points(239, 6, { 100: 60, 233: 24 }), 6)
    expect(g.unit).toBe('six')
    expect(g.unitWords).toBe('6 hours')
    expect(g.cells).toHaveLength(239)
    expect([g.start, g.end, g.slot]).toEqual([T0, T0 + 239 * 6 * MIN, 6 * MIN])
    // rows touch end to end, the first holds the start and the last the end
    g.rows.slice(1).forEach((r, i) => expect(r.start).toBe(g.rows[i]!.end))
    expect(g.rows[0]!.start).toBeLessThanOrEqual(g.start)
    expect(g.rows.at(-1)!.end).toBeGreaterThanOrEqual(g.end)
    expect(g.rows.map((r) => r.label).every(Boolean)).toBe(true)
    piecesCoverTime(g)
    expect(g.cells[100]).toMatchObject({ kind: 'used', count: 60 })
    expect(g.cells[233]).toMatchObject({ kind: 'used', count: 24 })
    expect(g.cells.filter((c) => c.kind === 'tick')).toHaveLength(237)
    expect([g.peak, g.top, g.total]).toEqual([100, 60, 84])
    expect([g.recordedMinutes, g.refilledMinutes]).toEqual([1434, 0])
    expect(g.marks).toEqual({ used: true, refill: false, tick: true, quiet: false, gap: false })
    expect(g.ticks.map((t) => t.label)).toEqual(['+0 h', '+2 h', '+4 h', '+6 h'])
  })

  it('tells a refill, a quiet 0, chat with no list and time not recorded apart', () => {
    const pts = points(239, 6, { 100: 60 })
    pts[100] = { ...pts[100]!, refilled: true }
    pts[50] = { ...pts[50]!, topEmotes: [], chat: 40, emotes: 0 } as HubActivityPoint
    pts[51] = { ...pts[51]!, topEmotes: [], chat: 40, emotes: 12 } as HubActivityPoint
    pts[52] = { ...pts[52]!, topEmotes: [], chat: 40, hasChatRollup: false } as HubActivityPoint
    pts[53] = { ...pts[53]!, topEmotes: [], chat: 40, gapKind: 'outage' } as HubActivityPoint
    pts[54] = { ...pts[54]!, topEmotes: [] }
    const g = grid(pts, 6)
    expect(g.cells.slice(50, 55).map((c) => [c.kind, c.noList ?? false])).toEqual([
      ['quiet', false], ['tick', true], ['gap', false], ['gap', false], ['gap', false],
    ])
    expect(g.cells[100]).toMatchObject({ kind: 'refill', count: 60 })
    expect([g.recordedMinutes, g.refilledMinutes]).toEqual([(239 - 4) * 6, 6])
    expect(g.marks).toEqual({ used: false, refill: true, tick: true, quiet: true, gap: true })
    expect(dayGridGapRun(g)).toEqual({ from: T0 + 52 * 6 * MIN, to: T0 + 55 * 6 * MIN, i: 52 })
    expect(dayGridGapRun(g, 4)).toBeNull()
  })

  it('cuts a chip to its last whole intervals; an hour is two 30-minute rows from its own start', () => {
    const g = grid(points(239, 6, { 233: 24 }), 6, 60)
    expect(g.cells).toHaveLength(10)
    expect(g.unit).toBe('half')
    expect(g.rows.map((r) => [r.start, r.end])).toEqual([[g.start, g.start + 30 * MIN], [g.start + 30 * MIN, g.end]])
    expect(g.ticks.map((t) => t.x)).toEqual([0, 1 / 3, 2 / 3, 1])
    expect(g.peak).toBe(233 - 229)
    piecesCoverTime(g)
  })

  it('splits a cell across the rows it crosses, and finds the cell under a point', () => {
    // a week of 3-hour intervals in day rows: a 3 h cell never sits past its own day's end
    const g = grid(points(56, 180, { 30: 9 }), 180)
    expect(g.unit).toBe('day')
    piecesCoverTime(g)
    for (const c of g.cells) for (const p of c.pieces) expect(p.x1).toBeLessThanOrEqual(1)
    // the cell under the middle of each cell's first piece is that cell
    g.cells.forEach((c, i) => {
      const p = c.pieces[0]!
      expect(dayGridCellAt(g, p.r, (p.x0 + p.x1) / 2)).toBe(i)
    })
    expect(dayGridCellAt(g, -1, 0.5)).toBe(-1)
    expect(dayGridCellAt(g, g.rows.length, 0.5)).toBe(-1)
    // the track runs only inside the window: the first row from the start, the last up to the end
    const [a0] = dayRowSpan(g, 0)
    expect(a0).toBeCloseTo((g.start - g.rows[0]!.start) / (g.rows[0]!.end - g.rows[0]!.start), 6)
    expect(dayRowSpan(g, 99)).toEqual([0, 0])
    expect(dayGridAt(g, g.end)).toMatchObject({ r: g.rows.length - 1 })
    expect(dayGridAt(g, g.rows[0]!.start - 1)).toBeNull()
  })
})

describe('the lock’s words and steps', () => {
  it('floors a time so it never reads more than was there', () => {
    expect([-5, 40, 59, 60, 1434, 2879, 2880, 9900].map(dayGridDuration)).toEqual(['0 min', '40 min', '59 min', '1 h', '23 h', '47 h', '2 d', '6 d 21 h'])
  })

  it('puts a count on one of 8 steps against the busiest, brighter for more', () => {
    expect(dayCellLevel(0, 10)).toBe(0)
    expect(dayCellLevel(5, 0)).toBe(0)
    expect(dayCellLevel(1, 1000)).toBe(1)
    expect(dayCellLevel(24, 60)).toBe(5)
    expect(dayCellLevel(60, 60)).toBe(8)
    expect(dayCellLevel(90, 60)).toBe(8)
  })
})

describe('the emote’s tint', () => {
  const fill = (rgba: [number, number, number, number], n = 64) => Array.from({ length: n }, () => rgba).flat()

  it('reads a colourful picture’s hue, and nothing from a grey or see-through one', () => {
    const red = emoteTintFromPixels(fill([220, 40, 40, 255]))!
    expect(red.hue).toBeGreaterThanOrEqual(20)
    expect(red.hue).toBeLessThanOrEqual(35)
    expect(red.chroma).toBeGreaterThan(0.15)
    const blue = emoteTintFromPixels(fill([40, 90, 230, 255]))!
    expect(blue.hue).toBeGreaterThan(240)
    expect(blue.hue).toBeLessThan(275)
    expect(emoteTintFromPixels(fill([128, 128, 128, 255]))).toBeNull()
    expect(emoteTintFromPixels(fill([220, 40, 40, 0]))).toBeNull()
    // a few colourful pixels outweigh a grey outline
    const mixed = emoteTintFromPixels([...fill([90, 90, 90, 255], 48), ...fill([40, 200, 60, 255], 16)])!
    expect(mixed.hue).toBeGreaterThan(120)
    expect(mixed.hue).toBeLessThan(160)
  })

  it('holds the ramp’s lightness and chroma in a band, whatever the picture', () => {
    expect(emoteTintRamp({ hue: 29, chroma: 0.25 })).toEqual({ lo: 'oklch(0.36 0.070 29)', hi: 'oklch(0.82 0.140 29)' })
    expect(emoteTintRamp({ hue: 200, chroma: 0.05 })).toEqual({ lo: 'oklch(0.36 0.045 200)', hi: 'oklch(0.82 0.090 200)' })
  })
})
