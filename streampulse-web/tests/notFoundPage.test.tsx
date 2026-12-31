import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import NotFound from '../src/routes/public/NotFound'
import * as publicHub from '../src/hooks/usePublicHubData'

vi.mock('../src/hooks/usePublicHubData', () => ({ usePublicHubData: vi.fn() }))

const answer = (over: object) => ({ data: null, loading: false, refreshing: false, error: null, loadSource: null, hubEndpointOk: false, hubReadPending: false, hubReadLate: false, dataAsOf: null, ...over })
const channel = (login: string, viewers: number, over: object = {}) => ({ login, displayName: login, viewers, chatPerMin: 1, seventvPerMin: 0, coverageState: 'synced', trendPct: 0, category: 'Rift Rally', streamId: `s-${login}`, ...over })
const live = [channel('one', 900), channel('two', 24_500), channel('kicker', 99_000, { platform: 'kick' }), channel('three', 6000), channel('four', 16_900), channel('five', 12)]
const show = (over: object) => {
  vi.mocked(publicHub.usePublicHubData).mockReturnValue(answer(over) as never)
  render(<MemoryRouter initialEntries={['/nothing-here']}><NotFound /></MemoryRouter>)
  return within(screen.getByTestId('not-found'))
}

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}))
afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('offers the four most watched live Twitch streams, each opening its own page', () => {
  const page = show({ data: { liveChannels: live }, loadSource: 'full', hubEndpointOk: true, dataAsOf: Date.now() })
  const row = within(page.getByRole('region', { name: 'Live now' }))
  expect(row.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['two', 'four', 'three', 'one'].map((login) => `/analytics/${login}/s-${login}`))
  expect(row.getAllByRole('link')[0].textContent).toMatch(/twoRift Rally · 24\.5K watching$/)
  expect(page.getByText('Looking for a streamer? Search for them, or open one that’s live.')).toBeTruthy()
})

it('holds the row’s place while the answer is on its way', () => {
  const page = show({ loading: true, hubReadPending: true })
  expect(page.getByRole('region', { name: 'Live now' }).getAttribute('aria-busy')).toBe('true')
  expect(page.queryAllByRole('link', { name: /watching/ })).toHaveLength(0)
})

it.each([
  ['the read failed', { error: 'down' }],
  ['only a saved copy is left', { data: { liveChannels: live }, loadSource: 'cache', hubEndpointOk: true, dataAsOf: Date.now() - 3_600_000 }],
  ['nobody is live', { data: { liveChannels: [] }, loadSource: 'full', hubEndpointOk: true, dataAsOf: Date.now() }],
])('never says who is live when %s', (_, over) => {
  const page = show(over)
  expect(page.queryByRole('heading', { name: 'Live now' })).toBeNull()
  expect(page.getByText('Looking for a streamer? Search for them.')).toBeTruthy()
  expect(page.getByRole('combobox')).toBeTruthy()
})
