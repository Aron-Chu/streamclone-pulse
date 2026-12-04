import { describe, expect, it } from 'vitest'
import {
  CHANNEL_MINUTES,
  busiestChat,
  channelMinuteLabel,
  channelMinutesFresh,
  channelMinutesFrom,
  measuredRuns,
  viewerChange,
  viewerScale,
} from '../src/ui/components/hub/v5/hubV5ChannelMinutesModel'

// Made-up minutes in the minutes route's shape: offsets from a 20:00 UTC start, chat and emotes left out when zero.
const START = Date.parse('2026-11-29T20:00:00Z')
const at = (minute: number) => minute * 60
const reply = (minutes: object[], updatedAt = START + 41 * 60_000 + 20_000) => ({ startedAt: new Date(START).toISOString(), updatedAt, minutes: minutes as never })

describe('a Channels row’s last 30 minutes (C1)', () => {
  it('keeps only closed minutes: the open one, still being written, is left out', () => {
    const rows = Array.from({ length: 42 }, (_, m) => ({ offsetSeconds: at(m), viewerLatest: 1000 + m, viewerSamples: 2, chatCount: 10 + m, totalEmoteCount: m }))
    const minutes = channelMinutesFrom(reply(rows))!
    expect(minutes.slots).toHaveLength(CHANNEL_MINUTES)
    // minute 41 began at 20:41 and the reply was written at 20:41:20: the newest closed minute is 40
    expect(minutes.slots.at(-1)).toEqual({ viewers: 1040, chat: 50, emotes: 40 })
    expect(minutes.slots[0]).toEqual({ viewers: 1011, chat: 21, emotes: 11 })
    expect(minutes.lastEndMs).toBe(START + 41 * 60_000)
  })

  it('waits one 15 s poll after a minute ends before counting it, so its last seconds are written', () => {
    const rows = Array.from({ length: 42 }, (_, m) => ({ offsetSeconds: at(m), chatCount: 1 }))
    // written at 20:41:10: minute 40 ended 10 s before, inside one poll, so the newest whole minute is 39
    expect(channelMinutesFrom(reply(rows, START + 41 * 60_000 + 10_000))!.lastEndMs).toBe(START + 40 * 60_000)
    // at 20:41:15 a whole poll has run since minute 40 ended
    expect(channelMinutesFrom(reply(rows, START + 41 * 60_000 + 15_000))!.lastEndMs).toBe(START + 41 * 60_000)
  })

  it('leaves a minute it did not measure as a gap, never a zero, and reads a left-out count as zero', () => {
    const rows = [
      { offsetSeconds: at(38), viewerLatest: 900, viewerSamples: 1 },
      { offsetSeconds: at(39), missing: true },
      { offsetSeconds: at(40), viewerSamples: 0, chatMissing: true },
    ]
    const minutes = channelMinutesFrom(reply(rows))!
    expect(minutes.slots.slice(-4)).toEqual([
      { viewers: null, chat: null, emotes: null },
      { viewers: 900, chat: 0, emotes: 0 },
      { viewers: null, chat: null, emotes: null },
      { viewers: null, chat: null, emotes: null },
    ])
    expect(measuredRuns(minutes.slots.map((s) => s.viewers))).toEqual([[{ i: 27, v: 900 }]])
  })

  it('has nothing to show without a closed, measured minute', () => {
    expect(channelMinutesFrom(reply([]))).toBeNull()
    expect(channelMinutesFrom(null)).toBeNull()
    expect(channelMinutesFrom(reply([{ offsetSeconds: at(41), chatCount: 5 }]))).toBeNull()
    expect(channelMinutesFrom(reply([{ offsetSeconds: at(10), missing: true }]))).toBeNull()
  })

  it('draws gaps as breaks between runs', () => {
    expect(measuredRuns([1, 2, null, 4, null, null, 7, 8])).toEqual([
      [{ i: 0, v: 1 }, { i: 1, v: 2 }],
      [{ i: 3, v: 4 }],
      [{ i: 6, v: 7 }, { i: 7, v: 8 }],
    ])
  })

  it('gives viewers a scale at least a tenth of the count wide, so a 1% wobble stays flat', () => {
    const s = viewerScale([10_000, 10_100, null, 10_050])!
    expect(s.hi - s.lo).toBeGreaterThanOrEqual(10_100 * 0.1)
    // the wobble fills under a tenth of the chart's height
    expect((10_100 - 10_000) / (s.hi - s.lo)).toBeLessThan(0.1)
    const big = viewerScale([5000, 9000])!
    expect(big.hi).toBeGreaterThan(9000)
    expect(big.lo).toBeLessThan(5000)
    expect(viewerScale([null, null])).toBeNull()
  })

  it('says how viewers moved and where the busiest chat minute was', () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({ offsetSeconds: at(11 + i), viewerLatest: i < 5 ? 0 : 2000 + i * 20, viewerSamples: i < 5 ? 0 : 3, chatCount: i === 20 ? 900 : 100 }))
    const minutes = channelMinutesFrom(reply(rows))!
    // the first sampled minute (2,100) to the newest (2,580), 24 minutes apart
    expect(viewerChange(minutes)).toEqual({ now: 2580, pct: 23, minutes: 24 })
    expect(busiestChat(minutes)).toEqual({ value: 900, index: 20 })
  })

  it('calls the newest minute "now" only while it is fresh, then names times', () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({ offsetSeconds: at(11 + i), chatCount: 1 }))
    const minutes = channelMinutesFrom(reply(rows))!
    // the reply was written 20 s after the newest minute ended; age = that lag + time since the read
    expect(minutes.lagMs).toBe(20_000)
    const read = Date.parse('2030-01-01T00:00:00Z') // any clock: a viewer's clock set wrong changes nothing
    expect(channelMinutesFresh(minutes, read, read)).toBe(true)
    expect(channelMinutesFresh(minutes, read, read + 60_000)).toBe(true)
    expect(channelMinutesFresh(minutes, read, read + 2 * 60_000 + 5_000)).toBe(true)
    expect(channelMinutesFresh(minutes, read, read + 2 * 60_000 + 20_000)).toBe(false)
    expect(channelMinutesFresh(minutes, read, read + 3 * 60_000)).toBe(false)
    // without updatedAt, the viewer's clock against the minute's end is all there is
    const bare = channelMinutesFrom({ ...reply(rows), updatedAt: undefined as never })!
    expect(bare.lagMs).toBeNull()
    expect(channelMinutesFresh(bare, 0, bare.lastEndMs! + 60_000)).toBe(true)
    expect(channelMinutesFresh(bare, 0, bare.lastEndMs! + 3 * 60_000)).toBe(false)
    expect(channelMinuteLabel(minutes, 29, true)).toBe('Now')
    expect(channelMinuteLabel(minutes, 25, true)).toBe('4 min ago')
    expect(channelMinuteLabel(minutes, 29, false)).toMatch(/\d{1,2}:40/)
  })
})
