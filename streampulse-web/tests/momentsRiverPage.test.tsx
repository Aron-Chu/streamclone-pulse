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
/** Without its past days the page offers the newest recaps instead (4A, 31 Dec). */
const findRecaps = async () => within((await screen.findByRole('heading', { level: 2, name: 'Recent recaps' })).closest('section')!)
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
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('opens the Day river at the bare address, with no view tabs and one read of the archive’s dates', async () => {
  const availability = vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(404, { error: '404 page not found' }))
  renderMoments('/analytics/moments')
  expect(screen.getByRole('heading', { name: 'Live now' })).toBeTruthy()
  const recaps = await findRecaps()
  expect(recaps.getByRole('status').textContent).toBe('The big moments from past days aren’t here yet. These streams are ready to read.')
  expect(screen.queryByText('Past days aren’t here yet.')).toBeNull()
  expect(document.body.textContent).not.toMatch(/server|switched on|sweep/)
  expect(screen.queryAllByRole('tab')).toHaveLength(0)
  expect(screen.getByRole('link', { name: 'Latest moments' }).getAttribute('href')).toBe('/analytics/moments?view=recent')
  expect(screen.queryByText(/Ranked Explore is not deployed/)).toBeNull()
  expect(availability).toHaveBeenCalledTimes(1)
  expect(availability).toHaveBeenCalledWith('', expect.any(AbortSignal))
})

it('sends a History address to the river, keeping its creator', async () => {
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(404, { error: '404 page not found' }))
  renderMoments('/analytics/moments?collection=history&creator=fixturealpha')
  await findNotice('Past days aren’t here yet.')
  await waitFor(() => expect(currentUrl).toBe('/analytics/moments?creator=fixturealpha&scope=creator'))
  expect(screen.queryAllByRole('tab')).toHaveLength(0)
})

it('says the archive isn’t open when it answers unavailable, instead of showing an empty archive, and offers Latest', async () => {
  const availability = vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  renderMoments('/analytics/moments')
  const recaps = await findRecaps()
  expect(recaps.getByRole('status').textContent).toBe('The big moments from past days are off for now. These streams are ready to read.')
  const links = recaps.getAllByRole('link').map(link => link.getAttribute('href')!)
  expect(links.length).toBeGreaterThan(0)
  expect(links.length).toBeLessThanOrEqual(4)
  expect(new Set(links).size).toBe(links.length)
  expect(screen.queryByText(/temporarily unavailable|Try again later/)).toBeNull()
  expect(screen.queryByText(/No moments/)).toBeNull()
  expect(availability).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull()
  fireEvent.click(screen.getByRole('link', { name: 'Latest moments' }))
  expect(screen.getByRole('tab', { name: 'Latest' }).getAttribute('aria-selected')).toBe('true')
})

it('a shared moment on an archive that isn’t open says so in the same words as the page', async () => {
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  renderMoments(`/analytics/moments?day=${daysBefore(1)}&pick=dm_${'1'.repeat(32)}`)
  await screen.findByText('Past days aren’t here right now, so this moment can’t be opened.')
  expect(screen.queryByText(/didn’t load/)).toBeNull()
})

it('still says the dates couldn’t be checked for any other failure', async () => {
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(500, { error: 'internal' }))
  renderMoments('/analytics/moments')
  await findNotice('Past days didn’t load.')
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  expect((await findRecaps()).getByRole('status').textContent).toBe('These streams are ready to read.')
})

it.each([['unavailable', 503, 'discovery_unavailable'], ['failing', 500, 'internal']] as const)('keeps the recaps in place while an %s archive is asked again', async (_, status, code) => {
  const failure = normalizeApiError(status, { error: code })
  const availability = vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(failure)
  renderMoments('/analytics/moments')
  const recaps = await findRecaps()
  const link = recaps.getAllByRole('link')[0]!
  link.focus()
  // Coming back to the tab asks again; the answer is held back so the wait itself can be looked at.
  let answer = () => {}
  availability.mockImplementation(() => new Promise((_, reject) => { answer = () => reject(failure) }))
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  expect(availability).toHaveBeenCalledTimes(2)
  expect(document.activeElement).toBe(link)
  await act(async () => answer())
  expect(document.activeElement).toBe(link)
  const again = screen.queryByRole('button', { name: 'Try again' })
  if (status === 500) {
    fireEvent.click(again!)
    await waitFor(() => expect(availability).toHaveBeenCalledTimes(3))
    expect(screen.getByText('Looking for past days…')).toBeTruthy()
    expect(document.body.contains(link)).toBe(true)
  }
})

