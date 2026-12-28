import { describe, expect, it } from 'vitest'
import type { AnalyticsMinuteRollup } from '../apiTypes.ts'
import { findNearestRollupByOffset, namesOffset, offsetInStream, parseDeepLinkOffset, rollupAtOffset, untrackedSpanAround } from './momentSelection.ts'

const startedAt = '2026-07-26T00:00:00.000Z'
const minutes = (count: number, step = 1) => Array.from({ length: count }, (_, i) => ({
  minuteTs: new Date(Date.parse(startedAt) + i * step * 60_000).toISOString(),
})) as AnalyticsMinuteRollup[]

describe('shared offsets', () => {
  it('reads plain seconds from the hash, then from the query', () => {
    expect(parseDeepLinkOffset('#t=0', '')).toBe(0)
    expect(parseDeepLinkOffset('#t=10440', '')).toBe(10440)
    expect(parseDeepLinkOffset('#t=3.25', '')).toBe(3.25)
    expect(parseDeepLinkOffset('#t=10440&next=example.invalid', '?offset=60')).toBe(10440)
    expect(parseDeepLinkOffset('', '?offset=120')).toBe(120)
    expect(parseDeepLinkOffset('', '?t=180')).toBe(180)
  })

  it.each(['-1', '-0', 'NaN', 'Infinity', 'no-time', '', ' ', '0x10', '1e3', '1:30', '999999999999999999999999'])('refuses %j', raw => {
    expect(parseDeepLinkOffset(`#t=${raw}`, '')).toBeNull()
    expect(parseDeepLinkOffset('', `?offset=${raw}`)).toBeNull()
  })

  it('tells an address that names an offset from one that does not', () => {
    expect(namesOffset('#t=no-time', '')).toBe(true)
    expect(namesOffset('', '?a=1&offset=')).toBe(true)
    expect(namesOffset('#next=2', '?part=1&next=example.invalid')).toBe(false)
  })

  it('knows where the stream ends', () => {
    const live = { startedAt }
    expect(offsetInStream(minutes(175), live, 0)).toBe(true)
    expect(offsetInStream(minutes(175), live, 10_499)).toBe(true)
    expect(offsetInStream(minutes(175), live, 10_500)).toBe(false)
    expect(offsetInStream([], live, 0)).toBe(false)
    // the last row of a long stream holds several minutes
    expect(offsetInStream(minutes(100, 5), live, 99 * 300 + 299)).toBe(true)
    // the stream ran on after its last stored minute
    expect(offsetInStream(minutes(60), { startedAt, endedAt: '2026-07-26T02:00:00.000Z' }, 7_000)).toBe(true)
    expect(offsetInStream(minutes(60), { startedAt, endedAt: '2026-07-26T02:00:00.000Z' }, 7_300)).toBe(false)
  })
})

describe('the minute that holds an offset', () => {
  const START = Date.parse(startedAt)
  const rows = (...offsets: number[]) => offsets.map(offset => ({ minuteTs: new Date(START + offset * 1000).toISOString(), chatCount: offset })) as AnalyticsMinuteRollup[]
  const at = (list: AnalyticsMinuteRollup[], offset: number) => {
    const row = rollupAtOffset(list, startedAt, offset)!
    return [(Date.parse(row.minuteTs) - START) / 1000, row.missing ? 'none' : row.chatCount]
  }

  it('is the row covering it, up to the last second', () => {
    const list = rows(840, 900, 960)
    expect([840, 899, 900, 959, 1019].map(offset => at(list, offset))).toEqual([[840, 840], [840, 840], [900, 900], [900, 900], [960, 960]])
  })

  it('is never a neighbour when the minute has no row, though the nearest one is a minute away', () => {
    const list = rows(780, 840, 960, 1020)
    expect(at(list, 900)).toEqual([900, 'none'])
    expect(at(list, 959)).toEqual([900, 'none'])
    expect(findNearestRollupByOffset(list, startedAt, 900)!.chatCount).toBe(840)
  })

  it('keeps the rows\' own minutes when the first starts at 0:54', () => {
    const list = rows(54, 114, 354)
    expect(at(list, 60)).toEqual([54, 54])
    expect(at(list, 200)).toEqual([174, 'none'])
    expect(at(list, 10)).toEqual([0, 'none'])
  })

  it('a measured zero is data, a row marked missing is not', () => {
    const list = [{ ...rows(0)[0]!, chatCount: 0 }, { ...rows(60)[0]!, missing: true, chatCount: 0 }, rows(120)[0]!]
    expect(at(list, 30)).toEqual([0, 0])
    expect(at(list, 90)).toEqual([60, 'none'])
  })

  it('five-minute rows hold five minutes', () => {
    expect(at(rows(0, 300, 600), 599)).toEqual([300, 300])
  })

  it('knows where tracking stopped and started again, and when a lone minute may only be quiet', () => {
    const list = rows(0, 60, 120, 540, 600, 720)
    expect(untrackedSpanAround(list, startedAt, 300)).toEqual({ fromSec: 180, toSec: 540, certain: true })
    expect(untrackedSpanAround(list, startedAt, 660)).toEqual({ fromSec: 660, toSec: 720, certain: false })
    expect(untrackedSpanAround(rows(600, 660), startedAt, 60)).toEqual({ fromSec: null, toSec: 600, certain: true })
    expect(untrackedSpanAround([{ ...rows(60)[0]!, missing: true }, rows(0)[0]!, rows(120)[0]!], startedAt, 60).certain).toBe(true)
  })
})

describe('a confirmed end', () => {
  const list = minutes(3)
  const inStream = (offset: number, seconds: number | null) =>
    offsetInStream(list, { startedAt, endedAt: seconds == null ? null : new Date(Date.parse(startedAt) + seconds * 1000).toISOString() }, offset)

  it('is exact, not rounded up to the last minute', () => {
    expect([0, 120, 124, 125, 160, 220].map(offset => inStream(offset, 125))).toEqual([true, true, true, false, false, false])
  })
  it('still opens a measured minute that starts past it', () => {
    expect(inStream(120, 90)).toBe(true)
    expect(inStream(121, 90)).toBe(false)
  })
  it('without one, the last row\'s end stands in', () => {
    expect([179, 180].map(offset => inStream(offset, null))).toEqual([true, false])
  })
})
