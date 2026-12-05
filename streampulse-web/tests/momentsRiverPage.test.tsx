import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AnalyticsMomentsPage from '../src/routes/analytics/AnalyticsMomentsPage'
import * as availabilityTransport from '../src/lib/discoveryAvailability'
import * as rankedTransport from '../src/lib/discoveryRanked'
import * as discoveryMoments from '../src/lib/discoveryMoments'
import * as publicHub from '../src/hooks/usePublicHubData'
import { useSyncExternalStore } from 'react'
import { normalizeApiError } from '../src/lib/apiClient'

// The Day river at /analytics/moments (28 Nov): the honesty the History tab kept, now the river's.
vi.mock('../src/hooks/useMomentProfiles', () => ({ useMomentProfiles: (rows: unknown) => rows }))
vi.mock('../src/hooks/usePublicHubData', () => ({ usePublicHubData: vi.fn(() => ({ data: null, loading: false })) }))
vi.mock('../src/ui/components/analytics/AnalyticsFigmaShell', () => ({ AnalyticsFigmaShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }))

let currentUrl = ''
function UrlProbe() {
  const location = useLocation()
  currentUrl = location.pathname + location.search
  return null
}
/** The archive's notice: one quiet line under the row, its title in bold (A6, 5 Dec). */
const findNotice = (title: string) => screen.findByText(title, { selector: '.mr-notice b' })
const renderMoments = (url: string) => render(<MemoryRouter initialEntries={[url]}><AnalyticsMomentsPage /><UrlProbe /></MemoryRouter>)
const today = () => new Date().toISOString().slice(0, 10)
const daysBefore = (days: number) => new Date(Date.parse(today()) - days * 86_400_000).toISOString().slice(0, 10)

/** The archive's availability as the transport hands it on (schema 2: bounds, no certificate). */
function archiveAvailability(from: string, through = today()): availabilityTransport.RankedAvailability {
  const asOf = new Date().toISOString()
  return { schemaVersion: 2, asOf, serverToday: today(), certifiedFrom: from, certifiedThroughExclusive: through, verifiedAt: asOf,
    certificateGeneration: null, login: '', days: [], months: [], archive: { from, throughExclusive: through } } as unknown as availabilityTransport.RankedAvailability
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('opens the Day river at the bare address, with no view tabs and one read of the archive’s dates', async () => {
  const availability = vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(404, { error: '404 page not found' }))
  renderMoments('/analytics/moments')
  expect(screen.getByRole('heading', { name: 'Live now' })).toBeTruthy()
  await findNotice('The archive isn’t on this server yet.')
  expect(screen.queryAllByRole('tab')).toHaveLength(0)
  expect(screen.getByRole('link', { name: 'Latest moments' }).getAttribute('href')).toBe('/analytics/moments?view=recent')
  expect(screen.queryByText(/Ranked Explore is not deployed/)).toBeNull()
  expect(availability).toHaveBeenCalledTimes(1)
  expect(availability).toHaveBeenCalledWith('', expect.any(AbortSignal))
})

it('sends a History address to the river, keeping its creator', async () => {
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(404, { error: '404 page not found' }))
  renderMoments('/analytics/moments?collection=history&creator=fixturealpha')
  await findNotice('The archive isn’t on this server yet.')
  await waitFor(() => expect(currentUrl).toBe('/analytics/moments?creator=fixturealpha&scope=creator'))
  expect(screen.queryAllByRole('tab')).toHaveLength(0)
})

it('says the archive isn’t open when it answers unavailable, instead of showing an empty archive, and offers Latest', async () => {
  const availability = vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  renderMoments('/analytics/moments')
  await findNotice('The archive isn’t open.')
  expect(screen.getByText(/It may not be switched on yet. Older days show up here once it is./)).toBeTruthy()
  expect(screen.queryByText(/temporarily unavailable|Try again later/)).toBeNull()
  expect(screen.queryByText(/No moments/)).toBeNull()
  expect(availability).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
  await waitFor(() => expect(availability).toHaveBeenCalledTimes(2))
  await findNotice('The archive isn’t open.')
  fireEvent.click(screen.getByRole('link', { name: 'Latest moments' }))
  expect(screen.getByRole('tab', { name: 'Latest' }).getAttribute('aria-selected')).toBe('true')
})

