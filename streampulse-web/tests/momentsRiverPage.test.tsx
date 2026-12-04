import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AnalyticsMomentsPage from '../src/routes/analytics/AnalyticsMomentsPage'
import * as availabilityTransport from '../src/lib/discoveryAvailability'
import * as rankedTransport from '../src/lib/discoveryRanked'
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
  await screen.findByRole('heading', { name: 'The archive isn’t on this server yet.' })
  expect(screen.queryAllByRole('tab')).toHaveLength(0)
  expect(screen.getByRole('link', { name: 'Browse Latest moments' }).getAttribute('href')).toBe('/analytics/moments?view=recent')
  expect(screen.queryByText(/Ranked Explore is not deployed/)).toBeNull()
  expect(availability).toHaveBeenCalledTimes(1)
  expect(availability).toHaveBeenCalledWith('', expect.any(AbortSignal))
})

it('sends a History address to the river, keeping its creator', async () => {
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(404, { error: '404 page not found' }))
  renderMoments('/analytics/moments?collection=history&creator=fixturealpha')
  await screen.findByRole('heading', { name: 'The archive isn’t on this server yet.' })
  await waitFor(() => expect(currentUrl).toBe('/analytics/moments?creator=fixturealpha&scope=creator'))
  expect(screen.queryAllByRole('tab')).toHaveLength(0)
})

it('says the archive isn’t open when it answers unavailable, instead of showing an empty archive, and offers Latest', async () => {
  const availability = vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  renderMoments('/analytics/moments')
  await screen.findByRole('heading', { name: 'The archive isn’t open.' })
  expect(screen.getByText('It may not be switched on yet. Live now still shows what’s on.')).toBeTruthy()
  expect(screen.queryByText(/temporarily unavailable|Try again later/)).toBeNull()
  expect(screen.queryByText(/No moments/)).toBeNull()
  expect(availability).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
  await waitFor(() => expect(availability).toHaveBeenCalledTimes(2))
  await screen.findByRole('heading', { name: 'The archive isn’t open.' })
  fireEvent.click(screen.getByRole('link', { name: 'Browse Latest moments' }))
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
  await screen.findByRole('heading', { name: 'The archive’s dates couldn’t be checked.' })
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
})

it('keeps the old words for a 503 with any other code', async () => {
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'upstream_busy' }))
  renderMoments('/analytics/moments')
  await screen.findByRole('heading', { name: 'The archive’s dates couldn’t be checked.' })
  expect(screen.getByText(/certified date range is temporarily unavailable/)).toBeTruthy()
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
  await screen.findByRole('heading', { name: 'Checking the archive…' })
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
  await screen.findByRole('heading', { name: 'The archive’s dates changed.' })
  expect(availability).toHaveBeenCalledTimes(2)
  expect(screen.queryByText(/No moments\.|Settled through/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(availability).toHaveBeenCalledTimes(3))
  await screen.findByRole('heading', { name: 'The archive’s dates changed.' })
  expect(availability).toHaveBeenCalledTimes(3)
})
