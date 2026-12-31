// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import type { ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'
import { bestPoints, figureOf, formatSpan, lastLive, sawMinute, storyRows, strongestPoints, tourMinutes, tourStops } from '../src/ui/recapBest/bestMoments.ts'
import { RecapCover } from '../src/ui/recapBest/RecapCover.tsx'
import { RecapStory } from '../src/ui/recapBest/RecapStory.tsx'
import { RECAP_CSS } from '../src/ui/recapBest/recapBestCss.ts'
import { BRIEF_SECONDS } from '../src/ui/recapBest/watchedBrief.ts'
import { leaveTourNote, takeTourNote } from '../src/ui/recapBest/tourNote.ts'

vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: vi.fn(async () => ({ ok: false })) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const emote = (name: string, count: number) => ({ key: name, name, count, provider: '7tv', id: name }) as never
const point = (minute: number, extra: Partial<LiveHeatPoint> = {}): LiveHeatPoint => ({
  minuteTs: '', offsetSeconds: minute * 60, score: 1, estimated: false, reason: 'emotes', reasonLabel: 'Emote spike',
  chatCount: 100, emoteCount: 300, topEmotes: [emote('LOL', 90)], collecting: false, ...extra } as LiveHeatPoint)
const rollup = (minute: number, chatCount: number, extra: Partial<ExtensionRollup> = {}): ExtensionRollup =>
  ({ offsetSeconds: minute * 60, chatCount, emoteCount: 50, viewerCount: 1000 + minute, topEmotes: [], ...extra }) as ExtensionRollup

const rollups = Array.from({ length: 240 }, (_, minute) => rollup(minute, minute === 129 ? 851 : 200, minute === 129 ? { topEmotes: [emote('TWEAK', 111)] } : {}))
const ranked = [point(17), point(94), point(220), point(23), point(90), point(150)]
const payload = { login: 'fixture', streamId: '322042621792', vodId: '2967923651', isLive: false, rollups, durationSeconds: 14_400, startedAt: '2026-12-28T10:00:00Z', endedAt: '2026-12-28T14:00:00Z' } as unknown as PulsePayload
const props = (extra = {}) => ({ payload, backendUrl: 'https://api.example.test', points: ranked, rollups, vodPage: true, followVod: true, onJump: vi.fn(async () => ({ ok: true, text: '' })), ...extra })

describe('a row’s picture', () => {
  it('holds its layers: they lie over their nearest placed box, and without one they covered the panel', () => {
    const shot = /\.prb-shot\{([^}]*)\}/.exec(RECAP_CSS)![1]
    expect(shot).toContain('position:relative')
    expect(shot).toContain('overflow:hidden')
  })
})

