import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizePublicHub } from '../src/lib/publicHub'
import type { PortalStreamMinutesResponse } from '../src/lib/figmaSessionAnalytics'

// The open row's one read is the stream page's own client; here it answers with made-up minutes.
const { fetchMinutes } = vi.hoisted(() => ({ fetchMinutes: vi.fn<(streamId: string) => Promise<PortalStreamMinutesResponse | null>>() }))
vi.mock('../src/lib/figmaSessionAnalytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/figmaSessionAnalytics')>()),
  fetchPortalStreamMinutes: (id: string) => fetchMinutes(id),
}))

const { HubV5Channels } = await import('../src/ui/components/hub/v5/HubV5Channels')
const { formatHubTrend, isHubTrendUp } = await import('../src/ui/components/hub/v5/hubV5Model')

// The hub's 24h answer of 2026-10-30 07:19Z (8 live channels), as the other Channels tests read it.
const hub = normalizePublicHub(JSON.parse(readFileSync(resolve(__dirname, 'fixtures/hub_screener_down_20261030.json'), 'utf8')))
const live = hub.liveChannels
const ROW_H = 40

type Call = { el: Element; frames: Keyframe[]; timing: KeyframeAnimationOptions }
let calls: Call[] = []
const offsetTop = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetTop')
beforeAll(() => {
  // jsdom has no PointerEvent: a mouse event that carries pointerType stands in, so a tap has its position
  if (typeof window.PointerEvent === 'undefined') {
    class TestPointerEvent extends MouseEvent {
      pointerType: string
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init)
        this.pointerType = init.pointerType ?? 'mouse'
      }
    }
    ;(window as unknown as { PointerEvent: unknown }).PointerEvent = TestPointerEvent
  }
  // jsdom lays nothing out: a row's top is its index times one row's height
  Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
    configurable: true,
    get(this: HTMLElement) {
      return this.tagName === 'TR' && this.parentElement ? Array.from(this.parentElement.children).indexOf(this) * ROW_H : 0
    },
  })
  ;(Element.prototype as unknown as { animate: unknown }).animate = function (this: Element, frames: Keyframe[], timing: KeyframeAnimationOptions) {
    calls.push({ el: this, frames, timing })
    return {} as Animation
  }
})
afterAll(() => {
  if (offsetTop) Object.defineProperty(HTMLElement.prototype, 'offsetTop', offsetTop)
  delete (Element.prototype as unknown as { animate?: unknown }).animate
})
beforeEach(() => { fetchMinutes.mockReset() })
afterEach(() => {
  cleanup()
  calls = []
  vi.unstubAllGlobals()
})

const table = () => (
  <MemoryRouter>
    <HubV5Channels live={live} poolSize={500} nowMs={Date.parse(hub.generatedAt)} game={null} onClearGame={() => {}} windowKey="24h" />
  </MemoryRouter>
)
const logins = () => Array.from(document.querySelectorAll<HTMLTableRowElement>('tbody tr[data-login]')).map((tr) => tr.dataset.login)
const rowOf = (login: string) => document.querySelector<HTMLTableRowElement>(`tbody tr[data-login="${login}"]`)!
const arrowOf = (login: string) => within(rowOf(login)).getByRole('button', { name: /^Last 30 minutes of / })

/** 30 made-up closed minutes ending at 07:19 UTC, one not measured, as the backend's minutes route sends them. */
function reply(over: Partial<PortalStreamMinutesResponse> = {}): PortalStreamMinutesResponse {
  const started = Date.parse('2026-10-30T05:00:00Z')
  const last = (Date.parse('2026-10-30T07:18:00Z') - started) / 1000
  const minutes = Array.from({ length: 30 }, (_, i) => {
    const offsetSeconds = last - (29 - i) * 60
    if (i === 12) return { offsetSeconds, missing: true }
    return { offsetSeconds, viewerLatest: 40_000 + i * 10, viewerSamples: 4, chatCount: 200 + i, totalEmoteCount: 50 + i } as PortalStreamMinutesResponse['minutes'][number]
  })
  return { streamId: 's', channel: 'xqc', startedAt: new Date(started).toISOString(), minutes, updatedAt: Date.parse('2026-10-30T07:19:20Z'), ...over }
}

