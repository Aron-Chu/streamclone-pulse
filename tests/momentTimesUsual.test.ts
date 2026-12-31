import { describe, expect, it } from 'vitest'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import type { ExtensionRollup } from '../src/shared/messages.ts'
import { isQuietSoFar, momentTimesUsual, usualMinute } from '../src/ui/mostReacted.ts'

const minute = (index: number, chatCount: number, totalEmoteCount = 0, extra: Partial<ExtensionRollup> = {}): ExtensionRollup =>
  ({ offsetSeconds: index * 60, chatCount, sevenTvEmoteCount: 0, totalEmoteCount, ...extra })
const moment = (extra: Partial<LiveHeatPoint>): LiveHeatPoint => ({
  minuteTs: '2026-06-11T13:00:00.000Z', offsetSeconds: 600, score: 90, estimated: false,
  reason: 'chat_spike', reasonLabel: 'Chat spike', chatCount: 400, emoteCount: 90, topEmotes: [], collecting: false, ...extra,
})
const usual = { chat: 100, emotes: 20, minutes: 120 }

describe('a stream’s usual minute', () => {
  it('averages the minutes that were read, over the whole stream when it is known', () => {
    const rollups = Array.from({ length: 6 }, (_, index) => minute(index, 10))
    const fullRollups = [...Array.from({ length: 6 }, (_, index) => minute(index, 30, 12)), minute(6, 0, 0, { missing: true }), minute(7, 0, 0, { unrecorded: true }), minute(8, 0)]
    expect(usualMinute({ rollups })).toEqual({ chat: 10, emotes: 0, minutes: 6 })
    expect(usualMinute({ rollups: [], fullRollups })).toEqual({ chat: 30, emotes: 12, minutes: 6 })
  })

  it('counts a silent minute that was read', () => {
    const rollups = [...Array.from({ length: 5 }, (_, index) => minute(index, 12)), minute(5, 0, 0, { viewerSamples: 1 })]
    expect(usualMinute({ rollups })?.chat).toBe(10)
  })

  it('counts the newest hour over the older whole-stream copy', () => {
    const fullRollups = Array.from({ length: 40 }, (_, index) => minute(index, 100))
    // The last minute of that copy was still counting.
    fullRollups[39] = minute(39, 5)
    const rollups = Array.from({ length: 41 }, (_, index) => minute(39 + index, 500))
    expect(usualMinute({ rollups, fullRollups })).toEqual({ chat: (39 * 100 + 41 * 500) / 80, emotes: 0, minutes: 80 })
  })

  it('has none while much of the stream was not read', () => {
    // The last hour of five: the four before it may have been far busier.
    const lastHour = Array.from({ length: 60 }, (_, index) => minute(240 + index, 100))
    expect(usualMinute({ rollups: lastHour })).toBeNull()
    expect(usualMinute({ rollups: lastHour, coverageStartOffsetSeconds: 240 * 60 })?.chat).toBe(100)
    // A whole-stream copy from two hours ago, and nothing between it and this hour.
    expect(usualMinute({ rollups: lastHour, fullRollups: Array.from({ length: 120 }, (_, index) => minute(index, 800)) })).toBeNull()
  })

  it('has none before five minutes were read', () => {
    expect(usualMinute({ rollups: Array.from({ length: 4 }, (_, index) => minute(index, 10)) })).toBeNull()
  })
})

describe('how far a moment ran above it', () => {
  it('uses the figure the moment was picked for', () => {
    expect(momentTimesUsual(moment({}), usual)).toEqual({ kind: 'chat', text: '4.0×' })
    expect(momentTimesUsual(moment({ reason: 'seventv_spike', reasonLabel: '7TV emote spike' }), usual)).toEqual({ kind: 'emotes', text: '4.5×' })
    expect(momentTimesUsual(moment({ chatCount: 994 }), usual)?.text).toBe('9.9×')
    expect(momentTimesUsual(moment({ chatCount: 996 }), usual)?.text).toBe('10×')
  })

  it('says nothing it can’t stand behind', () => {
    expect(momentTimesUsual(moment({}), null)).toBeNull()
    expect(momentTimesUsual(moment({ reason: 'viewer_spike', reasonLabel: 'Viewer spike' }), usual)).toBeNull()
    expect(momentTimesUsual(moment({ chatCount: 104 }), usual)).toBeNull()
    expect(momentTimesUsual(moment({ chatCountUnknown: true }), usual)).toBeNull()
    expect(momentTimesUsual(moment({ missing: true }), usual)).toBeNull()
    // The emotes of most minutes were never counted, so their average means nothing.
    expect(momentTimesUsual(moment({ reason: 'emote_spike' }), { ...usual, emotes: 0.5 })).toBeNull()
  })
})

describe('a quiet chat', () => {
  const slow = { chat: 1, emotes: 0.2, minutes: 60 }
  it('is quiet while every moment is a handful of messages', () => {
    expect(isQuietSoFar([moment({ chatCount: 4 }), moment({ chatCount: 2 })], slow)).toBe(true)
    expect(isQuietSoFar([moment({ chatCount: 4 }), moment({ chatCount: 9 })], slow)).toBe(false)
    expect(isQuietSoFar([moment({ chatCount: 9 })], { ...slow, chat: 4 })).toBe(true)
    expect(isQuietSoFar([moment({ chatCount: 10 })], { ...slow, chat: 4 })).toBe(false)
  })
  it('is never claimed for moments it can’t judge', () => {
    expect(isQuietSoFar([], slow)).toBe(false)
    expect(isQuietSoFar([moment({ chatCount: 4 })], null)).toBe(false)
    expect(isQuietSoFar([moment({ chatCount: 4, reason: 'viewer_spike', reasonLabel: 'Viewer spike' })], slow)).toBe(false)
    expect(isQuietSoFar([moment({ reason: 'emote_spike', emoteCount: 3, chatCountUnknown: true })], slow)).toBe(false)
  })
  it('is never claimed while chat runs, however few emotes made the moment', () => {
    expect(isQuietSoFar([moment({ reason: 'emote_spike', emoteCount: 3, chatCount: 240 })], { ...slow, chat: 60 })).toBe(false)
    expect(isQuietSoFar([moment({ reason: 'emote_spike', emoteCount: 3, chatCount: 4 })], slow)).toBe(true)
  })
})
