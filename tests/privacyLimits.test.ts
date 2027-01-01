import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadMomentMinute } from '../src/background/momentMinute.ts'
import { emptyPersonalData, prunePersonalData, recordWatched, type PersonalData } from '../src/background/myMomentsStore.ts'
import { rememberMomentArrival, takeMomentArrival } from '../src/shared/momentArrival.ts'
import { rememberVodAnalyticsBridge } from '../src/shared/vodAnalyticsBridge.ts'
import { changeYourStreamers, getYourStreamers } from '../src/shared/yourStreamers.ts'
import { ROWS } from '../src/ui/settingsWindow/settingsIndex.ts'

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

describe('what a Twitch tab leaves in storage.local', () => {
  const tab = () => {
    const local: Record<string, unknown> = {}
    // A content script cannot use storage.session, so the note falls through to storage.local.
    vi.stubGlobal('chrome', { storage: {
      session: { set: async () => { throw new Error('Access to storage is not allowed from this context.') } },
      local: { get: async (key: string) => ({ [key]: local[key] }), set: async (value: object) => { Object.assign(local, value) }, remove: async (key: string) => { delete local[key] } },
    } })
    return local
  }

  it('the last past stream opened: one record, replaced by the next', async () => {
    const local = tab()
    await rememberVodAnalyticsBridge({ vodId: '111', login: 'first', streamId: '9001' })
    await rememberVodAnalyticsBridge({ vodId: '222', login: 'second', streamId: '9002' })
    expect(Object.values(local)).toEqual([{ vodId: '222', login: 'second', streamId: '9002', savedAtMs: expect.any(Number) }])
    expect(privacy).toContain('the last past stream you opened (channel, stream ID, video ID and when), used for 15 minutes and kept until you open another')
  })

  it('the last moment jumped to: an old one goes when any past stream opens', async () => {
    const local = tab()
    await rememberMomentArrival({ vodId: '111', login: 'first', streamId: '9001', offsetSeconds: 60, title: 'A moment', source: 'panel' })
    expect(Object.values(local)).toEqual([expect.objectContaining({ vodId: '111', login: 'first', streamId: '9001', offsetSeconds: 60, title: 'A moment' })])
    await takeMomentArrival('222', Date.now() + 2 * 60_000 + 1000)
    expect(local).toEqual({})
    expect(privacy).toContain('used for 2 minutes and removed the next time you open a past stream')
  })
})

describe('turning history sync off', () => {
  it('one request carries at most 50 watches, and the copy never says it is sure to be stopped', () => {
    expect(readFileSync('src/background/historySync.ts', 'utf8')).toMatch(/const BATCH_ENTRIES = 50\b/)
    both("Once StreamPulse confirms, the account's copy is deleted. A batch of up to 50 watches already on its way can still arrive. Your other browsers stop the next time they check.")
    const help = words('streampulse-web/src/routes/public/Help.tsx')
    expect(help).toContain('A batch of up to 50 watches already on its way can still arrive. Your other browsers stop the next time they check.')
  })

  it('is a switch on the settings page, under My Moments history, and every text says so', () => {
    // The sync switch is in My Moments history, under the list on the page's My Moments tab.
    expect(readFileSync('src/options/settingsPage.tsx', 'utf8')).toContain('<div data-sw-row="history"><MyMomentsPage part="storage" /></div>')
    expect(ROWS.history.label).toBe('My Moments history')
    const page = (path: string) => words(path).replace(/&amp;/g, '&')
    expect(page('streampulse-web/src/routes/public/Privacy.tsx')).toContain("Turn it off on the extension's settings page, under My Moments history (Privacy & data in version 0.3.3 and earlier)")
    expect(page('streampulse-web/src/routes/public/Help.tsx')).toContain("turn off history sync on the extension's settings page, under My Moments history (Privacy & data in version 0.3.3 and earlier).")
    expect(page('streampulse-web/src/routes/account/AccountMoments.tsx')).toContain("search the extension's settings for My Moments history, and turn on")
    expect(listing).toContain("Turn it off on the extension's settings page, under My Moments history, to stop.")
    expect(words('src/options/FirstSignInMove.tsx')).toMatch(/turn this off in My Moments/)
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