describe('the best five', () => {
  it('leads with chat’s busiest minute even when the ranking left it out', () => {
    expect(strongestPoints(ranked, rollups, 1)[0]!.offsetSeconds).toBe(129 * 60)
    expect(bestPoints(ranked, rollups).map(p => p.offsetSeconds / 60)).toEqual([17, 23, 94, 129, 220])
  })
  it('drops hello and goodbye spam, unread and still-counting minutes', () => {
    const list = [point(1, { streamEdge: true }), point(30, { missing: true }), point(40, { collecting: true }), point(50), point(60)]
    expect(bestPoints(list, []).map(p => p.offsetSeconds / 60)).toEqual([50, 60])
    const goodbye = rollups.map((r, i) => i === 238 ? { ...r, chatCount: 5000 } : r)
    expect(strongestPoints(ranked, goodbye, 1)[0]!.offsetSeconds).toBe(17 * 60)
  })
  it('keeps one minute of a spike that ran on, not the minute beside it too', () => {
    const list = [point(97), point(98), point(60), point(95), point(100)]
    expect(bestPoints(list, []).map(p => p.offsetSeconds / 60)).toEqual([60, 97, 100])
  })
  it('names what each number counts, and never one it does not have', () => {
    expect(figureOf(strongestPoints(ranked, rollups, 1)[0]!, rollups)).toMatchObject({ value: '851', note: 'messages in the busiest minute', label: '851 messages', busiest: true })
    expect(figureOf(point(17), rollups).label).toBe('LOL ×90')
    expect(figureOf(point(17, { topEmotes: [], chatCountUnknown: true } as never), [])).toMatchObject({ value: '', note: 'Emote spike' })
  })
  it('plays each on the VOD’s own clock', () => {
    const stops = tourStops([point(0), point(20)], 300)
    expect(stops.map(stop => stop.point.offsetSeconds)).toEqual([1200])
    expect(stops[0]!.to - stops[0]!.from).toBeGreaterThanOrEqual(45)
    expect(stops[0]!.from).toBeLessThan(1200 - 300 + 60)
    expect(tourMinutes(stops)).toBeGreaterThanOrEqual(1)
  })
  it('says when the channel was last live', () => {
    expect(lastLive(payload, new Date(Date.parse('2026-12-28T14:00:00Z') + 3 * 86_400_000))).toBe('Last live 3 days ago · 4h 0m')
    expect(lastLive({ ...payload, startedAt: undefined, endedAt: undefined } as never)).toBe('')
    expect(formatSpan(38_991)).toBe('10h 49m')
  })
  it('tells a story only from three or more things it measured', () => {
    const rows = storyRows(payload, ranked, rollups)
    expect(rows.map(row => row.title)).toEqual(['It takes off', 'Chat at its loudest', 'Most people watching', 'Stream ends'])
    expect(rows.find(row => row.title === 'Most people watching')!.emote).toBeUndefined()
    expect(storyRows(payload, [], [])).toEqual([])
  })
  it('counts a watched part with both its ends', () => {
    expect([sawMinute([[0, 9]], 9), sawMinute([[0, 9]], 10)]).toEqual([true, false])
  })
})