it('keeps the old words for a 503 with any other code', async () => {
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'upstream_busy' }))
  renderMoments('/analytics/moments')
  await findNotice('Past days didn’t load.')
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

/** A month read of `count` moments on `day`, biggest first, the biggest with its clip's frame; other reads hold the same rows. */
function monthOf(count: number, day: string, from: string, through: string) {
  return vi.spyOn(rankedTransport, 'fetchRankedDiscovery').mockImplementation(async scope => ({
    schemaVersion: 2, state: 'ready', sort: scope.sort, from: scope.from, to: scope.to, creator: '', facets: [], nextCursor: null,
    eligibility: { totalDetections: count, rankedDetections: count }, coverage: { state: 'partial' },
    indexedRetentionStart: from, certifiedThroughExclusive: through, certificateGeneration: null, days: [], nights: [],
    items: day < scope.from || day >= scope.to ? [] : Array.from({ length: Math.min(count, scope.limit ?? 50) }, (_, index) => ({
      key: `k${index}`, detectionId: `dm_${String(index).padStart(32, '0')}`, rank: index + 1, score: 900 - index, login: `fixture${index}`, displayName: `Fixture${index}`,
      streamId: `s${index}`, offsetSeconds: 600, at: Date.parse(`${day}T12:00:00Z`) + index * 60_000, label: 'Chat spike', chatPerMin: 900 - index, emotesPerMin: 5,
      ...(index ? {} : { clipId: 'Clip', clipUrl: 'https://clips.twitch.tv/Clip', clipThumbnailUrl: 'https://static-cdn.jtvnw.net/fixture-clip.jpg' }) })),
  }) as unknown as rankedTransport.RankedDiscovery)
}
const bestRows = () => [...document.querySelectorAll<HTMLElement>('.mr-day-best')]
/** The archive on a fixed day, so a month is known to be running and the one before it over. */
function archiveIn(from: string, through: string) {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(`${through}T12:00:00Z`) })
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockResolvedValue(archiveAvailability(from, through))
}

it('opens each month with its best, says so far while it runs, and marks the biggest', async () => {
  vi.stubGlobal('IntersectionObserver', undefined)
  archiveIn('2026-10-20', '2026-11-28')
  const fetch = monthOf(12, '2026-11-20', '2026-10-20', '2026-11-28')
  renderMoments('/analytics/moments')
  const row = (await screen.findByRole('heading', { name: 'Best of November so far' })).closest<HTMLElement>('.mr-day-best')!
  await waitFor(() => expect(row.querySelectorAll('.mr-card:not(.mr-card-wait)')).toHaveLength(8))
  expect(within(row).getByText('each streamer’s biggest minute, up to Fri 27 Nov')).toBeTruthy()
  // First under its month's heading, before the days.
  expect(row.previousElementSibling?.className).toBe('mr-month')
  const cards = [...row.querySelectorAll<HTMLElement>('.mr-card')]
  expect(cards[0]!.textContent).toContain('Biggest')
  expect(cards[0]!.getAttribute('aria-label')).toMatch(/^Fixture0, 900 chat a minute, biggest, Friday 20 November/)
  expect(cards[0]!.textContent).toContain('Fri 20 Nov')
  expect(cards[1]!.textContent).not.toContain('Biggest')
  // The clip's frame, and the card without it once that picture fails.
  const photo = cards[0]!.querySelector('.mr-photo')!
  expect(photo.getAttribute('src')).toBe('https://static-cdn.jtvnw.net/fixture-clip.jpg')
  fireEvent.error(photo)
  expect(cards[0]!.querySelector('.mr-photo')).toBeNull()
  // The month's one read fills it: no read of its own.
  expect(fetch.mock.calls.filter(([scope]) => scope.from === '2026-11-01' && scope.to === '2026-11-28')).toHaveLength(1)
  // October is over and has nothing here: no row, and never "so far".
  await waitFor(() => expect(bestRows()).toHaveLength(1))
  fireEvent.click(cards[1]!)
  await waitFor(() => expect(currentUrl).toContain('day=2026-11-20&pick=dm_'))
})

it('names a finished month without so far', async () => {
  vi.stubGlobal('IntersectionObserver', undefined)
  archiveIn('2026-10-20', '2026-11-28')
  monthOf(5, '2026-10-25', '2026-10-20', '2026-11-28')
  renderMoments('/analytics/moments')
  await waitFor(() => expect(bestRows().map(row => row.querySelector('h3')!.textContent)).toEqual(['Best of October']))
  expect(within(bestRows()[0]!).getByText('each streamer’s biggest minute')).toBeTruthy()
})

