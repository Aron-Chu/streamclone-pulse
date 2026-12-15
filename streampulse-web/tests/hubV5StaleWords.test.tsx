/**
 * Past the Hub's 3-minute live rule, every "live" line names its time instead (14 Dec, call 4A):
 * Busiest's line, Where chat is and the Channels count. The header's scope line, "Coverage varies by channel" since master's
 * 15 Dec wording, names no count and no "live", so it needs no time.
 */
import { cleanup, render, screen } from '@testing-library/react'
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
  it('Busiest says "last 5 min" while live, and the window\'s end once past the 3-minute rule', () => {
    render(<MemoryRouter><HubV5Busiest live={LIVE} nowMs={END + 2 * MIN} /></MemoryRouter>)
    expect(screen.getByText('Chat messages per minute · last 5 min')).toBeTruthy()
    cleanup()
    const late = END + 7 * 60 * MIN
    render(<MemoryRouter><HubV5Busiest live={LIVE} nowMs={late} /></MemoryRouter>)
    expect(screen.getByText(`Chat messages per minute · 5 min to ${hubSavedClock(END, late)}`)).toBeTruthy()
    expect(screen.queryByText(/last 5 min/)).toBeNull()
  })

  it('Where chat is names the minute and drops "live"', () => {
    const games = whereChatIs(LIVE, 10)
    render(<MemoryRouter><HubV5Rack games={games} game={null} onGame={() => {}} art={new Map()} avatars={new Map()} staleAt="4:40 PM" /></MemoryRouter>)
    expect(screen.getByText('share of chat across the channels shown · 5 min to 4:40 PM')).toBeTruthy()
    cleanup()
    render(<MemoryRouter><HubV5Rack games={games} game={null} onGame={() => {}} art={new Map()} avatars={new Map()} /></MemoryRouter>)
    expect(screen.getByText('share of chat across the live channels shown · last 5 min')).toBeTruthy()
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
