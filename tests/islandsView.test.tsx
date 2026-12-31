// @vitest-environment jsdom
import { act } from 'react'
import { createPortal } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import type { ExtensionRollup, PastVodRow, PulsePayload } from '../src/shared/messages.ts'
import { buildTwitchVodUrl } from '../src/shared/pastVods.ts'
import type { PanelIsland } from '../src/shared/storage.ts'
import { Islands } from '../src/ui/islands/Islands.tsx'

vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: vi.fn() }))

const send = vi.mocked(sendBackgroundMessage)
// Wednesday 9 December 2026, 21:00 local: the stream started at 19:00.
const NOW = new Date(2026, 11, 9, 21, 0)
const iso = (y: number, m: number, d: number, h: number) => new Date(y, m, d, h).toISOString()

const rows: PastVodRow[] = [
  { streamId: 'a', videoId: '111', title: 'a', startedAt: iso(2026, 11, 1, 19), durationMinutes: 240, avgViewers: 100, chatMessages: 2400, analyticsStatus: 'ready' },
  { streamId: 'b', videoId: '222', title: 'b', startedAt: iso(2026, 10, 24, 19), durationMinutes: 300, avgViewers: 200, chatMessages: 6000, analyticsStatus: 'ready' },
  { streamId: 'c', videoId: '333', title: 'c', startedAt: iso(2026, 10, 26, 20), durationMinutes: 180, avgViewers: 300, chatMessages: 2700, analyticsStatus: 'ready' },
  { streamId: 's-live', title: 'live', startedAt: iso(2026, 11, 9, 19), analyticsStatus: 'current-live' },
] as PastVodRow[]

function minutes(): ExtensionRollup[] {
  return Array.from({ length: 20 }, (_, i) => ({
    offsetSeconds: 6000 + i * 60,
    finalized: true,
    chatCount: i === 19 ? 50 : 10 + (i % 5),
    sevenTvEmoteCount: 0,
    viewerCount: 250,
    viewerSamples: 1,
    topEmotes: i >= 10 ? [{ id: 'kekw', name: 'KEKW', count: i >= 15 ? 2 : 1 }] : [],
  }))
}

const payload = (extra: Partial<PulsePayload> = {}): PulsePayload => ({
  login: 'demo',
  isLive: true,
  tracking: true,
  streamId: 's-live',
  startedAt: new Date(NOW.getTime() - 2 * 3_600_000).toISOString(),
  currentOffsetSeconds: 7200,
  rollups: minutes(),
  lanes: { composite: [], chat: [], seventv: [] },
  recap: null,
  ...extra,
})

type FakeBattery = EventTarget & { level: number; charging: boolean; dischargingTime: number }
let battery: FakeBattery
let host: HTMLDivElement
let root: Root

function useBattery(value: FakeBattery | null): void {
  if (value) Object.defineProperty(navigator, 'getBattery', { configurable: true, value: vi.fn(async () => value) })
  else Reflect.deleteProperty(navigator, 'getBattery')
}

async function draw(shown: PanelIsland[], extra: Partial<PulsePayload> = {}): Promise<void> {
  await act(async () => root.render(<Islands shown={shown} payload={payload(extra)} backendUrl="http://localhost:8081" />))
  await act(async () => { await Promise.resolve() })
}

/** The Add sheet's picture boxes, filled as the sheet hands them over. */
async function drawTiles(ids: PanelIsland[], extra: Partial<PulsePayload> = {}): Promise<Record<string, HTMLElement>> {
  const boxes = ids.map(id => [id, document.createElement('div')] as const)
  await act(async () => root.render(<Islands shown={[]} tiles={{ boxes, portal: createPortal }} payload={payload(extra)} backendUrl="http://localhost:8081" />))
  await act(async () => { await Promise.resolve() })
  return Object.fromEntries(boxes)
}

/** The waits between asks, run by hand (the rest of the file fakes only the date). */
function fakeWaits(): void {
  vi.useRealTimers()
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: NOW })
}

const card = (title: string) => [...host.querySelectorAll('.pulse-x-island')].find(el => el.textContent?.includes(title)) as HTMLElement

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  send.mockReset()
  send.mockResolvedValue({ type: 'PAST_VODS', items: rows } as never)
  battery = Object.assign(new EventTarget(), { level: 0.42, charging: false, dischargingTime: 3600 })
  useBattery(battery)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  Reflect.deleteProperty(navigator, 'getBattery')
  vi.useRealTimers()
})