describe('the cards', () => {
  let host: HTMLDivElement
  let root: Root
  beforeEach(() => { host = document.body.appendChild(document.createElement('div')); root = createRoot(host) })
  afterEach(() => { act(() => root.unmount()); host.remove(); vi.mocked(sendBackgroundMessage).mockReset(); vi.mocked(sendBackgroundMessage).mockImplementation(async () => ({ ok: false }) as never) })
  const draw = async (node: React.ReactNode) => { await act(async () => { root.render(node) }) }
  const button = (text: string) => [...host.querySelectorAll('button')].find(b => b.textContent!.includes(text))

  it('lists the five in order, and a row jumps to its minute', async () => {
    const input = props()
    await draw(<RecapCover {...input} />)
    expect([...host.querySelectorAll('.prb-li b')].map(b => b.textContent)).toEqual(['0:17:00', '0:23:00', '1:34:00', '2:09:00 busiest', '3:40:00'])
    expect(host.querySelectorAll('.prb-li')[3]!.textContent).toContain('851 messages')
    expect(button('Watch')!.getAttribute('aria-label')).toBe('Watch the best 5')
    await act(async () => { host.querySelector<HTMLElement>('.prb-li')!.click() })
    expect(input.onJump).toHaveBeenCalledWith(ranked[0])
  })

  it('shows why a jump did not land', async () => {
    await draw(<RecapCover {...props({ onJump: async () => ({ ok: false, text: 'Close' }) })} />)
    await act(async () => { host.querySelector<HTMLElement>('.prb-li')!.click() })
    expect(host.querySelector('[role=status]')!.textContent).toBe('Close')
  })

  it('offers no Watch or Jump where there is no VOD', async () => {
    await draw(<RecapCover {...props({ vodPage: false, followVod: false, payload: { ...payload, vodId: undefined } })} />)
    expect(host.querySelector('.prb-mut')!.textContent).toMatch(/^Last live/)
    expect(host.querySelectorAll('.prb-li')).toHaveLength(5)
    expect(host.querySelector('button')).toBeNull()
  })

  it('opens the VOD from an offline channel page and leaves it a note', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const set = vi.fn(async () => undefined)
    vi.stubGlobal('chrome', { storage: { local: { set } } })
    await draw(<RecapCover {...props({ vodPage: false, followVod: false })} />)
    await act(async () => { button('Watch')!.click() })
    expect(open.mock.calls[0]![0]).toMatch(/^https:\/\/www\.twitch\.tv\/videos\/2967923651\?t=/)
    expect(set).toHaveBeenCalledWith({ 'sp.bestTour.v1': expect.objectContaining({ vodId: '2967923651' }) })
    vi.unstubAllGlobals(); open.mockRestore()
  })

  it('says once how many of the five were seen, then makes way by itself', async () => {
    vi.useFakeTimers()
    vi.mocked(sendBackgroundMessage).mockResolvedValue({ type: 'MOMENT_CAPTURE', enabled: true, epoch: 1, watched: [[0, 30], [120, 130]] } as never)
    await draw(<RecapCover {...props()} />)
    expect(vi.mocked(sendBackgroundMessage)).toHaveBeenCalledWith({ type: 'MOMENT_CAPTURE', action: 'watched', stream: '322042621792' })
    expect(host.querySelector('[data-recap-brief]')!.textContent).toMatch(/^3 of 5big minutes seenCatch up · \d min$/)
    const seen = () => [...host.querySelectorAll('.prb-li')].map(row => row.textContent!.includes('seen'))
    expect(seen()).toEqual([true, true, false, true, false])
    // Held while they are on it.
    act(() => host.querySelector<HTMLElement>('[data-recap-brief] button')!.focus())
    await act(async () => { vi.advanceTimersByTime((BRIEF_SECONDS + 5) * 1000) })
    expect(host.querySelector('[data-recap-brief]')).toBeTruthy()
    act(() => (document.activeElement as HTMLElement).blur())
    await act(async () => { vi.advanceTimersByTime(BRIEF_SECONDS * 1000) })
    expect(host.querySelector('[data-recap-brief]')).toBeNull()
    expect(host.querySelector('h3')!.textContent).toBe('The best 5')
    expect(seen()).toEqual([true, true, false, true, false])
    // Not a second time for the same stream.
    act(() => root.unmount()); root = createRoot(host)
    await draw(<RecapCover {...props()} />)
    expect(host.querySelector('[data-recap-brief]')).toBeNull()
    vi.useRealTimers()
  })

  it.each([['History is off', { enabled: false, watched: [] }], ['nothing was watched', { enabled: true, watched: [] }], ['all of it was watched', { enabled: true, watched: [[0, 239]] }]])('gives no brief when %s', async (_, reply) => {
    vi.mocked(sendBackgroundMessage).mockResolvedValue(reply as never)
    await draw(<RecapCover {...props({ payload: { ...payload, streamId: '1' } })} />)
    expect(host.querySelector('[data-recap-brief]')).toBeNull()
    expect(host.textContent).not.toContain('History')
  })

  it('draws the story as a list, each measured minute a jump', async () => {
    const input = props()
    await draw(<RecapStory {...input} />)
    expect(host.querySelectorAll('ol > li')).toHaveLength(4)
    expect(host.querySelector('[data-lead]')!.textContent).toContain('Chat at its loudest')
    expect(host.querySelectorAll('button.prb-ev')).toHaveLength(3)
    await act(async () => { host.querySelector<HTMLElement>('button.prb-ev')!.click() })
    expect(input.onJump).toHaveBeenCalledTimes(1)
  })
})

describe('the note a channel page leaves its VOD', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('is read once, only by that VOD, for two minutes', async () => {
    const kept: Record<string, unknown> = {}
    vi.stubGlobal('chrome', { storage: { local: { get: async (k: string) => ({ [k]: kept[k] }), set: async (v: object) => { Object.assign(kept, v) }, remove: async (k: string) => { delete kept[k] } } } })
    await leaveTourNote('1', 1000)
    expect(await takeTourNote('2', 1001)).toBe(false)
    expect(await takeTourNote('1', 1001)).toBe(true)
    expect(await takeTourNote('1', 1002)).toBe(false)
    await leaveTourNote('1', 1000)
    expect(await takeTourNote('1', 200_000)).toBe(false)
  })
})
