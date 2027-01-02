/**
 * Past the Hub's 3-minute live rule, every "live" line names its time instead (14 Dec, call 4A):
 * Busiest's line, Where chat is and the Channels count.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HubLiveChannel } from '../src/lib/publicHub'
import { HubV5Busiest } from '../src/ui/components/hub/v5/HubV5Busiest'
import { HubV5Channels } from '../src/ui/components/hub/v5/HubV5Channels'
import { HubV5Rack } from '../src/ui/components/hub/v5/HubV5Rack'
import { hubSavedClock, whereChatIs } from '../src/ui/components/hub/v5/hubV5Model'

vi.mock('../../packages/analytics-console/src/utils/twitchBoxArt.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../packages/analytics-console/src/utils/twitchBoxArt.ts')>()),
  isTwitchOfflinePreview: vi.fn(async () => false),
}))

afterEach(() => cleanup())

const MIN = 60_000
const END = new Date(2026, 11, 14, 16, 40).getTime()

function row(login: string, perMin: number): HubLiveChannel {
  return {
    login,
    displayName: login,
    category: 'Just Chatting',
    viewers: 100,
    chatPerMin: perMin,
    seventvPerMin: 0,
    coverageState: 'synced',
    trendPct: 0,
    screenerV1: {
      version: 1,
      measuredAt: END,
      baselineKind: 'current_stream_measured_average',
      state: 'ready',
      currentWindow: { start: END - 5 * MIN, end: END, expectedMinutes: 5, measuredMinutes: 5, coveragePct: 100 },
      baselineWindow: null,
      baselineMeasuredMinutes: 40,
      chat: { state: 'ready', currentPerMin: perMin, baselinePerMin: perMin, multiplier: 1, baselineMeasuredMinutes: 40 },
      emotes: null,
    },
  } as HubLiveChannel
}

const LIVE = [row('a', 300), row('b', 200), row('c', 100)]

describe('stale Hub words (call 4A)', () => {
  it('Busiest says "last 5 minutes" while live, and the window\'s end once past the 3-minute rule', () => {
    render(<MemoryRouter><HubV5Busiest live={LIVE} nowMs={END + 2 * MIN} /></MemoryRouter>)
    expect(screen.getByText('Chat messages a minute, last 5 minutes')).toBeTruthy()
    cleanup()
    const late = END + 7 * 60 * MIN
    render(<MemoryRouter><HubV5Busiest live={LIVE} nowMs={late} /></MemoryRouter>)
    expect(screen.getByText(`Chat messages a minute, 5 minutes to ${hubSavedClock(END, late)}`)).toBeTruthy()
    expect(screen.queryByText(/last 5 min/)).toBeNull()
  })

  it('Where chat is names the minute the numbers end at', () => {
    const games = whereChatIs(LIVE, 10)
    render(<MemoryRouter><HubV5Rack games={games} game={null} onGame={() => {}} art={new Map()} avatars={new Map()} staleAt="4:40 PM" /></MemoryRouter>)
    expect(screen.getByText('Share of chat, 5 minutes to 4:40 PM')).toBeTruthy()
    cleanup()
    render(<MemoryRouter><HubV5Rack games={games} game={null} onGame={() => {}} art={new Map()} avatars={new Map()} /></MemoryRouter>)
    expect(screen.getByText('Share of chat, last 5 minutes')).toBeTruthy()
  })

  it('a game’s card closes when a wider window takes its row away', async () => {
    let wide = false
    const on = new Set<() => void>()
    const real = window.matchMedia
    window.matchMedia = ((query: string) => ({
      get matches() { return wide && query === '(min-width: 1800px)' },
      addEventListener: (_: string, fn: () => void) => on.add(fn), removeEventListener: (_: string, fn: () => void) => on.delete(fn),
    })) as unknown as typeof window.matchMedia
    try {
      const games = whereChatIs(Array.from({ length: 6 }, (_, i) => ({ ...LIVE[0]!, login: `g${i}`, category: `Game ${i}`, chatPerMin: 600 - i * 50 })), 10)
      const { container } = render(<MemoryRouter><HubV5Rack games={games} game={null} onGame={() => {}} art={new Map()} avatars={new Map()} /></MemoryRouter>)
      const rows = container.querySelectorAll<HTMLElement>('[data-game]')
      expect(rows).toHaveLength(6)
      fireEvent.pointerOver(rows[5]!, { pointerType: 'mouse' })
      await act(async () => { await new Promise((done) => setTimeout(done, 120)) })
      const card = () => document.querySelector('.hv5-ec-dl')
      expect(card()).not.toBeNull()
      wide = true
      act(() => on.forEach((fn) => fn()))
      expect(container.querySelectorAll('[data-game]')).toHaveLength(4)
      expect(card()).toBeNull()
    } finally {
      window.matchMedia = real
    }
  })

  it('the Channels count says "as of", and a saved copy keeps its own time', () => {
    const count = (props: { staleAt?: string; savedAt?: number | null }) => render(<MemoryRouter>
      <HubV5Channels live={LIVE} poolSize={500} nowMs={END + 7 * 60 * MIN} game={null} onClearGame={() => {}} {...props} />
    </MemoryRouter>).container.querySelector('[data-hv5-channel-count]')!.textContent
    expect(count({ staleAt: '4:40 PM' })).toBe('Showing 3 as of 4:40 PM')
    cleanup()
    expect(count({})).toBe('Showing 3 live')
    cleanup()
    expect(count({ staleAt: '4:40 PM', savedAt: END })).toMatch(/^Showing 3 live at 4:40\sPM$/)
  })
})