it('leaves the best row out when a month has fewer than three moments, or its read fails', async () => {
  vi.stubGlobal('IntersectionObserver', undefined)
  archiveIn('2026-11-01', '2026-11-28')
  const fetch = monthOf(2, '2026-11-20', '2026-11-01', '2026-11-28')
  renderMoments('/analytics/moments')
  await waitFor(() => expect(fetch).toHaveBeenCalled())
  await waitFor(() => expect(bestRows()).toHaveLength(0))
  cleanup()
  fetch.mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  renderMoments('/analytics/moments')
  // Said once for the month, in its heading.
  await waitFor(() => expect(document.querySelectorAll('.mr-month-error')).toHaveLength(1))
  expect(bestRows()).toHaveLength(0)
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
  await findNotice('Looking for past days…')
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
  // The first mismatch checks again by itself. The notice can show before that second check starts, so wait for it.
  const settled = async (calls: number) => {
    await waitFor(() => expect(availability).toHaveBeenCalledTimes(calls))
    await findNotice('The list of past days changed.')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 150)) })
    expect(availability).toHaveBeenCalledTimes(calls)
  }
  await settled(2)
  expect(screen.queryByText(/No moments\.|Settled through/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Load again' }))
  await settled(3)
})

/**
 * An archive of three days, Wed 25 to Fri 27 November, each day's moments a page of two at a time. `answer` decides each
 * day read: true answers it, false fails it, a promise holds it.
 */
function threeDays(moments: Record<string, number>, answer: (day: string, cursor: string | null) => boolean | Promise<boolean> = () => true) {
  vi.stubGlobal('IntersectionObserver', undefined)
  archiveIn('2026-11-25', '2026-11-28')
  const pool = Object.entries(moments).flatMap(([day, count]) => Array.from({ length: count }, (_, index) => ({
    key: `${day}-${index}`, detectionId: `dm_${day.replace(/-/g, '')}${String(index).padStart(24, '0')}`, score: 900 - index, login: `on${day.slice(8)}n${index}`,
    displayName: `On${day.slice(8)}n${index}`, streamId: `s${day.slice(8)}${index}`, offsetSeconds: 600, at: Date.parse(`${day}T12:00:00Z`) + index * 60_000, label: 'Chat spike', chatPerMin: 900 - index, emotesPerMin: 5,
  })))
  const reads: string[] = []
  const fetch = vi.spyOn(rankedTransport, 'fetchRankedDiscovery').mockImplementation(async (scope, _signal, cursor) => {
    const isDay = Date.parse(scope.to) - Date.parse(scope.from) === 86_400_000
    if (isDay) {
      reads.push(`${scope.from.slice(8)}${cursor ? `+${cursor}` : ''}`)
      if (!await answer(scope.from, cursor ?? null)) throw normalizeApiError(500, { error: 'internal' })
    }
    const all = pool.filter(item => item.detectionId.slice(3, 11) >= scope.from.replace(/-/g, '') && item.detectionId.slice(3, 11) < scope.to.replace(/-/g, '')).sort((a, b) => b.score - a.score || b.at - a.at)
    const start = Number(cursor ?? 0), size = isDay ? 2 : 50
    return { schemaVersion: 2, state: 'ready', sort: scope.sort, from: scope.from, to: scope.to, creator: '', facets: [], nextCursor: start + size < all.length ? String(start + size) : null,
      eligibility: { totalDetections: all.length, rankedDetections: all.length }, coverage: { state: 'partial' }, indexedRetentionStart: '2026-11-25', certifiedThroughExclusive: '2026-11-28',
      certificateGeneration: null, nights: [], days: Object.entries(moments).map(([day, count]) => ({ day, state: 'measured', streams: 1, measuredMinutes: 60, moments: count, best: null })),
      items: all.slice(start, start + size).map((item, index) => ({ ...item, rank: start + index + 1 })) } as unknown as rankedTransport.RankedDiscovery
  })
  return { pool, reads, fetch }
}
const searchFor = (words: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: words } })
const foot = () => document.querySelector<HTMLElement>('.mr-search-foot')!
const said = () => document.querySelector('[data-mr-said]')!.textContent
const cardsOf = (day: string) => document.querySelectorAll(`[data-mark="${day}"] .mr-card[data-key]`)