describe('Channels: the C1 columns and chips (real products board, 29 Nov)', () => {
  it('puts Emotes/min right after Chat/min, then Activity change, each a sort button, and vs usual last', () => {
    render(table())
    const heads = screen.getAllByRole('columnheader').map((th) => th.textContent)
    expect(heads).toEqual(['Channel', 'Game', 'Viewers', 'Chat/min', 'Emotes/min', 'Activity change', 'vs usual(the channel’s own average)'])
    expect(screen.getByRole('button', { name: 'Emotes/min' })).toBeTruthy()
    // Activity change says what it covers to a screen reader and on hover, not "Last 5 min"
    const trend = screen.getByRole('button', { name: 'Activity change' })
    expect(trend.getAttribute('aria-describedby')).toBe('hv5-ch5-tr-covers')
    expect(document.getElementById('hv5-ch5-tr-covers')!.textContent).toMatch(/compares chat and emotes in the last 5 minutes with the 5 minutes before/)
    expect(trend.getAttribute('title')).toMatch(/until it has 4 minutes/)
    expect(document.body.textContent).not.toMatch(/Last 5 min/)
  })

  it('sorts Emotes/min and Activity change from their headers, missing values last', () => {
    render(table())
    fireEvent.click(screen.getByRole('button', { name: 'Emotes/min' }))
    expect(logins().slice(0, 3)).toEqual(['aldo_geo', 'supertf', 'yuyuta0702'])
    fireEvent.click(screen.getByRole('button', { name: 'Activity change' }))
    expect(logins().slice(0, 6)).toEqual(['xqc', 'summit1g', 'yuyuta0702', 'supertf', 'yourragegaming', 'aldo_geo'])
    expect(logins().slice(6).sort()).toEqual(['astana666santa', 'hazlanz'])
    // the arrow is hidden; the words are said (aria-label on a plain span isn't read)
    expect(within(rowOf('xqc')).getByText('activity up 171%').className).toBe('hv5-vh')
    expect(rowOf('xqc').querySelector('.hv5-ch5-tr [aria-hidden="true"]')!.textContent).toBe('▲ 171%')
    expect(rowOf('xqc').querySelector('.hv5-ch5-tr.up')).toBeTruthy()
    expect(rowOf('yourragegaming').querySelector('.hv5-ch5-tr.up')).toBeNull()
  })

  it('offers Picking up as a chip: Activity change high to low, pressed, and the rows slide to their places', () => {
    render(table())
    const chips = within(screen.getByRole('group', { name: 'Sort channels' })).getAllByRole('button')
    expect(chips.map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['Most watched', 'true'], ['Most chat', 'false'], ['Picking up', 'false']])
    const before = logins()
    fireEvent.click(screen.getByRole('button', { name: 'Picking up' }))
    expect(logins()[0]).toBe('xqc')
    expect(screen.getByRole('button', { name: 'Picking up' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Most watched' }).getAttribute('aria-pressed')).toBe('false')
    // every row that changed place slides from where it was, in 620 ms
    const moved = calls.filter((c) => String(c.frames[0]?.transform ?? '').startsWith('translateY'))
    const changed = logins().filter((login, i) => before[i] !== login)
    expect(moved.map((c) => (c.el as HTMLElement).dataset.login).sort()).toEqual(changed.sort())
    expect(moved.every((c) => c.timing.duration === 620)).toBe(true)
  })

  it('shows a dash for Activity change under 10 chat a minute and sorts it last, so a few messages can’t top Picking up', () => {
    // hosted, 29 Nov: 12 rows read exactly +100% on 0.03–0.91 chat/min
    // this hub's 5-minute counts are down, so Chat/min shows each row's recent average: 0.4 here
    const quiet = live.map((c) => (c.login === 'xqc' ? { ...c, chatPerMin: 0.4, trendPct: 100 } : c))
    render(<MemoryRouter><HubV5Channels live={quiet} poolSize={500} game={null} onClearGame={() => {}} windowKey="24h" /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Picking up' }))
    expect(logins()[0]).toBe('summit1g')
    expect(logins().slice(5).sort()).toEqual(['astana666santa', 'hazlanz', 'xqc'])
    const cell = rowOf('xqc').querySelector('td.c-trend')!
    expect(cell.textContent).toBe('—too little chat to compare')
    expect(rowOf('hazlanz').querySelector('td.c-trend')!.textContent).toBe('—viewers only')
  })

  it('judges that dash on the Chat/min the row shows, not the longer average (the review, 29 Nov)', () => {
    // quiet for half an hour, busy now: the 35-minute average is 0.5, the last 5 minutes 30 a minute
    // xqc has a full 5-minute count, so Chat/min shows that count for every row
    const woke = live.map((c) => (c.login === 'xqc'
      ? { ...c, chatPerMin: 0.5, screenerV1: { ...c.screenerV1!, currentWindow: { ...c.screenerV1!.currentWindow!, measuredMinutes: 5 }, chat: { ...c.screenerV1!.chat!, currentPerMin: 30 } } }
      : c))
    render(<MemoryRouter><HubV5Channels live={woke} poolSize={500} game={null} onClearGame={() => {}} windowKey="24h" /></MemoryRouter>)
    const cell = rowOf('xqc').querySelector('td.c-trend')!
    expect(cell.querySelector('[aria-hidden="true"]')!.textContent).toBe('▲ 171%')
  })

  it('shows a dash with Chat/min’s reason for a young stream, not a change from a part-filled average (round 2, 29 Nov)', () => {
    // summit1g has a full 5-minute count, so Chat/min shows those counts; xqc began 3 minutes ago
    const young = live.map((c) => {
      if (c.login === 'summit1g') return { ...c, screenerV1: { ...c.screenerV1!, currentWindow: { ...c.screenerV1!.currentWindow!, measuredMinutes: 5 }, chat: { ...c.screenerV1!.chat!, currentPerMin: 40 } } }
      if (c.login === 'xqc') return { ...c, chatPerMin: 4, trendPct: 100, screenerV1: { ...c.screenerV1!, reason: 'window_incomplete', currentWindow: { ...c.screenerV1!.currentWindow!, measuredMinutes: 3 }, chat: { ...c.screenerV1!.chat!, reason: 'window_incomplete', currentPerMin: null } } }
      return c
    })
    render(<MemoryRouter><HubV5Channels live={young as never} poolSize={500} game={null} onClearGame={() => {}} windowKey="24h" /></MemoryRouter>)
    expect(rowOf('xqc').querySelector('td.c-trend')!.textContent).toBe('—no full 5 minutes yet')
  })

  it('colours a change up as the figure reads, rounded', () => {
    expect(formatHubTrend(9.6)).toBe('▲ 10%')
    expect(isHubTrendUp(9.6)).toBe(true)
    expect(isHubTrendUp(9.4)).toBe(false)
  })

  it('snaps a chip sort with reduced motion', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }))
    render(table())
    fireEvent.click(screen.getByRole('button', { name: 'Picking up' }))
    expect(logins()[0]).toBe('xqc')
    expect(calls).toEqual([])
  })
})

