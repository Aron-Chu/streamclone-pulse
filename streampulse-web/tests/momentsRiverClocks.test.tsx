import { cleanup, render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import * as availabilityTransport from '../src/lib/discoveryAvailability'
import * as rankedTransport from '../src/lib/discoveryRanked'

// The page builds its clock when it loads, so the time zone is set before anything is imported.
const zone = vi.hoisted(() => { const before = process.env.TZ; process.env.TZ = 'America/New_York'; return before })
import AnalyticsMomentsPage from '../src/routes/analytics/AnalyticsMomentsPage'

vi.mock('../src/hooks/useMomentProfiles', () => ({ useMomentProfiles: (rows: unknown) => rows }))
vi.mock('../src/hooks/usePublicHubData', () => ({ usePublicHubData: vi.fn(() => ({ data: null, loading: false })) }))
vi.mock('../src/ui/components/analytics/AnalyticsFigmaShell', () => ({ AnalyticsFigmaShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  if (zone == null) delete process.env.TZ; else process.env.TZ = zone
})

it('says when a day starts by that day’s own clock, where the clocks changed', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-04T18:00:00Z'))
  // Every section counts as near, so the reads are made.
  vi.stubGlobal('IntersectionObserver', undefined)
  const from = '2026-10-28', through = '2026-11-04', asOf = '2026-11-04T18:00:00Z'
  vi.spyOn(availabilityTransport, 'fetchRankedAvailability').mockResolvedValue({ schemaVersion: 2, asOf, serverToday: through, certifiedFrom: from, certifiedThroughExclusive: through, verifiedAt: asOf,
    certificateGeneration: null, login: '', days: [], months: [], archive: { from, throughExclusive: through } } as unknown as availabilityTransport.RankedAvailability)
  vi.spyOn(rankedTransport, 'fetchRankedDiscovery').mockImplementation(async scope => ({
    schemaVersion: 2, state: 'ready', sort: scope.sort, from: scope.from, to: scope.to, creator: '', items: [], facets: [], nextCursor: null, days: [], nights: [],
    eligibility: { totalDetections: 0, rankedDetections: 0 }, coverage: { state: 'partial' }, indexedRetentionStart: from, certifiedThroughExclusive: through, certificateGeneration: null,
  }) as unknown as rankedTransport.RankedDiscovery)
  render(<MemoryRouter initialEntries={['/analytics/moments']}><AnalyticsMomentsPage /></MemoryRouter>)
  await waitFor(() => expect(document.querySelectorAll('.mr-zone')).toHaveLength(2))
  const [now, changed] = [...document.querySelectorAll('.mr-zone')]
  expect(now!.textContent!.replace(/\s/g, ' ')).toBe('Dates here are UTC days, 7:00 PM to 7:00 PM your time. Each card shows your time.')
  expect(changed!.textContent!.replace(/\s/g, ' ')).toBe('Your clocks changed here: this day and earlier ones start at 8:00 PM your time.')
  // New York changed at 06:00 UTC on 1 November: that UTC day began on the old time.
  expect((changed!.nextElementSibling as HTMLElement).dataset.mark).toBe('2026-11-01')
})