it('a search with a day it couldn’t read names that day, on the page and aloud, and retries only that day', async () => {
  let up = false
  const { reads } = threeDays({ '2026-11-27': 2, '2026-11-26': 1, '2026-11-25': 1 }, day => up || day !== '2026-11-25')
  renderMoments('/analytics/moments')
  await waitFor(() => expect(cardsOf('2026-11-26')).toHaveLength(1))
  await waitFor(() => expect(reads.filter(read => read === '25').length).toBeGreaterThan(0))
  searchFor('nomatch')
  await waitFor(() => expect(foot().textContent).toContain('We couldn’t check Wed 25 Nov.'))
  const partial = 'No matches for “nomatch” so far. Checked every moment back to Thu 26 Nov. We couldn’t check Wed 25 Nov.'
  expect([...foot().querySelectorAll('p')].map(line => line.firstChild!.textContent!.trim()).join(' ')).toContain('Checked every moment back to Thu 26 Nov.')
  await waitFor(() => expect(said()).toBe(partial))
  expect(document.body.textContent).not.toContain('Checked every moment in the archive')

  // A day that matches stays on the page beside the day that failed.
  searchFor('on26n0')
  await waitFor(() => expect(cardsOf('2026-11-26')).toHaveLength(1))
  expect(foot().textContent).toContain('We couldn’t check Wed 25 Nov.')
  await waitFor(() => expect(said()).toContain('We couldn’t check Wed 25 Nov.'))

  // A retry that fails again says so again; one that works completes the search. Neither reads a good day twice.
  const before = reads.length
  fireEvent.click(within(foot()).getByRole('button', { name: 'Try again' }))
  expect(document.activeElement).toBe(foot())
  await within(foot()).findByRole('button', { name: 'Try again' })
  up = true
  fireEvent.click(within(foot()).getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(foot().textContent).toContain('Checked every moment in the archive.'))
  expect(new Set(reads.slice(before))).toEqual(new Set(['25']))
  expect(cardsOf('2026-11-26')).toHaveLength(1)
  searchFor('nomatch')
  await waitFor(() => expect(said()).toBe('No moments match “nomatch”. Checked every moment in the archive.'))
})

it('never claims the whole archive while a day is still being read', async () => {
  let answer = (_: boolean) => {}
  const held = new Promise<boolean>(resolve => { answer = resolve })
  threeDays({ '2026-11-27': 1, '2026-11-26': 1, '2026-11-25': 1 }, day => day === '2026-11-25' ? held : true)
  renderMoments('/analytics/moments')
  await waitFor(() => expect(cardsOf('2026-11-26')).toHaveLength(1))
  searchFor('nomatch')
  await waitFor(() => expect(foot().textContent).toContain('Still checking Wed 25 Nov.'))
  expect(foot().getAttribute('aria-busy')).toBe('true')
  await waitFor(() => expect(said()).toBe('No matches for “nomatch” so far. Checked every moment back to Thu 26 Nov. Still checking Wed 25 Nov.'))
  await act(async () => answer(true))
  await waitFor(() => expect(said()).toBe('No moments match “nomatch”. Checked every moment in the archive.'))
  expect(foot().getAttribute('aria-busy')).toBeNull()
})