describe('Channels: the arrow opens a stream’s last 30 minutes (C1)', () => {
  // the page's clock 10 s after the made-up reply was written, so its newest minute is "now"
  beforeEach(() => { vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-30T07:19:30Z')) })
  afterEach(() => { vi.restoreAllMocks() })

  it('keeps the name a link and gives each row a separate arrow with aria-expanded and aria-controls', () => {
    fetchMinutes.mockResolvedValue(reply())
    render(table())
    const link = within(rowOf('xqc')).getByRole('link')
    expect(link.getAttribute('href')).toMatch(/xqc/)
    fireEvent.click(link)
    expect(document.querySelector('.hv5-ch5-otr')).toBeNull()
    expect(fetchMinutes).not.toHaveBeenCalled()
    const arrow = arrowOf('xqc')
    expect(arrow.className).toContain('hv5-ib')
    expect(arrow.getAttribute('aria-expanded')).toBe('false')
    // it points at the open row only while that row exists
    expect(arrow.getAttribute('aria-controls')).toBeNull()
    fireEvent.click(arrow)
    expect(arrowOf('xqc').getAttribute('aria-controls')).toBe('hv5-ch5-open-xqc')
    expect(document.getElementById('hv5-ch5-open-xqc')).toBeTruthy()
  })

  it('reads the minutes once per open, shows them, and closes on a second press', async () => {
    fetchMinutes.mockResolvedValue(reply())
    render(table())
    fireEvent.click(arrowOf('xqc'))
    expect(arrowOf('xqc').getAttribute('aria-expanded')).toBe('true')
    const region = document.getElementById('hv5-ch5-open-xqc')!
    expect(region.textContent).toContain('Loading the last 30 minutes…')
    await act(async () => {})
    expect(fetchMinutes).toHaveBeenCalledTimes(1)
    expect(fetchMinutes).toHaveBeenCalledWith(live.find((c) => c.login === 'xqc')!.streamId)
    expect(region.textContent).toContain('Viewers 40,290, up 1% on 29 minutes')
    // the row above is a 5-minute average, so this names its own minute
    expect(region.textContent).toContain('Latest minute: chat 229/min, emotes 79/min')
    // the open row sits right under its channel and its lines are drawn (one gap: two runs on each line)
    expect(rowOf('xqc').nextElementSibling!.className).toBe('hv5-ch5-otr')
    expect(rowOf('xqc').nextElementSibling!.querySelector('td')!.colSpan).toBe(6)
    const chat = region.querySelector<SVGPathElement>('.hv5-cm-ln.ch')!.getAttribute('d')!
    expect(chat.match(/M/g)).toHaveLength(2)
    fireEvent.click(arrowOf('xqc'))
    expect(document.getElementById('hv5-ch5-open-xqc')).toBeNull()
    fireEvent.click(arrowOf('xqc'))
    await act(async () => {})
    expect(fetchMinutes).toHaveBeenCalledTimes(2)
  })

  it('spans only the columns a phone shows, so the hidden ones never come back', () => {
    fetchMinutes.mockResolvedValue(reply())
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('max-width: 719px'), media: q, addEventListener() {}, removeEventListener() {} }))
    render(table())
    fireEvent.click(arrowOf('xqc'))
    // Channel, Viewers, Chat/min and vs usual: Game and Emotes/min are hidden there
    expect(rowOf('xqc').nextElementSibling!.querySelector('td')!.colSpan).toBe(4)
  })

  it('spans one column fewer in a narrow window, where the game rides under the name', () => {
    fetchMinutes.mockResolvedValue(reply())
    const at = (width: number) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: width <= Number(/max-width: (\d+)px/.exec(q)?.[1] ?? 0), media: q, addEventListener() {}, removeEventListener() {} }))
    for (const [width, columns] of [[1440, 6], [860, 6], [859, 5], [720, 5], [719, 4], [375, 4], [374, 3], [320, 3]] as const) {
      at(width)
      render(table())
      fireEvent.click(arrowOf('xqc'))
      expect(rowOf('xqc').nextElementSibling!.querySelector('td')!.colSpan, `${width} px`).toBe(columns)
      cleanup()
    }
  })

  it('leaves Emotes/min out while no channel has a count, and keeps it while one does', () => {
    const heads = () => screen.getAllByRole('columnheader').map((th) => th.textContent)
    const none = live.map((c) => ({ ...c, emotesPerMin: undefined, screenerV1: undefined }))
    const of = (rows: typeof live) => (
      <MemoryRouter>
        <HubV5Channels live={rows} poolSize={500} nowMs={Date.parse(hub.generatedAt)} game={null} onClearGame={() => {}} windowKey="24h" />
      </MemoryRouter>
    )
    fetchMinutes.mockResolvedValue(reply())
    const view = render(of(none))
    expect(document.querySelector('table.hv5-ch5')!.classList.contains('no-emotes')).toBe(true)
    fireEvent.click(arrowOf('xqc'))
    expect(rowOf('xqc').nextElementSibling!.querySelector('td')!.colSpan).toBe(5)
    view.rerender(of(live))
    expect(document.querySelector('table.hv5-ch5')!.classList.contains('no-emotes')).toBe(false)
    expect(heads()).toContain('Emotes/min')
  })

  it('has one change column: vs usual, or the activity change while Picking up sorts by it (Hub parts, 30 Dec)', () => {
    render(table())
    const grid = () => document.querySelector('table.hv5-ch5')!
    expect(grid().getAttribute('data-hp-sort')).not.toBe('trend')
    fireEvent.click(screen.getByRole('button', { name: 'Picking up' }))
    expect(grid().getAttribute('data-hp-sort')).toBe('trend')
  })

  it('stays under its channel through a sort', async () => {
    fetchMinutes.mockResolvedValue(reply())
    render(table())
    fireEvent.click(arrowOf('summit1g'))
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Picking up' }))
    expect(rowOf('summit1g').nextElementSibling!.querySelector('#hv5-ch5-open-summit1g')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Viewers' }))
    expect(rowOf('summit1g').nextElementSibling!.querySelector('#hv5-ch5-open-summit1g')).toBeTruthy()
    expect(fetchMinutes).toHaveBeenCalledTimes(1)
  })

  it('moves one minute cursor with the arrow keys and a tap, with a readout', async () => {
    fetchMinutes.mockResolvedValue(reply())
    render(table())
    fireEvent.click(arrowOf('xqc'))
    await act(async () => {})
    const chart = screen.getByRole('slider', { name: /xQc|xqc/ })
    expect(chart.tabIndex).toBe(0)
    const read = () => document.querySelector('.hv5-cm-read')!.textContent
    expect(read()).toMatch(/Point at the lines/)
    chart.focus()
    fireEvent.keyDown(chart, { key: 'ArrowLeft' })
    expect(chart.getAttribute('aria-valuenow')).toBe('28')
    expect(read()).toMatch(/^1 min ago · 40,280 viewers · 228 chat\/min · 78 emotes\/min$/)
    fireEvent.keyDown(chart, { key: 'Home' })
    expect(chart.getAttribute('aria-valuenow')).toBe('0')
    fireEvent.keyDown(chart, { key: 'ArrowLeft' })
    expect(chart.getAttribute('aria-valuenow')).toBe('0')
    // the minute that was not measured says so, never a zero
    for (let i = 0; i < 12; i++) fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(read()).toBe('17 min ago · viewers not measured · chat/min not measured · emotes/min not measured')
    expect(chart.getAttribute('aria-valuetext')).toBe(read())
    fireEvent.keyDown(chart, { key: 'End' })
    expect(read()).toMatch(/^Now · /)
    // a tap at a quarter of the way along puts the cursor there and keeps it
    const plot = chart.querySelector<HTMLElement>('.hv5-cm-pl')!
    plot.getBoundingClientRect = () => ({ left: 100, width: 290, top: 0, height: 56, right: 390, bottom: 56, x: 100, y: 0, toJSON() {} })
    fireEvent.pointerDown(chart, { clientX: 100 + 290 * 0.25, pointerType: 'touch' })
    expect(chart.getAttribute('aria-valuenow')).toBe('7')
    fireEvent.pointerLeave(chart, { pointerType: 'touch' })
    expect(chart.getAttribute('aria-valuenow')).toBe('7')
    expect(chart.querySelectorAll('.hv5-cm-rule')).toHaveLength(2)
  })

  it('says so when the read fails, finds no minutes, or the row has no stream', async () => {
    fetchMinutes.mockResolvedValueOnce(null)
    render(table())
    fireEvent.click(arrowOf('xqc'))
    await act(async () => {})
    expect(document.getElementById('hv5-ch5-open-xqc')!.textContent).toContain('This stream’s minutes can’t be read right now.')
    fetchMinutes.mockResolvedValueOnce(reply({ minutes: [] }))
    fireEvent.click(arrowOf('summit1g'))
    await act(async () => {})
    expect(document.getElementById('hv5-ch5-open-summit1g')!.textContent).toContain('No minutes recorded for this stream yet.')
    cleanup()
    const noStream = live.map((c) => (c.login === 'xqc' ? { ...c, streamId: undefined } : c))
    render(<MemoryRouter><HubV5Channels live={noStream} poolSize={500} game={null} onClearGame={() => {}} windowKey="24h" /></MemoryRouter>)
    fireEvent.click(arrowOf('xqc'))
    expect(document.getElementById('hv5-ch5-open-xqc')!.textContent).toContain('isn’t matched yet')
    expect(fetchMinutes).toHaveBeenCalledTimes(2)
  })

  it('names the latest minute’s time when the minutes are more than about two minutes old', async () => {
    // the server wrote this reply at 07:30, eleven minutes after its newest minute ended (collection stopped)
    fetchMinutes.mockResolvedValue(reply({ updatedAt: Date.parse('2026-10-30T07:30:00Z') }))
    vi.mocked(Date.now).mockReturnValue(Date.parse('2026-10-30T07:30:00Z'))
    render(table())
    fireEvent.click(arrowOf('xqc'))
    await act(async () => {})
    const region = document.getElementById('hv5-ch5-open-xqc')!
    expect(region.querySelector('.hv5-cm-to')!.textContent).toMatch(/latest minute \d{1,2}:18/)
    expect(region.querySelector('.hv5-cm-ax')!.textContent).not.toContain('now')
  })

  it('still says "now" for fresh minutes when the viewer’s clock runs minutes fast (the review, 29 Nov)', async () => {
    fetchMinutes.mockResolvedValue(reply())
    vi.mocked(Date.now).mockReturnValue(Date.parse('2026-10-30T07:24:30Z'))
    render(table())
    fireEvent.click(arrowOf('xqc'))
    await act(async () => {})
    const region = document.getElementById('hv5-ch5-open-xqc')!
    expect(region.querySelector('.hv5-cm-ax')!.textContent).toContain('now')
    expect(region.querySelector('.hv5-cm-to')).toBeNull()
  })

  it('stops calling the newest minute "now" while the row stays open past about two and a half minutes', async () => {
    fetchMinutes.mockResolvedValue(reply())
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      render(table())
      fireEvent.click(arrowOf('xqc'))
      await act(async () => {})
      const region = document.getElementById('hv5-ch5-open-xqc')!
      expect(region.querySelector('.hv5-cm-ax')!.textContent).toContain('now')
      expect(region.querySelector('.hv5-cm-to')).toBeNull()
      // the minutes are not read again; the clock moves on to 07:22, three minutes after the newest one ended
      vi.mocked(Date.now).mockReturnValue(Date.parse('2026-10-30T07:22:00Z'))
      act(() => { vi.advanceTimersByTime(15_000) })
      expect(region.querySelector('.hv5-cm-to')!.textContent).toMatch(/latest minute \d{1,2}:18/)
      expect(region.querySelector('.hv5-cm-ax')!.textContent).not.toContain('now')
      expect(fetchMinutes).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})
