import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('../src/generated/recap-page-metadata.json', () => ({ default: {
  '/analytics/fixturechan': { title: 'Channel stats', description: 'Measured window', canonicalPath: '/analytics/fixturechan', robots: 'index,follow' },
  '/analytics/fixturechan/123': { title: 'Fixture recap', description: 'Synthetic reviewed summary metadata.', canonicalPath: '/analytics/fixturechan/123', robots: 'index,follow' },
} }))
vi.mock('../src/generated/reviewed-channel-stats.json', () => ({ default: {
  '/analytics/fixturechan': { heading: 'Fixture channel stats', html: '<article><h1>Fixture channel stats</h1></article>',
    baseline: { login: 'fixturechan', streamId: '123', startedAt: '2020-01-01T00:00:00Z', endedAt: null, firstOffset: 0, lastOffset: 3540, measured: 60, messages: 60 } },
} }))
import { ReviewedRecapSummary, useReviewedRecapShown } from '../src/ui/ReviewedRecapSummary'

afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.getElementById('reviewed-recap-summary')?.remove() })
function template(path = '/analytics/fixturechan/123') {
  const element = document.createElement('template')
  element.id = 'reviewed-recap-summary'; element.dataset.canonicalPath = path
  element.innerHTML = '<article><h1>Reviewed synthetic reaction summary</h1><a href="/docs#extension">Install guide</a></article>'
  document.body.appendChild(element)
}
describe('reviewed summary after app boot', () => {
  it('shows the approved channel stats on an in-app visit even with a different document template', () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(null)))
    template()
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/analytics/fixturechan']}><ReviewedRecapSummary /></MemoryRouter></QueryClientProvider>)
    expect(screen.getByRole('heading', { name: 'Fixture channel stats' })).toBeTruthy()
    expect(screen.queryByText('Reviewed synthetic reaction summary')).toBeNull()
  })
  it('shows the released finished sample on an in-app visit during a history outage', async () => {
    const sample = { login: 'fixturechan', streamId: '222', startedAt: '2020-01-02T00:00:00Z', endedAt: '2020-01-02T01:00:00Z',
      firstOffset: 0, lastOffset: 3540, measured: 60, messages: 120, peak: 2, emoteUses: 60,
      moments: [900, 1620, 2460].map(offsetSeconds => ({ offsetSeconds, score: 60, chatCount: 2, emoteCount: 1 })),
      topEmotes: [{ code: 'FixtureEmote', count: 55 }] }
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.startsWith('/_channel-stats/') ? Response.json(sample) : new Response('', { status: 503 })))
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/analytics/fixturechan']}><ReviewedRecapSummary /></MemoryRouter></QueryClientProvider>)
    const link = await screen.findByRole('link', { name: 'Explore this broadcast’s timeline' })
    expect(link.getAttribute('href')).toBe('/analytics/fixturechan/222')
    expect(screen.getByText('FixtureEmote · 55 uses')).toBeTruthy()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })
  it('keeps the same summary and working install link on its exact approved page', () => {
    template()
    render(<MemoryRouter initialEntries={['/analytics/fixturechan/123']}><ReviewedRecapSummary /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Reviewed synthetic reaction summary' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Install guide' }).getAttribute('href')).toBe('/docs#extension')
  })
  it('does not show another page snapshot or an unchecked template', () => {
    template('/analytics/someoneelse/123')
    render(<MemoryRouter initialEntries={['/analytics/fixturechan/123']}><ReviewedRecapSummary /></MemoryRouter>)
    expect(screen.queryByRole('heading')).toBeNull()
  })
  it('tells the session page when the summary owns the h1, and only then', () => {
    function Probe() { return <p>{useReviewedRecapShown() ? 'shown' : 'absent'}</p> }
    render(<MemoryRouter initialEntries={['/analytics/fixturechan/123']}><Probe /></MemoryRouter>)
    // An in-app visit carries no template, so the session heading stays the page's h1.
    expect(screen.getByText('absent')).toBeTruthy()
    cleanup()
    template()
    render(<MemoryRouter initialEntries={['/analytics/fixturechan/123']}><Probe /></MemoryRouter>)
    expect(screen.getByText('shown')).toBeTruthy()
  })
  it('does not show reviewed content on an unknown page', () => {
    template()
    render(<MemoryRouter initialEntries={['/analytics/fixturechan/999']}><ReviewedRecapSummary /></MemoryRouter>)
    expect(screen.queryByRole('heading')).toBeNull()
  })
})