it('shows every moment of the archive once its pages are read, and none twice in a row', async () => {
  const { pool } = threeDays({ '2026-11-27': 5, '2026-11-26': 1, '2026-11-25': 2 })
  renderMoments('/analytics/moments')
  await waitFor(() => expect(cardsOf('2026-11-27')).toHaveLength(2))
  // A search matching every moment reads the rest of the newest day a page at a time.
  searchFor('on2')
  for (const count of [4, 5]) {
    fireEvent.click(await within(foot()).findByRole('button', { name: 'Search more of these days' }))
    await waitFor(() => expect(cardsOf('2026-11-27')).toHaveLength(count))
  }
  await waitFor(() => expect(foot().textContent).toContain('Checked every moment in the archive.'))
  const rows = [...document.querySelectorAll<HTMLElement>('.mr-day[data-mark], [data-mark^="2026-11-"]')].filter(row => /^\d{4}-\d\d-\d\d$/.test(row.dataset.mark ?? ''))
  const keys = rows.flatMap(row => [...row.querySelectorAll<HTMLElement>('.mr-card[data-key]')].map(card => card.dataset.key!))
  expect(keys).toHaveLength(new Set(keys).size)
  const best = [...document.querySelectorAll<HTMLElement>('.mr-day-best .mr-card[data-key]')].map(card => card.dataset.key!)
  expect(best).toHaveLength(new Set(best).size)
  // Every moment by name: one left out, or a stranger in its place, is not made up for by the count.
  const made = pool.map(item => item.key).sort()
  expect([...new Set([...keys, ...best])].sort()).toEqual(made)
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

it('says how long ago a live moment was, and its day once it opens', async () => {
  // A stream can be live since yesterday: 10:07 PM alone reads as tonight (29 Dec).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 29, 16, 30) })
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network disabled in tests') }))
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  vi.spyOn(discoveryMoments, 'checkMomentSource').mockResolvedValue({ vodHref: null, liveHref: null, pendingArchive: true, reason: 'pending' })
  const row = (login: string, streamId: string, at: Date) => ({ login, displayName: login, streamId, offsetSeconds: 3600, at: at.getTime(),
    score: 100, label: 'Chat spike', chatPerMin: 420, topEmotes: [] })
  const rows = [row('fresh', '1', new Date(2026, 11, 29, 16, 18)), row('today', '2', new Date(2026, 11, 29, 14, 5)),
    row('overnight', '3', new Date(2026, 11, 28, 22, 7)), row('marathon', '4', new Date(2026, 11, 27, 9, 0))]
  vi.mocked(publicHub.usePublicHubData).mockImplementation(() => ({ data: { generatedAt: new Date().toISOString(), livePulseMoments: rows }, loading: false, error: null, loadSource: 'full' }) as unknown as publicHub.PublicHubState)
  const clock = (at: Date) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(at)
  try {
    renderMoments('/analytics/moments')
    const card = async (login: string) => (await screen.findByText(login, { selector: '.mr-day-live .mr-sub b' })).closest<HTMLElement>('.mr-card')!
    const overnight = await card('overnight')
    expect((await card('fresh')).textContent).toContain('12 min ago')
    expect((await card('today')).textContent).toContain('2 h ago')
    expect(overnight.textContent).toContain('18 h ago')
    expect((await card('marathon')).textContent).toContain('55 h ago')
    // The card shows the age alone; its name says the day and the clock too.
    expect(overnight.textContent).not.toContain('Yesterday')
    expect(overnight.getAttribute('aria-label')).toContain(`live now, 18 h ago, Yesterday ${clock(new Date(2026, 11, 28, 22, 7))}`)
    expect((await card('today')).getAttribute('aria-label')).toContain(`2 h ago, ${clock(new Date(2026, 11, 29, 14, 5))}`)
    fireEvent.click(overnight)
    const sheet = await screen.findByRole('dialog', { name: 'Moment: overnight' })
    expect(sheet.querySelector('h2')!.textContent).toBe(`Live · 18 h ago, Yesterday ${clock(new Date(2026, 11, 28, 22, 7))}`)
  } finally {
    vi.useRealTimers()
    vi.mocked(publicHub.usePublicHubData).mockImplementation(() => ({ data: null, loading: false }) as unknown as publicHub.PublicHubState)
  }
})

it('puts a live card’s own link in the address, and the link opens it again after Live now has dropped it', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network disabled in tests') }))
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockRejectedValue(normalizeApiError(503, { error: 'discovery_unavailable' }))
  vi.spyOn(discoveryMoments, 'checkMomentSource').mockResolvedValue({ vodHref: null, liveHref: null, pendingArchive: true, reason: 'pending' })
  const row = (login: string, streamId: string, offsetSeconds: number) => ({ login, displayName: login, streamId, offsetSeconds, at: Date.now() - 60_000,
    score: 100, label: 'Chat spike', chatPerMin: 420, topEmotes: [] })
  let rows = [row('typicalgamer', '318788413912', 59964.4)]
  vi.mocked(publicHub.usePublicHubData).mockImplementation(() => ({ data: { generatedAt: new Date().toISOString(), livePulseMoments: rows }, loading: false, error: null, loadSource: 'full' }) as unknown as publicHub.PublicHubState)
  try {
    renderMoments('/analytics/moments?order=newest')
    const card = (await screen.findByText('typicalgamer', { selector: '.mr-day-live .mr-sub b' })).closest<HTMLElement>('.mr-card')!
    fireEvent.click(card)
    const sheet = await screen.findByRole('dialog', { name: 'Moment: typicalgamer' })
    const link = currentUrl
    expect(link).toBe('/analytics/moments?order=newest&login=typicalgamer&stream=318788413912&offset=59964')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(currentUrl).toBe('/analytics/moments?order=newest')
    cleanup()
    // Reloaded: the browser keeps the entry's state, and the row has since left Live now.
    rows = [row('rezonfn', '319494856423', 24226)]
    render(<MemoryRouter initialEntries={[{ pathname: '/analytics/moments', search: link.slice(link.indexOf('?')),
      state: { riverLive: JSON.stringify(['typicalgamer', '318788413912', 59964.4]) } }]}><AnalyticsMomentsPage /><UrlProbe /></MemoryRouter>)
    const again = await screen.findByRole('dialog', { name: 'Moment: typicalgamer' })
    expect(currentUrl).toBe(link)
    fireEvent.click(within(again).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(currentUrl).toBe('/analytics/moments?order=newest')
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