describe('the Add sheet extras on the panel (★I2-I6)', () => {
  it('draws each one shown, in the order given, under its own island class', async () => {
    await draw(['calendar', 'usual', 'range', 'last', 'rising'])
    const islands = [...host.querySelectorAll('.pulse-x-island')]
    expect(islands.map(el => [...el.classList].find(name => name !== 'pulse-x-island' && name.endsWith('-island')))).toEqual([
      'pulse-calendar-island', 'pulse-usual-island', 'pulse-range-island', 'pulse-last-island', 'pulse-rising-island',
    ])
    // One ask for past streams, the same one Past streams makes, so the worker's cache answers both.
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith({ type: 'LIST_PAST_VODS', login: 'demo', liveStreamId: 's-live', isLive: true })
  })

  it('Versus usual (★2A): the figures now and usual, from past streams only, and says how many', async () => {
    await draw(['usual'])
    const usual = card('Versus usual')
    expect(usual.querySelector('.xmeta')?.textContent).toBe('middle of 3 past streams')
    const bars = [...usual.querySelectorAll('.xvb')]
    // ★L1: past the usual as a multiple (250 viewers against 200, chat 19.2 a minute against 15).
    expect(bars.map(bar => bar.textContent)).toEqual(['Viewers 250 · usual 2001.3× usual', 'Chat/min 19 · usual 151.3× usual'])
    expect(usual.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Viewers 250, usual 200, 1.3× usual. Chat 19 a minute, usual 15, 1.3× usual.')
    // A full bar is twice the usual; the tick marks the usual.
    expect((bars[0].querySelector('.xtr i') as HTMLElement).style.width).toBe('62.5%')
    expect(bars.map(bar => bar.querySelectorAll('.xtr b').length)).toEqual([1, 1])
  })

  it('Versus usual: the usual is the middle of the past streams, so one big stream does not pull it', async () => {
    const big = { streamId: 'd', title: 'd', durationMinutes: 240, avgViewers: 2000, chatMessages: 24_000, analyticsStatus: 'ready' } as PastVodRow
    send.mockResolvedValue({ type: 'PAST_VODS', items: [...rows, big] } as never)
    await draw(['usual'])
    const usual = card('Versus usual')
    // Viewers 100, 200, 300 and 2,000: the middle is 250, the average 650. Chat 10, 15, 20 and 100 a minute: 17.5.
    expect(usual.querySelector('.xmeta')?.textContent).toBe('middle of 4 past streams')
    expect([...usual.querySelectorAll('.xvb')].map(bar => bar.textContent)).toEqual(['Viewers 250 · usual 2501.0× usual', 'Chat/min 19 · usual 181.1× usual'])
  })

  it('Versus usual (★L1): below the usual it says the share, never "0.1×"', async () => {
    await draw(['usual'], { rollups: minutes().map(row => ({ ...row, viewerCount: 20, chatCount: 1 })) })
    const usual = card('Versus usual')
    expect([...usual.querySelectorAll('.xvb')].map(bar => bar.textContent)).toEqual(['Viewers 20 · usual 20010% of usual', 'Chat/min 1 · usual 157% of usual'])
    expect(usual.textContent).not.toMatch(/0\.\d× usual/)
    expect(usual.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Viewers 20, usual 200, 10% of usual. Chat 1 a minute, usual 15, 7% of usual.')
  })

  it('names the smaller count in the one header when one stream lacks chat and another lacks both (E11)', async () => {
    const partial = { streamId: 'd', avgViewers: 400, durationMinutes: 90 }
    send.mockResolvedValue({ type: 'PAST_VODS', items: [...rows, partial, { streamId: 'e' }] } as never)
    await draw(['usual'])
    const usual = card('Versus usual')
    expect(usual.querySelector('.xmeta')?.textContent).toBe('middle of 3 past streams')
    const bars = usual.querySelectorAll('.xvb')
    expect(bars[0].textContent).toContain('usual 250')
    expect(bars[1].textContent).toContain('usual 15')
    expect(usual.textContent).not.toMatch(/\(\d+ streams\)/)
    expect(usual.querySelector('[role="img"]')?.getAttribute('aria-label')).not.toMatch(/streams/)
  })

  it('Versus usual waits for 3 past streams', async () => {
    send.mockResolvedValue({ type: 'PAST_VODS', items: rows.slice(0, 2) } as never)
    await draw(['usual'])
    expect(card('Versus usual').textContent).toContain('Not enough streams yet. Versus usual needs 3 past streams.')
  })

  it('Chat range (★2A): this minute on a histogram of the last hour, with the busiest minute\'s stream time', async () => {
    await draw(['range'])
    const range = card('Chat range')
    expect(range.querySelector('.xmeta')?.textContent).toBe('last hour')
    expect(range.querySelector('.xrh')?.textContent).toBe('Busiest minute in the last hour')
    expect(range.querySelectorAll('svg rect')).toHaveLength(25)
    // 25 bars of 3 messages each, to 75: this minute, 50, is the busiest and lights bar 16.
    expect([...range.querySelectorAll('svg rect')].findIndex(bar => bar.classList.contains('on'))).toBe(16)
    expect(range.textContent).toContain('Busiest · 50 at 1:59:00')
    expect(range.querySelector('button')).toBeNull()
    expect(range.querySelector('svg .xnw text')?.textContent).toBe('Last full min · 50')
    expect(range.querySelector('svg')?.textContent).toContain('75 chat/min')
    expect(range.textContent).toContain('Each bar: how many minutes in the last hour had that much chat.')
    // The whole stream, once the chart has it.
    await draw(['range'], { fullRollups: minutes() })
    expect(card('Chat range').querySelector('.xmeta')?.textContent).toBe('this stream, 20 min')
    expect(card('Chat range').querySelector('.xrh')?.textContent).toBe('Busiest minute so far')
    expect(card('Chat range').textContent).toContain('Each bar: how many minutes of this stream had that much chat.')
    await draw(['range'], { rollups: minutes().slice(0, 14) })
    expect(card('Chat range').textContent).toContain('Ranks the last full minute once 15 minutes are recorded. 14 so far.')
  })

  it('shows the sample time after a gap and replays the busiest recorded minute at its own offset', async () => {
    const onJump = vi.fn()
    const rollups = minutes()
    rollups[2].chatCount = 400
    await act(async () => root.render(<Islands shown={['range']} payload={payload({ rollups, currentOffsetSeconds: 7380 })}
      backendUrl="" onJump={onJump} />))
    const range = card('Chat range')
    expect(range.querySelector('.xnw text')?.textContent).toBe('1:59:00 · 50')
    const replay = range.querySelector('button')!
    expect(replay.textContent).toContain('Replay peak · 400 at 1:42:00')
    act(() => replay.click())
    expect(onJump).toHaveBeenCalledWith(6120)
  })

  it('skips the past-stream request when only the plugged-in card needs it', async () => {
    battery.charging = true
    await draw(['last'])
    expect(send).not.toHaveBeenCalled()
    expect(card('Will it last?').querySelector('.xbody')).toBeNull()
    vi.setSystemTime(NOW.getTime() + 30 * 60_000)
    battery.charging = false
    await act(async () => { battery.dispatchEvent(new Event('chargingchange')) })
    expect(send).toHaveBeenCalledOnce()
    expect(card('Will it last?').textContent).toContain('30 min before')
  })

  it('Will it last?: the battery against the usual length, following the battery\'s own events', async () => {
    await draw(['last'])
    const last = card('Will it last?')
    expect(last.textContent).toContain('on battery')
    expect(last.textContent).toContain('42%')
    expect(last.textContent).toContain('The battery runs out 1 h before this stream usually ends.')
    expect(last.textContent).toContain('Usual length 4 h, from 3 past streams.')
    battery.charging = true
    await act(async () => { battery.dispatchEvent(new Event('chargingchange')) })
    expect(card('Will it last?').textContent).toContain('plugged in')
    expect(card('Will it last?').querySelector('.xbody')).toBeNull()
  })

  it('Will it last? says so where the browser keeps the battery to itself, and claims no power state', async () => {
    useBattery(null)
    await draw(['last'])
    const last = card('Will it last?')
    expect(last.textContent).toContain('This browser doesn\'t share the battery level')
    expect(last.textContent).not.toContain('on battery')
  })

  it('Rising emotes (★1A): each emote\'s ten minutes and its gain on the 5 before', async () => {
    await draw(['rising'])
    const rising = card('Rising emotes')
    const row = rising.querySelector('li')!
    expect(row.querySelector('.xn')?.textContent).toBe('KEKW')
    expect(row.querySelector('.xg')?.textContent).toBe('+5')
    expect(row.querySelector('svg path')?.getAttribute('d')).toMatch(/^M3\.0 [\d.]+(L[\d.]+ [\d.]+){9}$/)
    expect(row.querySelector('svg circle')?.getAttribute('cx')).toBe('67')
    expect(rising.querySelector('[title]')?.getAttribute('title')).toMatch(/lowest (entry|count)/i)
    // A new emote: off the lists all 5 minutes before, which count at their lowest (KEKW's 1), not 0.
    await draw(['rising'], { rollups: minutes().map((m, i) => (i >= 15 ? { ...m, topEmotes: [...m.topEmotes!, { id: 'lul', name: 'LUL', count: 3 }] } : m)) })
    const rows = [...card('Rising emotes').querySelectorAll('li')]
    expect(rows.map(li => [li.querySelector('.xn b')?.textContent, li.querySelector('.xnew')?.textContent ?? '', li.querySelector('.xg')?.textContent])).toEqual([['LUL', 'new', '+10'], ['KEKW', '', '+5']])
    await draw(['rising'], { rollups: minutes().slice(0, 9) })
    // Show progress until both five-minute comparison windows are available.
    const pending = card('Rising emotes')
    expect(pending.textContent).toContain('9 of 10 consecutive minutes recorded')
    expect(pending.querySelector('li')).toBeNull()
  })

  it('labels quiet full minutes without claiming a rise and shows up to six real gains on the following poll', async () => {
    const flat = minutes().map(row => ({ ...row, topEmotes: [{ id: 'a', name: 'A', count: 2 }] }))
    await draw(['rising'], { rollups: [...flat, { ...flat[0], offsetSeconds: 7200, finalized: false }] })
    const rising = card('Rising emotes')
    expect(rising.textContent).toContain('Nothing is rising right now')
    expect(rising.querySelector('.xft')).toBeNull()
    const topEmotes = Array.from({ length: 8 }, (_, i) => ({ id: String(i), name: 'Emote' + i, count: 30 - i }))
    await draw(['rising'], { rollups: [...flat, { ...flat[0], offsetSeconds: 7200, topEmotes }] })
    expect(rising.querySelectorAll('li')).toHaveLength(6)
    expect(rising.querySelector('.xg')?.textContent).toBe('+20')
  })

  it('only describes the dashed prediction when the next date is visible', async () => {
    send.mockResolvedValue({ type: 'PAST_VODS', items: [] } as never)
    await draw(['calendar'])
    const calendar = card('Stream calendar')
    expect(calendar.querySelector('.d.next')).toBeNull()
    expect(calendar.querySelector('.xft')?.textContent).not.toMatch(/dashed/i)
  })

  it('Stream calendar: the last 30 days, each stream day opening its VOD in a new tab', async () => {
    await draw(['calendar'])
    const calendar = card('Stream calendar')
    expect(calendar.textContent).toContain('last 30 days')
    // Three past streams and the live one so far.
    expect(calendar.querySelector('.xcs')?.textContent).toBe('4 streams · 14 h')
    const link = calendar.querySelector(`a[href="${buildTwitchVodUrl('111')}"]`)!
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(calendar.querySelectorAll('a.d')).toHaveLength(3)
    expect(calendar.querySelector('.d.today')?.getAttribute('title')).toContain('live now')
  })

  it('Will it last? closed before the battery answered follows none of its events', async () => {
    let answer: (value: FakeBattery) => void = () => undefined
    const asked = vi.fn(() => new Promise<FakeBattery>(resolve => { answer = resolve }))
    Object.defineProperty(navigator, 'getBattery', { configurable: true, value: asked })
    const added = vi.spyOn(battery, 'addEventListener')
    await draw(['last'])
    expect(asked).toHaveBeenCalledTimes(1)
    await draw(['range'])
    await act(async () => { answer(battery); await Promise.resolve() })
    expect(added).not.toHaveBeenCalled()
  })

  it('asks for nothing it does not draw: no past streams, no battery', async () => {
    const getBattery = vi.mocked((navigator as Navigator & { getBattery: () => Promise<FakeBattery> }).getBattery)
    await draw(['range', 'rising'])
    expect(send).not.toHaveBeenCalled()
    expect(getBattery).not.toHaveBeenCalled()
  })

  it('says when past streams did not load', async () => {
    fakeWaits()
    try {
      // A refused read, then a failed one with its empty list: neither is "no past streams", and both are asked again.
      send.mockRejectedValueOnce(new Error('offline'))
      send.mockResolvedValue({ type: 'PAST_VODS', items: [], error: 'busy' } as never)
      await draw(['usual'])
      expect(card('Versus usual').textContent).toContain('Loading past streams…')
      await act(() => vi.advanceTimersByTimeAsync(40_000))
      expect(send).toHaveBeenCalledTimes(4)
      expect(card('Versus usual').textContent).toContain('Past streams didn\'t load.')
    } finally { vi.useRealTimers() }
  })

  it('fills in when a later ask works', async () => {
    const answer = send.getMockImplementation()!
    fakeWaits()
    try {
      send.mockResolvedValueOnce({ ok: false, error: 'unauthorized_sender' } as never).mockImplementation(answer)
      await draw(['usual'])
      expect(card('Versus usual').textContent).toContain('Loading past streams…')
      await act(() => vi.advanceTimersByTimeAsync(2_000))
      expect(send).toHaveBeenCalledTimes(2)
      expect(card('Versus usual').textContent).not.toMatch(/Loading|didn't load/)
    } finally { vi.useRealTimers() }
  })
})

describe("the Add sheet's live tiles (27 Dec)", () => {
  it("draws this stream's own figures, and nothing on the panel", async () => {
    const box = await drawTiles(['usual', 'range', 'rising', 'calendar'])
    expect(host.querySelector('.pulse-x-island')).toBeNull()
    // 250 viewers against a usual of 200, on a bar whose middle is the usual.
    // Each is the card as the panel would draw it (Aron's pick A, 30 Dec), under its own name.
    expect(Object.values(box).map(el => el.querySelector('h3')!.textContent)).toEqual(['Versus usual', 'Chat range', 'Rising emotes', 'Stream calendar'])
    expect(parseFloat(box.usual.querySelector<HTMLElement>('.xtr i')!.style.width)).toBeCloseTo(62.5)
    // One bar per amount of chat; the last full minute's is the bright one.
    expect(box.range.querySelectorAll('.xhi .on')).toHaveLength(1)
    expect(box.rising.querySelector('.xtk')!.textContent).toContain('+5')
    expect(box.calendar.querySelectorAll('.d.on').length).toBeGreaterThan(1)
  })

  it('says in a few words why a tile has no figures yet, and never draws made-up ones', async () => {
    send.mockResolvedValue({ type: 'PAST_VODS', items: rows.slice(0, 2) } as never)
    const early = await drawTiles(['usual', 'range', 'rising'], { rollups: minutes().slice(0, 5) })
    for (const el of Object.values(early)) {
      expect(el.querySelector('.xbody')!.textContent!.length).toBeGreaterThan(10)
      expect(el.querySelector('.xtr, .xhi, .xtk')).toBeNull()
    }
    act(() => root.unmount())
    root = createRoot(host)
    send.mockRejectedValue(new Error('offline'))
    fakeWaits()
    const failed = await drawTiles(['usual', 'calendar'])
    await act(() => vi.advanceTimersByTimeAsync(40_000))
    vi.useRealTimers()
    expect([failed.usual.textContent, failed.calendar.textContent]).toEqual([expect.stringMatching(/load/i), expect.stringMatching(/load/i)])
    expect([failed.usual, failed.calendar].map(el => el.querySelector('.xtr, .d'))).toEqual([null, null])
  })

  it('says past streams are loading, never an empty bar that reads as zero', async () => {
    send.mockReturnValue(new Promise(() => {}) as never)
    const box = await drawTiles(['usual', 'calendar'])
    expect([box.usual.textContent, box.calendar.textContent]).toEqual([expect.stringContaining('Loading'), expect.stringContaining('Loading')])
    expect(box.usual.querySelector('.xtr')).toBeNull()
  })

  it('leaves out the bar of a figure with no usual yet', async () => {
    send.mockResolvedValue({ type: 'PAST_VODS', items: rows.map(({ chatMessages: _, ...row }) => row) } as never)
    const { usual } = await drawTiles(['usual'])
    expect([...usual.querySelectorAll<HTMLElement>('.xtr i')].map(bar => parseFloat(bar.style.width) > 0)).toEqual([true, false])
    expect(usual.textContent).toContain('no usual yet')
  })

  it('says what Following is for', async () => {
    expect((await drawTiles(['follows'])).follows.textContent).toBe('FollowingSee who you follow is live')
    // A tile looks nobody up.
    expect(send.mock.calls.map(([message]) => message.type)).not.toContain('YOUR_STREAMERS')
  })

  it('shows the battery level for Will it last?', async () => {
    expect((await drawTiles(['last'])).last.textContent).toContain('42%')
  })
})