it('a shared moment on an archive that isn’t open says so in the same words as the page', async () => {
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  renderMoments(`/analytics/moments?day=${daysBefore(1)}&pick=dm_${'1'.repeat(32)}`)
  await screen.findByText('The archive isn’t open, so this moment can’t be found yet.')
  expect(screen.queryByText(/dates couldn’t be checked/)).toBeNull()
})

it('still says the dates couldn’t be checked for any other failure', async () => {
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(500, { error: 'internal' }))
  renderMoments('/analytics/moments')
  await findNotice('The archive’s dates couldn’t be checked.')
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
})

it('keeps the old words for a 503 with any other code', async () => {
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'upstream_busy' }))
  renderMoments('/analytics/moments')
  await findNotice('The archive’s dates couldn’t be checked.')
  expect(screen.getByText(/archive’s days can’t be read right now/)).toBeTruthy()
})

it('hides an archive answer for other dates than the ones checked', async () => {
  // Every section counts as near, so the month reads are made.
  vi.stubGlobal('IntersectionObserver', undefined)
  const from = daysBefore(5)
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockResolvedValue(archiveAvailability(from))
  const fetch = vi.spyOn(rankedTransport, 'fetchRankedDiscovery').mockImplementation(async scope => ({
    schemaVersion: 2, state: 'ready', sort: scope.sort, from: scope.from, to: scope.to, creator: '', items: [], facets: [], nextCursor: null,
    eligibility: { totalDetections: 1, rankedDetections: 1 }, indexedRetentionStart: daysBefore(40), certifiedThroughExclusive: today(), certificateGeneration: null,
    days: [{ day: daysBefore(1), state: 'measured', streams: 1, measuredMinutes: 60, moments: 1, best: null }],
  }) as unknown as rankedTransport.RankedDiscovery)
  renderMoments('/analytics/moments')
  await waitFor(() => expect(fetch).toHaveBeenCalled())
  expect((await screen.findAllByText(/didn’t match the archive’s checked dates/)).length).toBeGreaterThan(0)
  // Rows still loading show placeholders that share the card class, so count real cards only.
  expect(document.querySelectorAll('[data-mark^="20"] .mr-card:not(.mr-card-wait)')).toHaveLength(0)
})

it('rechecks once and rebuilds river scopes when the settled-through day moves back', async () => {
  vi.stubGlobal('IntersectionObserver', undefined)
  const from = daysBefore(5), through = daysBefore(1)
  let confirmBounds!: (value: availabilityTransport.RankedAvailability) => void
  const availability = vi.spyOn(availabilityTransport, 'fetchRankedAvailability')
    .mockResolvedValueOnce(archiveAvailability(from))
    .mockImplementationOnce(() => new Promise(resolve => { confirmBounds = resolve }))
  const ranked = vi.spyOn(rankedTransport, 'fetchRankedDiscovery').mockImplementation(async scope => ({
    schemaVersion: 2, from: scope.from, to: scope.to, items: [], nextCursor: null, indexedRetentionStart: from,
    certifiedThroughExclusive: through, certificateGeneration: null, eligibility: { totalDetections: 0, rankedDetections: 0 },
    coverage: { state: 'none' }, days: [],
  }) as unknown as rankedTransport.RankedDiscovery)
  const link = `/analytics/moments?day=${through}&pick=dm_${'1'.repeat(32)}`
  renderMoments(link)
  await waitFor(() => expect(availability).toHaveBeenCalledTimes(2))
  await findNotice('Checking the archive…')
  await waitFor(() => expect(ranked.mock.calls.every(([, signal]) => signal.aborted)).toBe(true))
  await act(async () => confirmBounds(archiveAvailability(from, through)))
  await screen.findByText(/Settled through/)
  expect(await screen.findByText(/isn’t in the archive yet/)).toBeTruthy()
  expect(currentUrl).toBe(link)
  expect(screen.getByText(/· not archived yet/).closest('[data-mark]')?.getAttribute('data-mark')).toBe(through)
  await waitFor(() => expect(ranked).toHaveBeenCalledWith(expect.objectContaining({ to: through }), expect.any(AbortSignal)))
  expect(availability).toHaveBeenCalledTimes(2)
  expect(screen.queryByText(/didn’t match the archive’s checked dates/)).toBeNull()
})

