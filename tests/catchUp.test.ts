// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import type { PulsePayload } from '../src/shared/messages.ts'
import { joinedAt, LATE_SECONDS, liveOriginDelta, markJoined, missedBest } from '../src/ui/liveCards/catchUp.ts'

const KEY = 'sp.joined.v1'
let stored: Record<string, unknown>

beforeEach(() => {
  stored = {}
  vi.stubGlobal('chrome', { storage: { local: { get: async (key: string) => ({ [key]: stored[key] }), set: async (items: Record<string, unknown>) => { Object.assign(stored, items) } } } })
})

describe('Catch up: when a stream was joined', () => {
  it('keeps the first time only, so a reload is not joining again', async () => {
    expect(await joinedAt('s1', 3600.8)).toEqual({ stream: 's1', at: 3600 })
    expect(await joinedAt('s1', 9000)).toMatchObject({ at: 3600 })
  })

  it('writes nothing for the replay page, and never marks a stream it does not know', async () => {
    expect(await joinedAt('s1')).toBeUndefined()
    expect(await markJoined('s1', { closed: true })).toBeUndefined()
    expect(stored[KEY]).toBeUndefined()
  })

  it('keeps marks made at the same moment, and only a few streams', async () => {
    await joinedAt('s1', 60)
    await Promise.all([markJoined('s1', { told: true }), markJoined('s1', { folded: true })])
    expect(await joinedAt('s1')).toEqual({ stream: 's1', at: 60, told: true, folded: true })
    for (let i = 0; i < 12; i++) await joinedAt(`n${i}`, 1)
    expect(stored[KEY]).toHaveLength(8)
  })

  it('reads past a broken row', async () => {
    stored[KEY] = [null, { stream: 5 }, { stream: 's1', at: 'x' }]
    expect(await joinedAt('s1', 10)).toEqual({ stream: 's1', at: 10 })
  })
})

describe('Catch up: the replay\u2019s clock', () => {
  const payload = { startedAt: '2026-12-30T16:01:50Z' } as PulsePayload
  const now = Date.parse('2026-12-30T17:01:50Z')
  const uptime = (text: string) => { document.body.innerHTML = `<span class="live-time">${text}</span>` }
  it('reads how long before Pulse the stream started, from Twitch\u2019s own uptime', () => {
    uptime('1:02:06'); expect(liveOriginDelta(payload, now)).toBe(-126)
    uptime('1:00:03'); expect(liveOriginDelta(payload, now)).toBeUndefined()
  })
  it('says nothing without an uptime it can read', () => {
    document.body.innerHTML = ''; expect(liveOriginDelta(payload, now)).toBeUndefined()
    uptime('LIVE'); expect(liveOriginDelta(payload, now)).toBeUndefined()
    uptime('1:02:06'); expect(liveOriginDelta({} as PulsePayload, now)).toBeUndefined()
  })
})

describe('Catch up: what was missed', () => {
  const minutes = Array.from({ length: 60 }, (_, i) => i)
  const rollups = minutes.map(i => ({ offsetSeconds: i * 60, chatCount: i % 10 === 5 ? 900 : 100, topEmotes: [] }))
  const payload = { rollups } as unknown as PulsePayload
  const points = [5, 15, 25, 35, 45, 55].map(i => ({ offsetSeconds: i * 60, chatCount: 900, score: 90, topEmotes: [] })) as unknown as LiveHeatPoint[]

  it('offers only minutes from before they came, in order', () => {
    const missed = missedBest(points, payload, 32 * 60).map(point => point.offsetSeconds / 60)
    expect(missed.length).toBeGreaterThanOrEqual(2)
    expect(missed.every(minute => minute < 31)).toBe(true)
    expect(missed).toEqual([...missed].sort((a, b) => a - b))
  })

  it('offers nothing to someone who was there from early on', () => {
    expect(missedBest(points, payload, LATE_SECONDS - 1)).toEqual([])
  })
})
