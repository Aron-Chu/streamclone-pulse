// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import type { ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'
import type { RecapCoverProps } from '../src/shared/recapBestContract.ts'
import type { UsualMinute } from '../src/ui/mostReacted.ts'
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
const usual: UsualMinute = { chat: 200, emotes: 50, minutes: 200 }
/** The list as StreamRecapSection hands it over: nothing picked. */
const listProps = (extra: Partial<RecapCoverProps> = {}): RecapCoverProps => ({
  ...props(),
  items: ranked.map(point => ({ key: `moment:${point.offsetSeconds}`, point })),
  usual,
  selectedKey: null,
  card: { id: 'card', point: null, backendUrl: 'https://api.example.test', onJump: vi.fn(async () => ({ ok: true, text: '' })), onAnalytics: vi.fn(), onClear: vi.fn() },
  onSelect: vi.fn(),
  onHighlight: vi.fn(),
  ...extra,
})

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

  it('lists the five in order with why each ranked, and a row picks its moment', async () => {
    const input = listProps()
    await draw(<RecapCover {...input} />)
    expect([...host.querySelectorAll('.prb-li b')].map(b => b.textContent)).toEqual(['0:17:00', '0:23:00', '1:34:00', '2:09:00 busiest', '3:40:00'])
    expect([...host.querySelectorAll('.prb-li .prb-mut')].map(line => line.textContent)).toEqual(['6.0× usual emotes', '6.0× usual emotes', '6.0× usual emotes', '4.3× usual chat', '6.0× usual emotes'])
    expect(host.querySelector('h3')!.textContent).toBe('Top moments')
    expect(host.querySelector('.prb-head .prb-mut')!.textContent).toMatch(/^The best 5 take \d+ min$/)
    expect(button('Watch')!.textContent).toBe('Watch best 5')
    await act(async () => { host.querySelector<HTMLElement>('.prb-li')!.click() })
    expect(input.onSelect).toHaveBeenCalledWith(`moment:${17 * 60}`, ranked[0])
    // Chat's busiest minute, which the ranking left out, is picked as the chart picks it.
    await act(async () => { host.querySelectorAll<HTMLElement>('.prb-li')[3]!.click() })
    expect(input.onSelect).toHaveBeenLastCalledWith(`bucket:${129 * 60}`, expect.objectContaining({ offsetSeconds: 129 * 60 }))
  })

  it('opens the picked moment’s card above the list; its row again closes it', async () => {
    const input = listProps()
    const card = { ...input.card, point: ranked[1]! }
    await draw(<RecapCover {...input} selectedKey={`moment:${94 * 60}`} card={card} />)
    const row = host.querySelector<HTMLElement>('.prb-li[aria-pressed="true"]')!
    expect(row.textContent).toContain('1:34:00')
    const inspector = host.querySelector('[data-moment-inspector-action="jump"]')!
    expect(inspector.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await act(async () => { row.click() })
    expect(card.onClear).toHaveBeenCalledTimes(1)
    expect(input.onSelect).not.toHaveBeenCalled()
  })

  it('keeps the rest behind Show more, and sorts what it lists', async () => {
    await draw(<RecapCover {...listProps()} />)
    const times = () => [...host.querySelectorAll('.prb-li b')].map(b => b.textContent!.split(' ')[0])
    expect(button('Show')!.textContent).toBe('Show 2 more moments›')
    await act(async () => { button('Show')!.click() })
    expect(times()).toEqual(['0:17:00', '0:23:00', '1:30:00', '1:34:00', '2:09:00', '2:30:00', '3:40:00'])
    expect(button('Show')!.getAttribute('aria-expanded')).toBe('true')
    const sort = host.querySelector<HTMLElement>('[aria-label="Sort top moments"]')!
    expect(sort.textContent).toContain('In order')
    await act(async () => { sort.click() })
    await act(async () => { [...document.querySelectorAll<HTMLElement>('[role=option]')].find(o => o.textContent!.includes('Chat activity'))!.click() })
    expect(times()[0]).toBe('2:09:00')
    await act(async () => { button('Show less')!.click() })
    expect(times()).toHaveLength(5)
  })

  it('keeps the button under the focus when the only moment past the first ones is picked', async () => {
    const points = ranked.slice(0, 5)
    const input = listProps({ points, items: points.map(point => ({ key: `moment:${point.offsetSeconds}`, point })) })
    await draw(<RecapCover {...input} />)
    const more = button('Show')!
    expect(more.textContent).toContain('Show 1 more')
    await act(async () => { more.click() })
    const shown = [...host.querySelectorAll('.prb-li b')].map(b => b.textContent!.split(' ')[0])
    expect(shown).toHaveLength(6)
    await act(async () => { more.click() })
    const first = [...host.querySelectorAll('.prb-li b')].map(b => b.textContent!.split(' ')[0])
    expect(first).toHaveLength(5)
    const last = points.find(point => !first.includes(`${Math.floor(point.offsetSeconds / 3600)}:${String(point.offsetSeconds / 60 % 60).padStart(2, '0')}:00`))!
    // Picked on the chart: it joins the closed list, and the button offers to close it again.
    const card = { ...input.card, point: last }
    await draw(<RecapCover {...input} selectedKey={`moment:${last.offsetSeconds}`} card={card} />)
    expect(host.querySelectorAll('.prb-li')).toHaveLength(6)
    expect(more.textContent).toContain('Show less')
    expect(more.getAttribute('aria-expanded')).toBe('true')
    more.focus()
    await act(async () => { more.click() })
    expect(card.onClear).toHaveBeenCalledTimes(1)
    await draw(<RecapCover {...input} />)
    expect(host.querySelectorAll('.prb-li')).toHaveLength(5)
    expect(document.activeElement).toBe(more)
    expect(more.getAttribute('aria-expanded')).toBe('false')
  })

  it('offers no Watch where there is no VOD', async () => {
    await draw(<RecapCover {...listProps({ vodPage: false, followVod: false, payload: { ...payload, vodId: undefined } })} />)
    expect(host.querySelector('.prb-mut')!.textContent).toMatch(/^Last live/)
    expect(host.querySelectorAll('.prb-li')).toHaveLength(5)
    expect(button('Watch')).toBeUndefined()
    expect(host.textContent).not.toContain('take')
  })

  it('opens the VOD from an offline channel page and leaves it a note', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const set = vi.fn(async () => undefined)
    vi.stubGlobal('chrome', { storage: { local: { set } } })
    await draw(<RecapCover {...listProps({ vodPage: false, followVod: false })} />)
    await act(async () => { button('Watch')!.click() })
    expect(open.mock.calls[0]![0]).toMatch(/^https:\/\/www\.twitch\.tv\/videos\/2967923651\?t=/)
    expect(set).toHaveBeenCalledWith({ 'sp.bestTour.v1': expect.objectContaining({ vodId: '2967923651' }) })
    vi.unstubAllGlobals(); open.mockRestore()
  })

  it('says once how many of the five were seen, then makes way by itself', async () => {
    vi.useFakeTimers()
    vi.mocked(sendBackgroundMessage).mockResolvedValue({ type: 'MOMENT_CAPTURE', enabled: true, epoch: 1, watched: [[0, 30], [120, 130]] } as never)
    await draw(<RecapCover {...listProps()} />)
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
    expect(host.querySelector('h3')!.textContent).toBe('Top moments')
    expect(seen()).toEqual([true, true, false, true, false])
    // Not a second time for the same stream.
    act(() => root.unmount()); root = createRoot(host)
    await draw(<RecapCover {...listProps()} />)
    expect(host.querySelector('[data-recap-brief]')).toBeNull()
    vi.useRealTimers()
  })

  it.each([['History is off', { enabled: false, watched: [] }], ['nothing was watched', { enabled: true, watched: [] }], ['all of it was watched', { enabled: true, watched: [[0, 239]] }]])('gives no brief when %s', async (_, reply) => {
    vi.mocked(sendBackgroundMessage).mockResolvedValue(reply as never)
    await draw(<RecapCover {...listProps({ payload: { ...payload, streamId: '1' } })} />)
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