it('offers an explicit availability retry while the archive surfaces keep disagreeing', async () => {
  vi.stubGlobal('IntersectionObserver', undefined)
  const from = daysBefore(5)
  const availability = vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockResolvedValue(archiveAvailability(from))
  vi.spyOn(rankedTransport, 'fetchRankedDiscovery').mockResolvedValue({
    schemaVersion: 2, indexedRetentionStart: null, certifiedThroughExclusive: null, certificateGeneration: null,
  } as unknown as rankedTransport.RankedDiscovery)
  renderMoments('/analytics/moments')
  await findNotice('The archive’s dates changed.')
  expect(availability).toHaveBeenCalledTimes(2)
  expect(screen.queryByText(/No moments\.|Settled through/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(availability).toHaveBeenCalledTimes(3))
  await findNotice('The archive’s dates changed.')
  expect(availability).toHaveBeenCalledTimes(3)
})

// A link to one moment (the Hub's Top moments, 5 Dec): its sheet over the river, with Twitch and the stream's page in its actions.
it('opens a moment link as the river’s sheet, with Twitch and the stream timeline in view, and closes to the river', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network disabled in tests') }))
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  vi.spyOn(discoveryMoments, 'checkMomentSource').mockResolvedValue({ vodHref: null, liveHref: null, pendingArchive: true, reason: 'pending' })
  renderMoments('/analytics/moments?login=typicalgamer&stream=318788413912&offset=59964')
  const sheet = await screen.findByRole('dialog', { name: 'Moment: typicalgamer' })
  expect(screen.getByRole('heading', { name: 'Live now' })).toBeTruthy()
  expect(screen.queryAllByRole('tab')).toHaveLength(0)
  const channel = await within(sheet).findByRole('link', { name: 'Open channel on Twitch ↗' })
  expect(channel.getAttribute('href')).toBe('https://www.twitch.tv/typicalgamer')
  const timeline = within(sheet).getByRole('link', { name: 'View stream timeline' })
  expect(timeline.getAttribute('href')).toMatch(/^\/analytics\/typicalgamer\/318788413912\?/)
  // In the actions row, not folded away: one stream timeline link in the sheet.
  expect(channel.closest('details')).toBeNull()
  expect(timeline.closest('details')).toBeNull()
  expect(within(sheet).getAllByRole('link', { name: 'View stream timeline', hidden: true })).toHaveLength(1)
  expect(within(sheet).getByText('No timestamped replay yet: waiting for this broadcast’s archive.')).toBeTruthy()
  fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(currentUrl).toBe('/analytics/moments')
  // No Live now card holds it, so focus lands on the page's main region, not the body.
  await waitFor(() => expect(document.activeElement?.id).toBe('analytics-main'))
})

it('keeps the focused Twitch link in the sheet while its replay is rechecked', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network disabled in tests') }))
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  const check = vi.spyOn(discoveryMoments, 'checkMomentSource')
    .mockResolvedValueOnce({ vodHref: null, liveHref: null, pendingArchive: true, retryable: true, reason: 'pending' })
    .mockReturnValue(new Promise(() => {}))
  renderMoments('/analytics/moments?login=typicalgamer&stream=318788413912&offset=59964')
  const sheet = await screen.findByRole('dialog', { name: 'Moment: typicalgamer' })
  const channel = await within(sheet).findByRole('link', { name: 'Open channel on Twitch ↗' })
  channel.focus()
  fireEvent.click(within(sheet).getByRole('button', { name: 'Check replay now', hidden: true }))
  await waitFor(() => expect(check).toHaveBeenCalledTimes(2))
  expect(within(sheet).getByRole('link', { name: 'Open channel on Twitch ↗' })).toBe(channel)
  expect(document.activeElement).toBe(channel)
  expect(within(sheet).getByText('No timestamped replay yet: waiting for this broadcast’s archive.')).toBeTruthy()
})

it('shows the replay at the moment, not the channel, once the source maps it', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network disabled in tests') }))
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  vi.spyOn(discoveryMoments, 'checkMomentSource').mockResolvedValue({ vodHref: 'https://www.twitch.tv/videos/2949545136?t=16h39m15s', vodOffsetSeconds: 59955, liveHref: null, reason: 'checked' })
  renderMoments('/analytics/moments?login=typicalgamer&stream=318788413912&offset=59964')
  const sheet = await screen.findByRole('dialog', { name: 'Moment: typicalgamer' })
  const vod = await within(sheet).findByRole('link', { name: 'Open VOD at 16:39:15 ↗' })
  expect(vod.closest('details')).toBeNull()
  expect(within(sheet).queryByRole('link', { name: 'Open channel on Twitch ↗' })).toBeNull()
  expect(within(sheet).getByRole('link', { name: 'View stream timeline' })).toBeTruthy()
})

