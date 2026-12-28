import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadMomentMinute } from '../src/background/momentMinute.ts'
import { emptyPersonalData, prunePersonalData, recordWatched, type PersonalData } from '../src/background/myMomentsStore.ts'
import { changeYourStreamers, getYourStreamers } from '../src/shared/yourStreamers.ts'

/**
 * The limits and lookups the Privacy page and the proposed store copy state, run through the code that sets
 * them. The copy is checked beside each result, so a changed limit fails until the words change too.
 */
const words = (path: string) => readFileSync(path, 'utf8').replace(/^> ?/gm, '').split(/<\/?[a-z][^>]*>/).join('').replace(/&rsquo;|’/g, "'").replace(/\s+/g, ' ')
const privacy = words('streampulse-web/src/routes/public/Privacy.tsx')
const listing = words('docs/pulse-extension/chrome-web-store-listing.md')
const both = (sentence: string) => { expect(privacy).toContain(sentence); expect(listing).toContain(sentence) }

const DAY = 86_400_000
const START = Date.UTC(2026, 11, 26)
const recording = (retentionDays: 7 | 30 | 90): PersonalData => ({ ...emptyPersonalData(), preferences: { captureHistory: true, retentionDays } })
const watch = (index: number) => ({ id: `watch-${index}`, channel: 'streamer', title: 'Moment', vodId: '12345678', streamId: '9001', offsetSeconds: index, availability: 'unresolved' as const, note: '' })

afterEach(() => vi.unstubAllGlobals())

describe('stated limits', () => {
  it('history: the 1,001st watch displaces the first, long before its 30 days are up', () => {
    let data = recording(30)
    for (let index = 0; index < 1001; index += 1) data = recordWatched(data, watch(index), data.epoch, START + index * 1000)
    expect(data.history).toHaveLength(1000)
    expect(data.history[0].id).toBe('watch-1')
    expect(data.history.at(-1)?.id).toBe('watch-1000')
    both('History shows up to 1,000 recent watches from the last 7, 30 or 90 days, whichever you choose. The oldest can drop off sooner.')
  })

  it.each([7, 30, 90] as const)('history kept %i days: there until that instant, gone at it', days => {
    const data = recordWatched(recording(days), watch(1), 0, START)
    expect(prunePersonalData(data, START + days * DAY - 1).history).toHaveLength(1)
    expect(prunePersonalData(data, START + days * DAY).history).toEqual([])
  })

  it('Your streamers: the 51st channel replaces the first', async () => {
    const kept: Record<string, unknown> = {}
    vi.stubGlobal('chrome', { storage: { sync: { get: async () => kept, set: async (value: object) => { Object.assign(kept, value) } } } })
    for (let index = 1; index <= 51; index += 1) await changeYourStreamers(`fixture${index}`, true)
    const list = await getYourStreamers()
    expect(list).toHaveLength(50)
    expect(list[0]).toBe('fixture2')
    expect(list.at(-1)).toBe('fixture51')
    both('Your streamers keeps up to 50 channels. Adding another replaces the oldest.')
  })
})

describe('the chat-count lookup', () => {
  it.each([[100, 0], [1700, 1020]])('a moment at %i s asks for a window from %i s, with no sign-in or cookie', async (offset, start) => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 404 }))
    await loadMomentMinute('9001', offset, { root: async () => 'https://api.streampulse.stream', fetchImpl, now: () => START })
    expect(fetchImpl).toHaveBeenCalledOnce()
    const [address, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(address).toBe(`https://api.streampulse.stream/v1/portal/analytics/streams/9001/minutes?afterOffset=${start}`)
    expect(init.credentials).toBe('omit')
    expect(init.headers).toEqual({ Accept: 'application/json' })
    expect(init.body).toBeUndefined()
  })

  it('the copy says a window, never the exact time, and that sync being off does not stop it', () => {
    expect(privacy).toContain("stream ID and a time window for the moments it lists, even with sync off. Those lookups don't use your sign-in.")
    expect(privacy).not.toMatch(/sends the stream ID and time of each moment/)
    expect(listing).not.toMatch(/sends the stream ID and time of each moment/)
  })
})
