// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import type { PulsePayload } from '../src/shared/messages.ts'
import { RecapCover } from '../src/ui/recapBest/RecapCover.tsx'
import { StreamRecapSection } from '../src/ui/StreamRecapSection.tsx'
import { MOMENT_CARD_GAME_LINE_HEIGHT, MOMENT_CARD_HEIGHT } from '../src/ui/momentCardLayout.ts'
import { rollupToRecapHeatPoint } from '../src/ui/recapChartPeaks.ts'
import { buildRecapEmoteCatalog } from '../src/ui/recapEmotes.ts'
import type { RecapUiState } from '../src/ui/recapUiState.ts'

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async () => ({ type: 'BOOKMARKS', items: [] })),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Replay uses live's blocks: a card of the figures and the chart, then Top moments. */
describe('Stream recap, laid out as live', () => {
  let reactRoot: Root | null = null
  afterEach(() => {
    act(() => reactRoot?.unmount())
    reactRoot = null
    document.body.replaceChildren()
  })

  const moments = Array.from({ length: 8 }, (_, index) => ({
    offsetSeconds: 300 + index * 420,
    score: 95 - index * 5,
    reasons: ['chat_spike'],
    chatCount: 400 - index * 10,
    emoteCount: 30,
  }))
  const payload = {
    login: 'test',
    streamId: 'stream-1',
    isLive: false,
    tracking: true,
    vodId: 'vod-1',
    startedAt: '2026-06-11T12:00:00.000Z',
    endedAt: '2026-06-11T13:00:00.000Z',
    rollups: Array.from({ length: 60 }, (_, minute) => ({ offsetSeconds: minute * 60, chatCount: 20, sevenTvEmoteCount: 2 })),
    lanes: { composite: [], chat: [], seventv: [] },
    peaks: [],
    topEmotes: [{ name: 'KEKW', count: 900, provider: 'bttv' }],
    recap: {
      streamId: 'stream-1',
      login: 'test',
      durationSeconds: 3600,
      totalMessages: 4000,
      peakChatPerMin: 90,
      topMoments: moments,
      topEmotes: [{ code: 'KEKW', count: 900, provider: 'bttv' }],
      clipCandidates: [],
    },
  } as unknown as PulsePayload
  // The same stream with no recap: the offline channel page's form.
  const offline = {
    ...payload,
    recap: undefined,
    peaks: moments.map(moment => ({ ...moment, dominantSignal: 'chat' })),
  } as unknown as PulsePayload
  const games = [
    { gameName: 'Just Chatting', offsetSeconds: 0, durationSeconds: 1800 },
    { gameName: 'Minecraft', offsetSeconds: 1800, durationSeconds: 1800 },
  ]

  function render(options: { vodPage?: boolean; shown?: PulsePayload; externalPoint?: LiveHeatPoint; uiState?: RecapUiState } = {}) {
    const element = document.createElement('div')
    document.body.append(element)
    reactRoot = createRoot(element)
    act(() => reactRoot!.render(
      <StreamRecapSection
        payload={options.shown ?? payload}
        backendUrl="https://api.example.test"
        uiState={options.uiState ?? 'ready'}
        isLive={false}
        vodPage={options.vodPage}
        externalPoint={options.externalPoint}
        onJump={() => undefined}
        onAnalytics={() => undefined}
      />,
    ))
    return element
  }
  const unmount = () => {
    act(() => reactRoot?.unmount())
    reactRoot = null
    document.body.replaceChildren()
  }
  const cards = (element: ParentNode) => [...element.querySelectorAll<HTMLElement>('section.pulse-section-card')]
  const rows = (element: ParentNode) => [...element.querySelectorAll<HTMLButtonElement>('.pulse-moment-row-button')]
  const times = (element: ParentNode) => rows(element).map(row => row.getAttribute('aria-label')!.match(/\d+:\d\d:\d\d/)![0])
  const click = (target: HTMLElement) => act(() => target.click())
  /** Turns Spikes on or off; they start off on every visit. */
  const setSpikes = (element: ParentNode, on: boolean) => {
    const toggle = element.querySelector<HTMLElement>('[data-chart-moment-toggle="true"]')!
    if ((toggle.getAttribute('aria-pressed') === 'true') !== on) click(toggle)
  }
  const figures = (element: ParentNode) => [...element.querySelectorAll('.pulse-metric')].map(metric => [
    metric.querySelector('.pulse-metric-label')!.textContent,
    metric.querySelector('.pulse-metric-value')!.textContent,
    metric.querySelector('.pulse-metric-meta')!.textContent,
  ])

  it('draws one form on the VOD page, the channel page and with no recap', () => {
    for (const [vodPage, shown] of [[true, payload], [false, payload], [false, offline]] as const) {
      const element = render({ vodPage, shown: { ...shown, games } as PulsePayload })
      const [recap, chart, top, ...rest] = cards(element)
      expect([recap!.querySelector('h3')!.textContent, top!.querySelector('h3')!.textContent, rest]).toEqual(['Stream recap', 'Top moments', []])
      // Both surfaces have a stats card followed by the same chart controls.
      expect(chart!.classList.contains('pulse-chart-island')).toBe(true)
      expect(recap!.querySelector('[data-chart-surface]')).toBeNull()
      expect(recap!.querySelector('[data-chart-legend]')).toBeNull()
      expect(element.textContent).not.toContain('Stream activity')
      const blocks = ['.pulse-metrics', '[data-chart-moment-toggle]', '[data-games-played]', '[data-chart-legend]', '[data-chart-surface]']
        .map(selector => element.querySelector(selector))
      expect(blocks.every(Boolean)).toBe(true)
      for (let index = 1; index < blocks.length; index += 1) {
        expect(blocks[index - 1]!.compareDocumentPosition(blocks[index]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      }
      expect(top!.querySelector('[data-pmf-list]')).not.toBeNull()
      // No catch-me-up summary, card meta, Analytics button, pins, subtitle or count.
      expect(element.querySelector('.pcu-sum, [data-pulse-section-meta], .pulse-recap-analytics-cta, [data-chart-pin]')).toBeNull()
      expect(element.textContent).not.toContain('Chat and emote spikes')
      expect(element.textContent).not.toMatch(/\d moments|messages/)
      unmount()
    }
  })

  it("shows the stream's messages, its busiest minute and its peak viewers, each peak at its minute", () => {
    // The recap's own peak, which no minute here holds, names no minute.
    expect(figures(render())).toEqual([
      ['Peak viewers', '—', 'No viewer data'],
      ['Peak chat/min', '90', ''],
      ['Messages', '4,000', '67 avg/min'],
    ])
    unmount()
    const busy = {
      ...offline,
      rollups: payload.rollups.map(rollup => ({
        ...rollup,
        chatCount: rollup.offsetSeconds === 420 ? 300 : 20,
        viewerCount: rollup.offsetSeconds === 2520 ? 500 : 100,
      })),
    } as PulsePayload
    expect(figures(render({ shown: busy }))).toEqual([
      ['Peak viewers', '500', 'at 0:42'],
      ['Peak chat/min', '300', 'about 0:07'],
      ['Messages', '1,480', '25 avg/min'],
    ])
  })

  // Guardrail policy, "Quiet, not recorded, unknown": with no recap peak, Peak
  // chat/min shows a measured 0 as 0, and never turns unread or left-out
  // minutes into one.
  it('shows Peak chat/min as 0 only when a minute measured it', () => {
    const peakChat = (rollups: Array<Record<string, unknown>>) => {
      const row = figures(render({ shown: { ...offline, rollups } as PulsePayload }))
        .find(([label]) => label === 'Peak chat/min')
      unmount()
      return row
    }
    const minutes = (rollup: Record<string, unknown>) =>
      Array.from({ length: 10 }, (_, minute) => ({ offsetSeconds: minute * 60, ...rollup }))
    expect(peakChat(minutes({ chatCount: 0, sevenTvEmoteCount: 0 }))).toEqual(['Peak chat/min', '0', ''])
    expect(peakChat(minutes({ chatCount: 0, sevenTvEmoteCount: 0, missing: true })))
      .toEqual(['Peak chat/min', '—', 'No chat read'])
    expect(peakChat(minutes({}))).toEqual(['Peak chat/min', '—', 'No chat data'])
    // An unread minute's stand-in count never becomes the peak.
    expect(peakChat([
      { offsetSeconds: 0, chatCount: 4, sevenTvEmoteCount: 0 },
      { offsetSeconds: 60, chatCount: 50, sevenTvEmoteCount: 0, missing: true },
    ])).toEqual(['Peak chat/min', '4', 'about 0:00'])
  })

  // The backend's recap sends a peak of 0 when it read no minute (it skips
  // unread ones), so that 0 counts only when a read minute backs it.
  it("trusts the recap's peak of 0 only when a minute was read", () => {
    const peakChat = (rollups: Array<Record<string, unknown>>) => {
      const shown = { ...payload, recap: { ...payload.recap!, peakChatPerMin: 0 }, rollups } as PulsePayload
      const row = figures(render({ shown })).find(([label]) => label === 'Peak chat/min')
      unmount()
      return row
    }
    const minutes = (rollup: Record<string, unknown>) =>
      Array.from({ length: 10 }, (_, minute) => ({ offsetSeconds: minute * 60, ...rollup }))
    expect(peakChat(minutes({ chatCount: 0, sevenTvEmoteCount: 0 }))).toEqual(['Peak chat/min', '0', ''])
    expect(peakChat(minutes({ chatCount: 0, sevenTvEmoteCount: 0, missing: true })))
      .toEqual(['Peak chat/min', '—', 'No chat read'])
    expect(peakChat(minutes({}))).toEqual(['Peak chat/min', '—', 'No chat data'])
  })

  // Audit findings 4 and 10: the average and the empty Top moments line count
  // only the minutes Pulse read, never unread minutes as quiet ones.
  const coverage = (over: Record<string, unknown>) => ({
    state: 'partial_tracking',
    coverageStartOffsetSeconds: 0,
    coverageEndOffsetSeconds: 3540,
    hasFullStreamCoverage: false,
    trackedFromStart: true,
    hasGaps: false,
    missingRanges: [],
    canBackfill: false,
    message: '',
    ...over,
  })
  // Missing ranges as the backend sends them: the first and last unread
  // minute, both included (pulse_coverage.go detectMissingRanges).
  const lateStart = coverage({
    coverageStartOffsetSeconds: 1800,
    trackedFromStart: false,
    hasGaps: true,
    missingRanges: [{ fromOffsetSeconds: 0, toOffsetSeconds: 1740 }],
  })
  // Minutes 20:00 to 29:00 unread: ten minutes.
  const midGap = coverage({ hasGaps: true, missingRanges: [{ fromOffsetSeconds: 1200, toOffsetSeconds: 1740 }] })
  const withCoverage = (shown: PulsePayload, over: Record<string, unknown>) => ({ ...shown, ...over }) as unknown as PulsePayload

  it('averages messages over the whole stream only when Pulse read all of it', () => {
    expect(figures(render({ shown: withCoverage(payload, { coverage: coverage({ hasFullStreamCoverage: true }) }) }))[2])
      .toEqual(['Messages', '4,000', '67 avg/min'])
    unmount()
    // Read from 0:30: 4,000 messages over the 30 minutes read.
    expect(figures(render({ shown: withCoverage(payload, { coverage: lateStart }) }))[2])
      .toEqual(['Messages', '4,000', '133 avg/min from 0:30'])
    unmount()
    // A 10-minute gap: 4,000 messages over the 50 minutes read.
    expect(figures(render({ shown: withCoverage(payload, { coverage: midGap }) }))[2])
      .toEqual(['Messages', '4,000', '80 avg/min, gaps left out'])
    unmount()
    // An older reply with only a start offset.
    expect(figures(render({ shown: withCoverage(payload, { coverageStartOffsetSeconds: 1800 }) }))[2])
      .toEqual(['Messages', '4,000', '133 avg/min from 0:30'])
  })

  it('says no moments only for the part of the stream Pulse read', () => {
    const quiet = (over: Record<string, unknown>) => withCoverage(payload, {
      ...over,
      peaks: [],
      recap: { ...payload.recap!, topMoments: [] },
    })
    const emptyText = (shown: PulsePayload) => {
      const text = render({ shown }).querySelector('.pulse-tm-status')?.textContent
      unmount()
      return text
    }
    expect(emptyText(quiet({ coverage: coverage({ hasFullStreamCoverage: true }) })))
      .toBe('No reaction momentsThere are no qualifying chat or emote moments in this stream.')
    expect(emptyText(quiet({ coverage: lateStart })))
      .toBe('No reaction momentsThere are no qualifying chat or emote moments in the part Pulse read (from 0:30).')
    expect(emptyText(quiet({ coverage: midGap })))
      .toBe('No reaction momentsThere are no qualifying chat or emote moments in the part Pulse read.')
  })

  it('lists five moments strongest first, with Sort on the title line, and Show more lists the rest', () => {
    const element = render()
    // My Moments joins Sort in the same controls where the panel provides bookmarks.
    const controls = cards(element)[2]!.querySelector('.pulse-section-title-row > .pulse-tm-controls')!
    expect(controls.querySelector('[role="combobox"][aria-label="Sort top moments"]')!.textContent).toContain('Strongest')
    expect(times(element)).toEqual(['0:05:00', '0:12:00', '0:19:00', '0:26:00', '0:33:00'])
    const more = element.querySelector<HTMLButtonElement>('.pulse-tm-more')!
    expect(more.textContent).toContain('Show 3 more moments')
    // Show more is the list's last row.
    expect(more.previousElementSibling!.hasAttribute('data-pmf-list')).toBe(true)
    click(more)
    expect(times(element)).toEqual(['0:05:00', '0:12:00', '0:19:00', '0:26:00', '0:33:00', '0:40:00', '0:47:00', '0:54:00'])
  })

  it('sorts by chat activity as live does', async () => {
    // Chat that grows through the stream: the latest moment has the most.
    const busier = { ...payload, rollups: payload.rollups.map(rollup => ({ ...rollup, chatCount: 20 + rollup.offsetSeconds / 60 })) } as PulsePayload
    const element = render({ shown: busier })
    // The options open in a portal placed by the trigger's box, inside the viewport.
    const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ x: 10, y: 10, top: 10, left: 10, bottom: 42, right: 210, width: 200, height: 32, toJSON() {} })
    Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 1000 })
    try {
      const trigger = element.querySelector<HTMLElement>('[role="combobox"][aria-label="Sort top moments"]')!
      await act(async () => { trigger.click() })
      const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(item => item.textContent?.startsWith('Chat activity'))!
      await act(async () => {
        option.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))
        option.click()
      })
    } finally {
      bounds.mockRestore()
      Reflect.deleteProperty(document.documentElement, 'clientWidth')
    }
    expect(times(element)).toEqual(['0:54:00', '0:47:00', '0:40:00', '0:33:00', '0:26:00'])
  })

  it('keeps the pick when a press lands on the still-opening card, and clears it outside', () => {
    const element = render({ vodPage: true })
    const row = rows(element)[0]!
    click(row)
    const press = (target: Element) => act(() => {
      target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, composed: true }))
    })
    // The animated clip path can expose the reserve behind the action buttons.
    press(element.querySelector('[data-top-moment-card] [data-moment-reserve]')!)
    expect(row.getAttribute('aria-pressed')).toBe('true')
    press(document.body)
    expect(row.getAttribute('aria-pressed')).toBe('false')
  })

  it('opens a picked row in the card above the rows, and closes it when picked again', () => {
    const element = render({ vodPage: true })
    const list = element.querySelector('[data-pmf-list]')!
    click(rows(element)[1]!)
    const card = element.querySelector('[data-top-moment-card="selected"]')!
    expect(card.textContent).toContain('about 0:12:00')
    expect(card.nextElementSibling).toBe(list)
    expect(rows(element)[1]!.getAttribute('aria-controls')).toBe(card.id)
    click(rows(element)[1]!)
    expect(element.querySelector('[data-top-moment-card="selected"]')).toBeNull()
  })

  it('opens a listed spike in the Top moments card, and a minute the list does not rank right under the chart', () => {
    const element = render({ vodPage: true })
    setSpikes(element, true)
    act(() => element.querySelector('[data-chart-moment-marker-offset="720"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(element.querySelector('[data-top-moment-card="selected"]')!.textContent).toContain('about 0:12:00')
    unmount()

    const point = rollupToRecapHeatPoint(payload.rollups[3]!, payload.startedAt, buildRecapEmoteCatalog(payload))
    const picked = render({ vodPage: true, externalPoint: point })
    const clock = picked.querySelector('[data-moment-inspector-clock="true"]')!
    expect(clock.textContent).toBe('about 0:03:00')
    expect(clock.closest('[data-chart-surface]')).not.toBeNull()
    expect(picked.querySelector('[data-top-moment-card="selected"]')).toBeNull()
  })

  it('names the game the moment cards name, even where the chart rejects its game timeline', () => {
    // Games that run past the recap's length, as when its minutes stop early:
    // the chart's game strip leaves them out, the cards still name them.
    const longGames = [
      { gameName: 'Just Chatting', offsetSeconds: 0, durationSeconds: 1000 },
      { gameName: 'Minecraft', offsetSeconds: 1000, durationSeconds: 6000 },
    ]
    const element = render({ shown: { ...payload, games: longGames } as PulsePayload })
    click(rows(element)[2]!)
    const card = element.querySelector('[data-top-moment-card="selected"]')!
    expect(card.textContent).toContain('Minecraft')
    // Its height reserves the game line, so swapping moments moves nothing.
    expect(card.querySelector<HTMLElement>('[data-moment-reserve]')!.style.minHeight)
      .toBe(`${MOMENT_CARD_HEIGHT + MOMENT_CARD_GAME_LINE_HEIGHT}px`)
  })

  it("shows a one-game stream's card, the category's where the games are unknown, and Unavailable with neither", () => {
    const gameNames = (element: ParentNode) => [...element.querySelectorAll('[data-games-played-item]')].map(item => item.getAttribute('data-game-name'))
    expect(gameNames(render({ shown: { ...payload, games: [{ gameName: 'Just Chatting', offsetSeconds: 0, durationSeconds: 3600 }] } as PulsePayload })))
      .toEqual(['Just Chatting'])
    unmount()
    expect(gameNames(render({ shown: { ...payload, category: 'Minecraft' } as PulsePayload }))).toEqual(['Minecraft'])
    unmount()
    const empty = render()
    expect(empty.querySelector('[data-games-played-empty]')).toBeNull()
    expect(empty.querySelector('[data-games-played]')).toBeNull()
    expect(empty.querySelector('[data-chart-legend]')).not.toBeNull()
  })

  describe('with the list at the top (content/recap-best.js)', () => {
    beforeEach(() => { globalThis.__pulseRecapBest = { RecapCover, RecapStory: () => null } })
    afterEach(() => { globalThis.__pulseRecapBest = undefined })
    const top = (element: ParentNode) => element.querySelector<HTMLElement>('[data-recap-cover]')!
    const listed = (element: ParentNode) => [...top(element).querySelectorAll<HTMLButtonElement>('.prb-li')]
    const card = (element: ParentNode) => element.querySelector<HTMLElement>('[data-top-moment-card="selected"]')

    it('shows Top moments once, first', () => {
      const element = render({ vodPage: true })
      expect(cards(element).map(section => section.querySelector('h3')?.textContent).filter(title => title !== undefined)).toEqual(['Top moments', 'Stream recap'])
      expect(rows(element)).toEqual([])
      expect(listed(element).map(row => row.querySelector('b')!.textContent!.split(' ')[0])).toEqual(['0:05:00', '0:12:00', '0:19:00', '0:26:00', '0:33:00'])
      expect(top(element).querySelector('.pulse-tm-more')!.textContent).toContain('Show 3 more moments')
    })

    it('opens a row’s card in the list, and a moment picked on the chart right under the chart', () => {
      const element = render({ vodPage: true })
      click(listed(element)[1]!)
      expect(top(element).contains(card(element))).toBe(true)
      expect(card(element)!.textContent).toContain('about 0:12:00')
      expect(listed(element)[1]!.getAttribute('aria-pressed')).toBe('true')
      click(listed(element)[1]!)
      expect(card(element)).toBeNull()

      setSpikes(element, true)
      act(() => element.querySelector('[data-chart-moment-marker-offset="720"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
      expect(card(element)).toBeNull()
      expect(element.querySelector('[data-chart-surface] [data-moment-inspector-clock="true"]')!.textContent).toBe('about 0:12:00')
      // One selection: a row takes it back into the list.
      click(listed(element)[0]!)
      expect(top(element).contains(card(element))).toBe(true)
      expect(card(element)!.textContent).toContain('about 0:05:00')
    })

    it('leaves the quiet stream’s Top moments card where it was', () => {
      const quiet = { ...payload, rollups: [], recap: { ...payload.recap!, topMoments: [] } } as unknown as PulsePayload
      const element = render({ shown: quiet })
      expect(element.querySelector('.pulse-tm-status')!.textContent).toContain('No reaction moments')
    })
  })

  it('titles every state Stream recap', () => {
    for (const uiState of ['loading', 'error', 'empty'] as const) {
      const element = render({ uiState })
      expect(element.querySelector('h3')!.textContent).toBe('Stream recap')
      unmount()
    }
    expect(render({ uiState: 'loading' }).querySelector('[aria-label="Loading stream recap"]')).not.toBeNull()
  })
})