it('keeps the Twitch link after a failed first check, while it rechecks', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network disabled in tests') }))
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  const check = vi.spyOn(discoveryMoments, 'checkMomentSource')
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockReturnValue(new Promise(() => {}))
  renderMoments('/analytics/moments?login=typicalgamer&stream=318788413912&offset=59964')
  const sheet = await screen.findByRole('dialog', { name: 'Moment: typicalgamer' })
  const channel = await within(sheet).findByRole('link', { name: 'Open channel on Twitch ↗' })
  channel.focus()
  fireEvent.click(within(sheet).getByRole('button', { name: 'Check replay now', hidden: true }))
  await waitFor(() => expect(check).toHaveBeenCalledTimes(2))
  expect(within(sheet).getByRole('link', { name: 'Open channel on Twitch ↗' })).toBe(channel)
  expect(document.activeElement).toBe(channel)
})

// The first moment a link's sheet shows stays while it is open, whatever Live now does meanwhile (CodeRabbit, 5 Dec).
it('keeps a link’s sheet and its moment through Hub retries and a late row, and closes to that row’s card', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network disabled in tests') }))
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  vi.spyOn(discoveryMoments, 'checkMomentSource').mockResolvedValue({ vodHref: null, liveHref: null, pendingArchive: true, reason: 'pending' })
  const subscribers = new Set<() => void>()
  let state = { data: null, loading: false, error: 'hub_unavailable' } as unknown as publicHub.PublicHubState
  const setHub = (next: Partial<publicHub.PublicHubState>) => act(() => { state = { ...state, ...next } as publicHub.PublicHubState; subscribers.forEach(notify => notify()) })
  const row = (login: string, streamId: string, offsetSeconds: number) => ({ login, displayName: login, streamId, offsetSeconds, at: Date.now() - 60_000,
    score: 100, label: 'Chat spike', chatPerMin: 420, topEmotes: [] })
  const hub = (rows: ReturnType<typeof row>[]) => ({ generatedAt: new Date().toISOString(), livePulseMoments: rows }) as unknown as publicHub.PublicHubState['data']
  vi.mocked(publicHub.usePublicHubData).mockImplementation(() => useSyncExternalStore(notify => { subscribers.add(notify); return () => { subscribers.delete(notify) } }, () => state))
  try {
    renderMoments('/analytics/moments?login=typicalgamer&stream=318788413912&offset=59964')
    // The Hub is down: the link's own moment shows.
    const sheet = await screen.findByRole('dialog', { name: 'Moment: typicalgamer' })
    const body = sheet.querySelector('.mr-live-body')!
    const timeline = await within(sheet).findByRole('link', { name: 'View stream timeline' })
    timeline.focus()
    // A retry while the Hub is still down keeps it open.
    setHub({ loading: true })
    expect(screen.getByRole('dialog', { name: 'Moment: typicalgamer' })).toBe(sheet)
    // The matching row arrives with its measured offset: the sheet keeps the moment it shows, and focus with it.
    setHub({ loading: false, error: null, loadSource: 'full', data: hub([row('typicalgamer', '318788413912', 59964.4)]) })
    expect(sheet.querySelector('.mr-live-body')).toBe(body)
    expect(document.activeElement).toBe(timeline)
    // Closed, focus goes back to that row's Live now card, though the sheet held the link's own moment.
    const card = document.querySelector<HTMLElement>('.mr-day-live .mr-card[data-key]')!
    expect(JSON.parse(card.dataset.key!)).toEqual(['typicalgamer', '318788413912', 59964.4])
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(card))
  } finally {
    vi.mocked(publicHub.usePublicHubData).mockImplementation(() => ({ data: null, loading: false }) as unknown as publicHub.PublicHubState)
  }
})

