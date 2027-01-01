import { describe, expect, it } from 'vitest'
import type { AnalyticsMinuteRollup, PulseRecapMoment } from '../apiTypes.ts'
import { sessionBusiestMinute } from './sessionBusiestMinute.ts'

const startedAt = '2026-12-09T18:42:00Z'
const at = (minute: number, chatCount: number, emotes: Record<string, number> = {}, missing = false) => ({
  minuteTs: new Date(Date.parse(startedAt) + minute * 60_000).toISOString(),
  chatCount, emotes, missing,
}) as unknown as AnalyticsMinuteRollup

describe('sessionBusiestMinute', () => {
  it('names the busiest measured minute, its chat and its most used emote', () => {
    const rollups = [at(1, 120), at(82, 6053, { LUL: 90, cloudCry: 3654 }), at(90, 300), at(95, 9999, {}, true)]
    const minute = sessionBusiestMinute({ rollups, startedAt })
    expect(minute).toMatchObject({ offsetSeconds: 82 * 60, when: '1h 22m in', chat: 6053 })
    expect(minute?.emote).toMatchObject({ name: 'cloudCry', count: 3654 })
  })

  it('uses the moment’s own offset when that minute is one of the page’s moments, so Watch it opens that moment', () => {
    const rollups = [at(1, 120), at(82, 6053, { cloudCry: 3654 })]
    // The stream started 0.4 s into its minute, so the minute sits at 4919.6 s: the moment says 4919, rounding says 4920.
    const lateStart = '2026-12-09T18:42:00.400Z'
    const moment = { offsetSeconds: 4919, chatCount: 6053 } as unknown as PulseRecapMoment
    expect(sessionBusiestMinute({ rollups, startedAt: lateStart, moments: [moment] })?.offsetSeconds).toBe(4919)
    expect(sessionBusiestMinute({ rollups, startedAt: lateStart, moments: [{ ...moment, offsetSeconds: 60 } as PulseRecapMoment] })?.offsetSeconds).toBe(4920)
  })

  it('says so when it was the first minute, and leaves out an emote nobody recorded', () => {
    expect(sessionBusiestMinute({ rollups: [{ ...at(0, 40, { LUL: 2 }), totalEmoteCount: 400 }, at(1, 9)], startedAt })).toEqual({ offsetSeconds: 0, when: 'At the start', chat: 40, emote: null })
  })

  it('is null without measured chat or a start', () => {
    expect(sessionBusiestMinute({ rollups: [], startedAt })).toBeNull()
    expect(sessionBusiestMinute({ rollups: [at(3, 50, {}, true)], startedAt })).toBeNull()
    expect(sessionBusiestMinute({ rollups: [at(3, 50)], startedAt: undefined })).toBeNull()
  })
})
