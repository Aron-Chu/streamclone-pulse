import { describe, expect, it } from 'vitest'
import type { AnalyticsMinuteRollup } from '../apiTypes.ts'
import { buildMomentRibbon, ribbonChatByMinute, ribbonPosition } from './momentRibbon.ts'

const START = '2026-09-08T18:00:00Z'
const at = (minute: number) => new Date(Date.parse(START) + minute * 60_000).toISOString()
const rollup = (minute: number, chatCount?: number, missing?: boolean): AnalyticsMinuteRollup =>
  ({ minuteTs: at(minute), chatCount, missing })

describe('ribbonChatByMinute', () => {
  it('reads measured minutes only, never a missing minute as zero', () => {
    const chat = ribbonChatByMinute([rollup(0, 10), rollup(1, 0, true), rollup(2), rollup(3, 7), rollup(-1, 5)], START)
    expect([...chat.entries()]).toEqual([[0, 10], [3, 7]])
  })

  it('is empty without a start', () => {
    expect(ribbonChatByMinute([rollup(0, 10)], null).size).toBe(0)
  })
})

describe('buildMomentRibbon', () => {
  it('is null with nothing measured', () => {
    expect(buildMomentRibbon({ rollups: [], streamStartedAt: START })).toBeNull()
    expect(buildMomentRibbon({ rollups: [rollup(0, 1, true)], streamStartedAt: START })).toBeNull()
  })

  it("runs the stream in six-minute cells, split at each game change, to the chart's last minute with data", () => {
    const model = buildMomentRibbon({
      // minutes 30 to 39 are trailing rows the backend marked missing: the chart ends at minute 29, and so does the ribbon
      rollups: [...Array.from({ length: 30 }, (_, m) => rollup(m, m)), ...Array.from({ length: 10 }, (_, m) => rollup(30 + m, undefined, true))],
      streamStartedAt: START,
      games: [
        { gameName: 'Just Chatting', offsetSeconds: 120, durationSeconds: 1080 },
        { gameName: 'Elden Ring', offsetSeconds: 20 * 60, durationSeconds: 300 },
        { gameName: 'Elden Ring', offsetSeconds: 25 * 60, durationSeconds: 900 },
      ],
    })!
    expect(model.minutes).toBe(30)
    // the first game always starts the stream; a repeat of one game is one segment
    expect(model.segments.map((s) => [s.name, s.fromMinute, s.toMinute])).toEqual([['Just Chatting', 0, 20], ['Elden Ring', 20, 30]])
    expect(model.segments[0]!.cells.map((c) => [c.fromMinute, c.toMinute, c.busiest]))
      .toEqual([[0, 6, 5], [6, 12, 11], [12, 18, 17], [18, 20, 19]])
    expect(model.segments[1]!.cells.map((c) => [c.fromMinute, c.toMinute, c.busiest])).toEqual([[20, 26, 25], [26, 30, 29]])
  })

  it('leaves a gap inside the stream unshaded, never a quiet cell', () => {
    const model = buildMomentRibbon({
      // minutes 12 to 23 were never measured; minutes 24 to 29 were
      rollups: [...Array.from({ length: 12 }, (_, m) => rollup(m, m)), ...Array.from({ length: 12 }, (_, m) => rollup(12 + m, undefined, true)), ...Array.from({ length: 6 }, (_, m) => rollup(24 + m, 24 + m))],
      streamStartedAt: START,
    })!
    expect(model.minutes).toBe(30)
    expect(model.segments[0]!.cells.map((c) => [c.fromMinute, c.busiest, c.shade == null])).toEqual([[0, 5, false], [6, 11, false], [12, null, true], [18, null, true], [24, 29, false]])
  })

  it("shades by this stream's own range: cuts at the 60th, 85th and 95th percentile of its cells", () => {
    const model = buildMomentRibbon({ rollups: Array.from({ length: 120 }, (_, m) => rollup(m, m)), streamStartedAt: START })!
    const shades = model.segments[0]!.cells.map((c) => c.shade)
    // twenty cells, busiest 5, 11, ... 119: cuts at cell 11, 16 and 18 of the sorted twenty
    expect(shades).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 3, 3])
  })

  it('a flat stream is one shade', () => {
    const model = buildMomentRibbon({ rollups: Array.from({ length: 12 }, (_, m) => rollup(m, 40)), streamStartedAt: START })!
    expect(model.segments[0]!.cells.map((c) => c.shade)).toEqual([1, 1])
    const silent = buildMomentRibbon({ rollups: Array.from({ length: 12 }, (_, m) => rollup(m, 0)), streamStartedAt: START })!
    expect(silent.segments[0]!.cells.map((c) => c.shade)).toEqual([0, 0])
  })

  it('ends at the last minute row, however late the stream was closed (no empty right side)', () => {
    // as xQc's 25 Nov session read live: 11 h 27 m of minutes, recorded as ending 24 h 29 m after the start
    const model = buildMomentRibbon({ rollups: Array.from({ length: 687 }, (_, m) => rollup(m, 100 + (m % 7))), streamStartedAt: START })!
    expect(model.minutes).toBe(687)
    expect(model.segments[0]!.cells.at(-1)).toMatchObject({ fromMinute: 684, toMinute: 687 })
    expect(model.segments[0]!.cells.every((cell) => cell.busiest != null)).toBe(true)
  })

  it('leaves out a game that starts after the last minute, never squeezing it into the end', () => {
    const model = buildMomentRibbon({
      rollups: Array.from({ length: 60 }, (_, m) => rollup(m, m)),
      streamStartedAt: START,
      games: [
        { gameName: 'Just Chatting', offsetSeconds: 0, durationSeconds: 15437 },
        { gameName: 'GeoGuessr', offsetSeconds: 15437, durationSeconds: 2280 },
        { gameName: 'Battlefield 6', offsetSeconds: 17717, durationSeconds: 3899 },
      ],
    })!
    expect(model.segments.map((s) => [s.name, s.fromMinute, s.toMinute])).toEqual([['Just Chatting', 0, 60]])
  })

  it('names nothing without games', () => {
    const model = buildMomentRibbon({ rollups: [rollup(0, 3)], streamStartedAt: START, games: null })!
    expect(model.segments.map((s) => s.name)).toEqual([''])
  })
})

describe('ribbonPosition', () => {
  it("is the middle of the moment's minute", () => {
    expect(ribbonPosition(90, 10)).toBeCloseTo(0.15)
    expect(ribbonPosition(0, 10)).toBeCloseTo(0.05)
    expect(ribbonPosition(5000, 10)).toBe(1)
    expect(ribbonPosition(Number.NaN, 10)).toBe(0)
    expect(ribbonPosition(60, 0)).toBe(0)
  })
})