it('keeps the held row’s latest numbers after Live now drops it', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network disabled in tests') }))
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  vi.spyOn(discoveryMoments, 'checkMomentSource').mockResolvedValue({ vodHref: null, liveHref: null, pendingArchive: true, reason: 'pending' })
  const subscribers = new Set<() => void>()
  const row = (login: string, streamId: string, offsetSeconds: number, chatPerMin = 420) => ({ login, displayName: login, streamId, offsetSeconds,
    at: Date.now() - 60_000, score: 100, label: 'Chat spike', chatPerMin, topEmotes: [] })
  const hub = (rows: ReturnType<typeof row>[]) => ({ generatedAt: new Date().toISOString(), livePulseMoments: rows }) as unknown as publicHub.PublicHubState['data']
  let state = { data: hub([row('typicalgamer', '318788413912', 59964.4)]), loading: false, error: null, loadSource: 'full' } as unknown as publicHub.PublicHubState
  const setHub = (next: Partial<publicHub.PublicHubState>) => act(() => { state = { ...state, ...next } as publicHub.PublicHubState; subscribers.forEach(notify => notify()) })
  vi.mocked(publicHub.usePublicHubData).mockImplementation(() => useSyncExternalStore(notify => { subscribers.add(notify); return () => { subscribers.delete(notify) } }, () => state))
  try {
    renderMoments('/analytics/moments?login=typicalgamer&stream=318788413912&offset=59964')
    const sheet = await screen.findByRole('dialog', { name: 'Moment: typicalgamer' })
    const body = sheet.querySelector('.mr-live-body')!
    expect(sheet.textContent).toContain('420 chat a minute')
    // The same row, measured again: the sheet shows the new number in place.
    setHub({ data: hub([row('typicalgamer', '318788413912', 59964.4, 500)]) })
    expect(sheet.textContent).toContain('500 chat a minute')
    // Live now drops it: the sheet keeps the last number it showed, not the one it opened with.
    setHub({ data: hub([row('rezonfn', '319494856423', 24226)]) })
    expect(screen.getByRole('dialog', { name: 'Moment: typicalgamer' })).toBe(sheet)
    expect(sheet.querySelector('.mr-live-body')).toBe(body)
    expect(sheet.textContent).toContain('500 chat a minute')
    expect(sheet.textContent).not.toContain('420 chat a minute')
  } finally {
    vi.mocked(publicHub.usePublicHubData).mockImplementation(() => ({ data: null, loading: false }) as unknown as publicHub.PublicHubState)
  }
})

it('says Live only while Live now still holds the linked row', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network disabled in tests') }))
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  vi.spyOn(discoveryMoments, 'checkMomentSource').mockResolvedValue({ vodHref: null, liveHref: null, pendingArchive: true, reason: 'pending' })
  const subscribers = new Set<() => void>()
  const row = (login: string, streamId: string, offsetSeconds: number) => ({ login, displayName: login, streamId, offsetSeconds, at: Date.now() - 60_000,
    score: 100, label: 'Chat spike', chatPerMin: 420, topEmotes: [] })
  const hub = (rows: ReturnType<typeof row>[]) => ({ generatedAt: new Date().toISOString(), livePulseMoments: rows }) as unknown as publicHub.PublicHubState['data']
  let state = { data: hub([row('typicalgamer', '318788413912', 59964.4)]), loading: false, error: null, loadSource: 'full' } as unknown as publicHub.PublicHubState
  const setHub = (next: Partial<publicHub.PublicHubState>) => act(() => { state = { ...state, ...next } as publicHub.PublicHubState; subscribers.forEach(notify => notify()) })
  vi.mocked(publicHub.usePublicHubData).mockImplementation(() => useSyncExternalStore(notify => { subscribers.add(notify); return () => { subscribers.delete(notify) } }, () => state))
  try {
    renderMoments('/analytics/moments?login=typicalgamer&stream=318788413912&offset=59964')
    const sheet = await screen.findByRole('dialog', { name: 'Moment: typicalgamer' })
    expect(sheet.querySelector('h2')!.textContent).toMatch(/^Live · /)
    // A full answer without it: the sheet keeps the moment, and no longer calls it live.
    setHub({ data: hub([row('rezonfn', '319494856423', 24226)]) })
    expect(screen.getByRole('dialog', { name: 'Moment: typicalgamer' })).toBe(sheet)
    expect(sheet.querySelector('h2')!.textContent).not.toMatch(/^Live/)
  } finally {
    vi.mocked(publicHub.usePublicHubData).mockImplementation(() => ({ data: null, loading: false }) as unknown as publicHub.PublicHubState)
  }
})
