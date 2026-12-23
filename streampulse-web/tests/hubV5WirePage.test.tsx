/**
 * The Hub with and without its live wire (VITE_PUBLIC_HUB_WIRE). Off, the page is as shipped: Top moments today,
 * Picking up now and the emote map. On, the wire stands beside the activity graph in place of both lists; with
 * the Emotes page on too (VITE_PUBLIC_EMOTES_PAGE), "Emotes right now" takes the emote map's place and a picked
 * emote, or ?emote= on open, goes to the Emotes page. The hub hook is mocked: no live API.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hubWireEnabled } from '../src/lib/hubWireFlag'
import { normalizePublicHub, type HubLiveChannel, type HubLivePulseMoment, type PublicHub } from '../src/lib/publicHub'
import AnalyticsHubV5Page from '../src/routes/analytics/AnalyticsHubV5Page'

const MIN = 60_000
const NOW = new Date(2026, 11, 10, 15, 0).getTime()
const iso = (t: number) => new Date(t).toISOString()

const hubState = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('../src/hooks/usePublicHubData', () => ({ usePublicHubData: () => hubState.value }))

const channel = (login: string): HubLiveChannel => ({
  login, displayName: login.toUpperCase(), category: 'Just Chatting', streamId: `s-${login}`, viewers: 1000, chatPerMin: 120,
  seventvPerMin: 0, coverageState: 'synced', trendPct: 0,
}) as HubLiveChannel

const answered = (): PublicHub => ({
  ...normalizePublicHub(null),
  generatedAt: iso(NOW - 20_000),
  poolSize: 500,
  liveChannels: [channel('alpha')],
  livePulseMoments: [{
    login: 'alpha', displayName: 'ALPHA', streamId: 's-alpha', offsetSeconds: 3600, at: NOW - 2 * MIN, score: 80, label: 'Chat spike',
    chatPerMin: 300, emotesPerMin: 40, category: 'Just Chatting',
    comparison: { chat: { state: 'ready', currentPerMin: 300, baselinePerMin: 100, multiplier: 3, baselineMeasuredMinutes: 40 } },
  } as HubLivePulseMoment],
}) as PublicHub

function setHub() {
  hubState.value = {
    data: answered(), loading: false, refreshing: false, activityRefreshing: false, error: null, loadSource: 'full',
    hubEndpointOk: true, liveEmpty: false, lastUpdated: NOW, lastSuccessfulPollAt: NOW, pollSequence: 1, pollAttempt: 0,
    cachedAt: null, retryBlocked: false, hubReadPending: false, hubReadRunning: false, hubReadLate: false, refresh: () => {},
  }
}

function Where() {
  const { pathname, search } = useLocation()
  return <span data-testid="where">{pathname}{search}</span>
}
const page = (at = '/analytics') => <MemoryRouter initialEntries={[at]}><AnalyticsHubV5Page /><Where /></MemoryRouter>
const root = () => document.querySelector<HTMLElement>('[data-hub-v5-page]')!

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.stubEnv('VITE_PUBLIC_MOMENTS_FEED', '')
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
  setHub()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('hubWireEnabled', () => {
  it('is on only for "on" or "1"', () => {
    for (const value of ['on', '1']) {
      vi.stubEnv('VITE_PUBLIC_HUB_WIRE', value)
      expect(hubWireEnabled(), value).toBe(true)
    }
    for (const value of ['', 'true', 'ON', '0', 'off']) {
      vi.stubEnv('VITE_PUBLIC_HUB_WIRE', value)
      expect(hubWireEnabled(), value).toBe(false)
    }
  })
})

describe('the Hub and its live wire', () => {
  it('shares an explicit platform without losing the time window or changing the saved choice on open', () => {
    const key = 'sp:hubPlatform:v1'
    window.localStorage.setItem(key, 'twitch')
    try {
      hubState.value.data = { ...answered(), kickLiveChannels: [{ ...channel('bravo'), platform: 'kick' }] }
      render(page('/analytics?window=24h&platform=kick'))
      expect(screen.getByText('Search tracked channels for messages per minute, top emotes and chat spikes.')).toBeTruthy()
      expect(screen.getAllByPlaceholderText('Twitch names or games').length).toBeGreaterThan(0)
      expect(screen.getByText('Coverage varies by channel')).toBeTruthy()
      const group = within(screen.getByRole('group', { name: 'Platform' }))
      expect(group.getByRole('button', { name: 'Kick' }).getAttribute('aria-pressed')).toBe('true')
      expect(root().querySelector('[data-platform="twitch"]')).toBeNull()
      expect(window.localStorage.getItem(key)).toBe('twitch')
      fireEvent.click(group.getByRole('button', { name: 'All' }))
      expect(screen.getByTestId('where').textContent).toBe('/analytics?window=24h&platform=all')
      expect(root().querySelector('[data-platform="twitch"]')).not.toBeNull()
      expect(window.localStorage.getItem(key)).toBe('all')
    } finally {
      window.localStorage.removeItem(key)
    }
  })

  it('is as shipped with the switch off', () => {
    vi.stubEnv('VITE_PUBLIC_HUB_WIRE', '')
    vi.stubEnv('VITE_PUBLIC_EMOTES_PAGE', 'on')
    render(page())
    expect(root().hasAttribute('data-hub-wire')).toBe(false)
    expect(document.getElementById('wire')).toBeNull()
    expect(document.querySelector('[data-hub-wire-stage]')).toBeNull()
    expect(document.getElementById('top-moments')).not.toBeNull()
    expect(document.getElementById('latest')).not.toBeNull()
    expect(document.getElementById('emotes')!.classList.contains('hv5-emotes')).toBe(true)
    expect(document.querySelector('.hv5-emr')).not.toBeNull()
    // #activity is the grid's own section, as before
    expect(document.getElementById('activity')!.parentElement).toBe(root())
  })

  it('puts the wire beside the graph in place of Top moments today and Picking up now', () => {
    vi.stubEnv('VITE_PUBLIC_HUB_WIRE', 'on')
    vi.stubEnv('VITE_PUBLIC_EMOTES_PAGE', '')
    render(page())
    expect(root().hasAttribute('data-hub-wire')).toBe(true)
    const stage = document.querySelector<HTMLElement>('[data-hub-wire-stage]')!
    expect(stage.querySelector('#activity')).not.toBeNull()
    expect(stage.querySelector('#wire')).not.toBeNull()
    expect(within(stage).getByRole('heading', { name: 'Live wire' })).toBeTruthy()
    expect(document.getElementById('top-moments')).toBeNull()
    expect(document.getElementById('latest')).toBeNull()
    // the Emotes page is off: the emote map stays, and so does the Top emotes row
    expect(document.getElementById('emotes')!.classList.contains('hv5-emotes')).toBe(true)
    expect(document.querySelector('.hv5-emr')).not.toBeNull()
  })

  it('with the Emotes page on, shows “Emotes right now” in the map’s place, linking to the page', () => {
    vi.stubEnv('VITE_PUBLIC_HUB_WIRE', 'on')
    vi.stubEnv('VITE_PUBLIC_EMOTES_PAGE', 'on')
    render(page())
    const strip = document.getElementById('emotes')!
    expect(strip.hasAttribute('data-hub-emote-strip')).toBe(true)
    expect(document.querySelector('.hv5-emotes')).toBeNull()
    expect(within(strip).getByRole('heading', { name: 'Emotes right now' })).toBeTruthy()
    expect(within(strip).getByRole('link', { name: 'Open the Emotes page →' }).getAttribute('href')).toBe('/analytics/emotes')
    // the strip ranks the emotes with pictures, so the Top emotes row steps out (call 29)
    expect(document.querySelector('.hv5-emr')).toBeNull()
  })

  it('sends ?emote= on open to the Emotes page once the strip is in the map’s place', () => {
    vi.stubEnv('VITE_PUBLIC_HUB_WIRE', 'on')
    vi.stubEnv('VITE_PUBLIC_EMOTES_PAGE', 'on')
    render(page('/analytics?emote=KEKW'))
    expect(screen.getByTestId('where').textContent).toBe('/analytics/emotes?emote=KEKW')
  })
})
