import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import { MemoryRouter, useLocation, useNavigationType } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import AnalyticsMomentsPage from '../src/routes/analytics/AnalyticsMomentsPage'
import * as transport from '../src/lib/discoveryCatalogue'
import * as availabilityTransport from '../src/lib/discoveryAvailability'
import { RankedExploreControls } from '../src/ui/components/moments/RankedExploreControls'
import { normalizeApiError } from '../src/lib/apiClient'
import { usePublicHubData } from '../src/hooks/usePublicHubData'
import { useRankedRetention } from '../src/hooks/useDiscoveryCatalogue'
import { CREATOR_COMMIT_DELAY_MS } from '../src/ui/components/moments/useCreatorDraft'

vi.mock('../src/hooks/useMomentProfiles', () => ({ useMomentProfiles: (rows: unknown) => rows }))
vi.mock('../src/hooks/usePublicHubData', () => ({ usePublicHubData: vi.fn(() => ({ data: null, loading: false })) }))
vi.mock('../src/ui/components/analytics/AnalyticsFigmaShell', () => ({ AnalyticsFigmaShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
function emptyVolume(scope: transport.RankedScope, indexedRetentionStart: string | null, freshness: 'ready' | 'stale' = 'ready'): transport.RankedDiscovery {
  const asOf = new Date().toISOString()
  return { schemaVersion: 1, state: 'ready', sort: 'volume', from: scope.from, to: scope.to, creator: scope.creator, category: null, categoryMissing: false,
    asOf, rankingVersion: 'volume-observed-irc-v1', items: [], facets: [], nextCursor: null,
    coverage: { state: 'none', scope: 'time_and_creator_completed_broadcasts_only', indexedStreams: 0, measuredMinutes: 0 },
    eligibility: { scope: 'time_creator_category_before_pagination', totalDetections: 0, rankedDetections: 0, excludedDetections: 0 },
    freshness, projectionUpdatedAt: null, dataThrough: null, indexedRetentionStart, indexedRetentionAttestedAt: asOf,
    certifiedThroughExclusive: new Date().toISOString().slice(0, 10), certificateGeneration: 1 }
}
function certifiedAvailability(from: string): availabilityTransport.RankedAvailability {
  const asOf = new Date().toISOString()
  const serverToday = asOf.slice(0, 10)
  const days = Array.from({ length: (Date.parse(serverToday) - Date.parse(from)) / 86_400_000 }, (_, index) => ({
    day: new Date(Date.parse(from) + index * 86_400_000).toISOString().slice(0, 10),
    state: 'no_measurement' as const, coverage: 'none' as const, streams: 0, measuredStreamMinutes: 0,
    chatMessages: null, emoteUses: null, detections: null,
  }))
  return { schemaVersion: 1, asOf, serverToday, certifiedFrom: from, certifiedThroughExclusive: serverToday,
    verifiedAt: asOf, certificateGeneration: 1, login: '', days }
}
function NavigationLog({ entries }: { entries: { search: string; type: string }[] }) {
  const location = useLocation()
  const type = useNavigationType()
  useEffect(() => { entries.push({ search: location.search, type }) }, [location.key])
  return null
}
const PARTIAL_LOGINS = ['c', 'cr', 'cre', 'crea', 'creat', 'creato', 'creator']
const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
afterEach(async () => {
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  vi.restoreAllMocks()
})
it('keeps Latest at its own address without requesting undeployed ranked discovery', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const fetch = vi.spyOn(transport, 'fetchRankedDiscovery').mockRejectedValue(normalizeApiError(404, { error: '404 page not found' }))
  render(<MemoryRouter initialEntries={['/analytics/moments?view=recent']}><AnalyticsMomentsPage /></MemoryRouter>)
  expect(screen.getByRole('tab', { name: 'Latest' }).getAttribute('aria-selected')).toBe('true')
  expect(usePublicHubData).toHaveBeenLastCalledWith({ enabled: true, activityWindow: '30m', projection: 'moments' })
  expect(fetch).not.toHaveBeenCalled()
  expect(screen.queryByText('Top measured moments')).toBeNull()
})
it('opens a legacy History bookmark even when its moment is outside the ranked page', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  Element.prototype.scrollIntoView = vi.fn()
  const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockResolvedValue(certifiedAvailability(day))
  vi.spyOn(transport, 'fetchRankedDiscovery').mockImplementation(async scope => emptyVolume(scope, day))
  render(<MemoryRouter initialEntries={[`/analytics/moments?view=history&day=${day}&login=fakechan01&stream=910001&offset=60`]}><AnalyticsMomentsPage /></MemoryRouter>)
  expect(await screen.findByRole('region', { name: /Selected moment:.*fakechan01/i })).toBeTruthy()
  expect(screen.getByRole('tab', { name: 'History' }).getAttribute('aria-selected')).toBe('true')
})
it('keeps explicit Explore and distinguishes 503 from empty with visible reset and filters', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  render(<MemoryRouter initialEntries={['/analytics/moments?view=explore']}><AnalyticsMomentsPage /></MemoryRouter>)
  await waitFor(() => expect(screen.getByRole('tab', { name: 'Explore' }).getAttribute('aria-selected')).toBe('true'))
  await screen.findByRole('heading', { name: 'Ranked moments unavailable' })
  expect(screen.getByText(/certified date range is temporarily unavailable/)).toBeTruthy()
  expect(screen.queryByText(/No ranked moments/)).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Most active detected moments' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Reset Explore' })).toBeTruthy()
  expect(screen.getByLabelText('Period')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Reset Explore' }))
})
it('reports undeployed Explore on plain-text 404 and offers a working Latest route', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(404, { error: '404 page not found\n' }))
  render(<MemoryRouter initialEntries={['/analytics/moments?view=explore&period=latest']}><AnalyticsMomentsPage /></MemoryRouter>)
  await screen.findByText(/Ranked history is not deployed on this server yet/)
  expect(screen.queryByText(/No ranked moments/)).toBeNull()
  fireEvent.click(screen.getByRole('link', { name: 'Browse Latest moments' }))
  expect(screen.getByRole('tab', { name: 'Latest' }).getAttribute('aria-selected')).toBe('true')
  expect(screen.queryByLabelText('Ranked order')).toBeNull()
  // Latest offers neither ranked view as a tab.
  expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Latest', 'Saved (0)'])
})
it('hides filters that cannot apply when ranked Explore is not deployed', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(404, { error: '404 page not found' }))
  render(<MemoryRouter initialEntries={['/analytics/moments?view=explore']}><AnalyticsMomentsPage /></MemoryRouter>)
  await screen.findByText(/Ranked history is not deployed on this server yet/)
  expect(screen.queryByLabelText('Period')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Reset Explore' })).toBeNull()
  expect(screen.queryByText(/Checking certified dates/)).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Browse categories' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Reload collection' })).toBeTruthy()
})
it('routes empty Saved discovery to Latest', () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  render(<MemoryRouter initialEntries={['/analytics/moments?view=saved']}><AnalyticsMomentsPage /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Find moments to save' }))
  expect(screen.getByRole('tab', { name: 'Latest' }).getAttribute('aria-selected')).toBe('true')
})
// History's unavailable and not-deployed panels are the Day river's now: tests/momentsRiverPage.test.tsx (28 Nov).
it('keeps ranked reads closed while the certificate is unavailable', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const availability = vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  const fetch = vi.spyOn(transport, 'fetchRankedDiscovery').mockImplementation(async scope => emptyVolume(scope, null))
  render(<MemoryRouter initialEntries={['/analytics/moments?view=explore&period=last7']}><AnalyticsMomentsPage /></MemoryRouter>)
  await screen.findByRole('heading', { name: 'Ranked moments unavailable' })
  expect(availability).toHaveBeenCalledTimes(1)
  expect(fetch).not.toHaveBeenCalled()
  expect(screen.queryByText(/No indexed measurement in this selection/)).toBeNull()
})
it('uses certified bounds before requesting a wider Explore collection', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const today = new Date().toISOString().slice(0, 10)
  const boundary = new Date(Date.parse(today) - 5 * 86_400_000).toISOString().slice(0, 10)
  const latestDay = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10)
  const availability = vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockResolvedValue(certifiedAvailability(boundary))
  const fetch = vi.spyOn(transport, 'fetchRankedDiscovery').mockImplementation(async scope => emptyVolume(scope, boundary))
  render(<MemoryRouter initialEntries={[`/analytics/moments?view=explore&period=custom&from=${boundary}&to=${latestDay}`]}><AnalyticsMomentsPage /></MemoryRouter>)
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
  expect(availability).toHaveBeenCalledWith('', expect.any(AbortSignal))
  expect(fetch.mock.calls[0][0]).toMatchObject({ from: boundary, to: today, sort: 'volume' })
  expect(screen.getByText(/Snapshot:/).textContent).toContain(boundary)
})
it('keeps a valid checked range visible while a routine recheck is in flight', async () => {
  const today = new Date().toISOString().slice(0, 10)
  const boundary = new Date(Date.parse(today) - 5 * 86_400_000).toISOString().slice(0, 10)
  let resolve!: (value: availabilityTransport.RankedAvailability) => void
  const fetch = vi.spyOn(availabilityTransport, 'fetchRankedAvailability')
    .mockImplementationOnce(async () => certifiedAvailability(boundary))
    .mockImplementationOnce(() => new Promise(response => { resolve = response }))
  const { result } = renderHook(() => useRankedRetention(true))
  await waitFor(() => expect(result.current.from).toBe(boundary))
  act(() => result.current.refresh())
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  expect(result.current.rechecking).toBe(true)
  expect(result.current.loading).toBe(false)
  expect(result.current.from).toBe(boundary)
  await act(async () => resolve(certifiedAvailability(boundary)))
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.from).toBe(boundary)
})
it('shows full selected eligibility counts without confusing excluded detections with loaded rows', () => {
  const data = { asOf: '2026-09-13T12:00:00Z', from: '2026-09-13', to: '2026-09-14', creator: '', category: null, categoryMissing: false,
    freshness: 'ready', coverage: { state: 'partial', indexedStreams: 2, measuredMinutes: 4 }, facets: [], items: [{ key: 'one' }],
    eligibility: { scope: 'time_creator_category_before_pagination', totalDetections: 60, rankedDetections: 52, excludedDetections: 8 },
  } as unknown as transport.RankedDiscovery
  render(<MemoryRouter><RankedExploreControls params={new URLSearchParams()} now={new Date('2026-09-13T12:00:00Z')} data={data} loading={false} retained={false} error="" invalid={false} onChange={() => {}} onReset={() => {}} onRefresh={() => {}} /></MemoryRouter>)
  expect(screen.getByLabelText('Selection eligibility').textContent).toContain('60 matching detections')
  expect(screen.getByLabelText('Selection eligibility').textContent).toContain('1 of 52 ranked loaded')
  expect(screen.getByLabelText('Selection eligibility').textContent).toContain('8 excluded from volume ranking')
})
it('applies a typed Explore creator once, replacing the URL entry instead of one per keystroke', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const today = new Date().toISOString().slice(0, 10)
  const boundary = new Date(Date.parse(today) - 5 * 86_400_000).toISOString().slice(0, 10)
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockResolvedValue(certifiedAvailability(boundary))
  const fetch = vi.spyOn(transport, 'fetchRankedDiscovery').mockImplementation(async scope => emptyVolume(scope, boundary))
  const navigations: { search: string; type: string }[] = []
  render(<MemoryRouter initialEntries={['/analytics/moments?view=explore']}><AnalyticsMomentsPage /><NavigationLog entries={navigations} /></MemoryRouter>)
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
  const input = screen.getByLabelText('Exact creator login') as HTMLInputElement
  input.focus()
  await act(nextFrame)
  navigations.length = 0
  scrollTo.mockClear()
  for (const value of PARTIAL_LOGINS) fireEvent.change(input, { target: { value } })
  expect(input.value).toBe('creator')
  expect(navigations).toEqual([])
  await act(() => new Promise(resolve => setTimeout(resolve, CREATOR_COMMIT_DELAY_MS + 50)))
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  expect(fetch.mock.calls.map(([scope]) => scope.creator)).toEqual(['', 'creator'])
  expect(navigations.map(entry => entry.type)).toEqual(['REPLACE'])
  expect(new URLSearchParams(navigations[0].search).get('creator')).toBe('creator')
  expect(document.activeElement).toBe(input)
  // Applied in place: the page keeps the reader's place instead of jumping to the top.
  await act(nextFrame)
  expect(scrollTo).not.toHaveBeenCalled()

  // Enter applies at once and cancels the pending pause.
  fireEvent.change(input, { target: { value: 'XQC' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(navigations.map(entry => new URLSearchParams(entry.search).get('creator'))).toEqual(['creator', 'xqc'])
  await act(() => new Promise(resolve => setTimeout(resolve, CREATOR_COMMIT_DELAY_MS + 50)))
  expect(navigations.map(entry => entry.type)).toEqual(['REPLACE', 'REPLACE'])

  // A reset from outside the field wins over the typed value and starts at the top.
  fireEvent.click(screen.getByRole('button', { name: 'Reset Explore' }))
  expect(input.value).toBe('')
  await waitFor(() => expect(screen.getByText(/Snapshot:/).textContent).toContain('All creators'))
  await act(nextFrame)
  expect(scrollTo).toHaveBeenLastCalledWith(0, 0)
})
it('drops a pending Explore creator when navigation from outside the field keeps the same login', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const today = new Date().toISOString().slice(0, 10)
  const boundary = new Date(Date.parse(today) - 5 * 86_400_000).toISOString().slice(0, 10)
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockResolvedValue(certifiedAvailability(boundary))
  const fetch = vi.spyOn(transport, 'fetchRankedDiscovery').mockImplementation(async scope => emptyVolume(scope, boundary))
  const navigations: { search: string; type: string }[] = []
  render(<MemoryRouter initialEntries={['/analytics/moments?view=explore']}><AnalyticsMomentsPage /><NavigationLog entries={navigations} /></MemoryRouter>)
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
  const input = screen.getByLabelText('Exact creator login') as HTMLInputElement
  input.focus()
  navigations.length = 0
  fireEvent.change(input, { target: { value: 'abc' } })
  // A tap that leaves focus in the field (no blur) while the pause is pending.
  fireEvent.click(screen.getByRole('button', { name: 'Reset Explore' }))
  expect((screen.getByLabelText('Exact creator login') as HTMLInputElement).value).toBe('')
  await act(() => new Promise(resolve => setTimeout(resolve, CREATOR_COMMIT_DELAY_MS + 50)))
  expect(navigations.map(entry => new URLSearchParams(entry.search).get('creator'))).toEqual([null])
  expect((screen.getByLabelText('Exact creator login') as HTMLInputElement).value).toBe('')
  expect(fetch.mock.calls.map(([scope]) => scope.creator)).not.toContain('abc')
})
// History's month list (its search and creator rechecks) gave way to the Day river on 28 Nov;
// the river's reads and its archive-date check are tested in tests/momentsRiver.test.ts and tests/momentsRiverPage.test.tsx.
