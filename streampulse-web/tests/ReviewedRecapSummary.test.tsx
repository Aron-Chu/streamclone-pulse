import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { Link, MemoryRouter } from 'react-router-dom'

vi.mock('../src/generated/recap-page-metadata.json', () => ({ default: {
  '/analytics/fixturechan': { title: 'Channel stats', description: 'Measured window', canonicalPath: '/analytics/fixturechan', robots: 'index,follow' },
  '/analytics/fixturechan/123': { title: 'Fixture recap', description: 'Synthetic reviewed summary metadata.', canonicalPath: '/analytics/fixturechan/123', robots: 'index,follow' },
  '/analytics/otherchan': { title: 'Other Twitch Chat Stats — StreamPulse', description: 'Measured window', canonicalPath: '/analytics/otherchan', robots: 'index,follow' },
} }))
type LoadResult = { ok: true; html: string } | { ok: false; reason: 'unavailable' | 'invalid' }
const mockChannelHtml: Record<string, string> = {
  '/analytics/fixturechan': '<article><h1>Fixture channel stats</h1></article>',
  '/analytics/otherchan': '<article><h1>Other channel stats</h1></article>',
}
const mockCache = new Map<string, string>()
/** Per-path overrides: a fixed failure, or a pending promise the test settles itself. */
const mockLoads = new Map<string, () => Promise<LoadResult>>()
const reloadState = { started: false }
vi.mock('../src/ui/staleBuildReload', () => ({ staleBuildReloadStarted: () => reloadState.started }))
vi.mock('../src/ui/reviewedChannelStatsLoader', () => ({
  hasReviewedChannelStats: (path: string) => mockCache.has(path) || Object.prototype.hasOwnProperty.call(mockChannelHtml, path),
  getCachedReviewedChannelHtml: (path: string) => mockCache.get(path) ?? null,
  seedReviewedChannelHtml: (path: string, html: string) => { mockCache.set(path, html) },
  loadReviewedChannelHtml: (path: string): Promise<LoadResult> => {
    const override = mockLoads.get(path)
    if (override) return override()
    const html = mockChannelHtml[path] ?? null
    if (!html) return Promise.resolve({ ok: false, reason: 'invalid' })
    mockCache.set(path, html)
    return Promise.resolve({ ok: true, html })
  },
  resetReviewedChannelHtmlCache: () => { mockCache.clear() },
}))
import { RELOAD_GRACE_MS, ReviewedRecapSummary, useReviewedRecapShown } from '../src/ui/ReviewedRecapSummary'

afterEach(() => {
  cleanup(); mockCache.clear(); mockLoads.clear(); reloadState.started = false
  vi.useRealTimers(); vi.unstubAllGlobals()
  document.getElementById('reviewed-recap-summary')?.remove()
})
function deferred() {
  let resolve!: (result: LoadResult) => void
  const promise = new Promise<LoadResult>(r => { resolve = r })
  return { promise, resolve }
}
const unavailable = (): Promise<LoadResult> => Promise.resolve({ ok: false, reason: 'unavailable' })
function Nav() {
  return <nav><Link to="/analytics/fixturechan">Fixture</Link><Link to="/analytics/otherchan">Other</Link><Link to="/elsewhere">Elsewhere</Link></nav>
}
function template(path = '/analytics/fixturechan/123') {
  const element = document.createElement('template')
  element.id = 'reviewed-recap-summary'; element.dataset.canonicalPath = path
  element.innerHTML = '<article><h1>Reviewed synthetic reaction summary</h1><a href="/docs#extension">Install guide</a></article>'
  document.body.appendChild(element)
}
describe('reviewed summary after app boot', () => {
  it('loads the approved channel stats on demand on an in-app visit even with a different document template', async () => {
    template()
    render(<MemoryRouter initialEntries={['/analytics/fixturechan']}><ReviewedRecapSummary /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Fixture channel stats' })).toBeTruthy()
    expect(screen.queryByText('Reviewed synthetic reaction summary')).toBeNull()
  })
  it('keeps the same summary and working install link on its exact approved page', () => {
    template()
    render(<MemoryRouter initialEntries={['/analytics/fixturechan/123']}><ReviewedRecapSummary /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Reviewed synthetic reaction summary' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Install guide' }).getAttribute('href')).toBe('/docs#extension')
    // No second install card: the header has Add to Chrome and the footer has Analytics preferences.
    expect(screen.queryByRole('link', { name: 'Add StreamPulse to Chrome' })).toBeNull()
    expect(screen.queryByText('Analytics preferences')).toBeNull()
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

describe('reviewed channel summary that fails to load', () => {
  it('ends the busy state with the page heading and a document link to the saved profile', async () => {
    mockLoads.set('/analytics/otherchan', unavailable)
    const { container } = render(<MemoryRouter initialEntries={['/analytics/otherchan']}><ReviewedRecapSummary /></MemoryRouter>)
    expect(await screen.findByRole('heading', { level: 1, name: 'Other Twitch Chat Stats' })).toBeTruthy()
    expect(container.querySelector('[aria-busy]')).toBeNull()
    expect(container.querySelector('[data-reviewed-recap-loading]')).toBeNull()
    const reload = screen.getByRole('link', { name: 'Reload this profile' })
    // A plain anchor (a document load), not a router Link that would reuse the failed chunk.
    expect(reload.getAttribute('href')).toBe('/analytics/otherchan')
    expect(screen.getByRole('alert').textContent).toContain('didn’t load')
  })
  it('says the visitor is offline when the browser reports it', async () => {
    vi.stubGlobal('navigator', { ...navigator, onLine: false })
    mockLoads.set('/analytics/otherchan', unavailable)
    render(<MemoryRouter initialEntries={['/analytics/otherchan']}><ReviewedRecapSummary /></MemoryRouter>)
    expect((await screen.findByRole('alert')).textContent).toContain('offline')
  })
  it('stays busy while the one automatic reload is under way, then explains if it never lands', async () => {
    vi.useFakeTimers()
    reloadState.started = true
    mockLoads.set('/analytics/otherchan', unavailable)
    const { container } = render(<MemoryRouter initialEntries={['/analytics/otherchan']}><ReviewedRecapSummary /></MemoryRouter>)
    await act(async () => { await Promise.resolve() })
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy()
    expect(screen.queryByRole('heading')).toBeNull()
    await act(async () => { vi.advanceTimersByTime(RELOAD_GRACE_MS) })
    expect(container.querySelector('[aria-busy]')).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Other Twitch Chat Stats' })).toBeTruthy()
  })
  it('explains broken chunk data at once, since no reload can fix the same build', async () => {
    reloadState.started = true
    mockLoads.set('/analytics/otherchan', () => Promise.resolve({ ok: false, reason: 'invalid' }))
    render(<MemoryRouter initialEntries={['/analytics/otherchan']}><ReviewedRecapSummary /></MemoryRouter>)
    expect(await screen.findByRole('link', { name: 'Reload this profile' })).toBeTruthy()
  })
  it('never lets a late answer for the previous creator replace the current one', async () => {
    const slow = deferred()
    mockLoads.set('/analytics/fixturechan', () => slow.promise)
    render(<MemoryRouter initialEntries={['/analytics/fixturechan']}><Nav /><ReviewedRecapSummary /></MemoryRouter>)
    await act(async () => { screen.getByRole('link', { name: 'Other' }).click() })
    expect(await screen.findByRole('heading', { name: 'Other channel stats' })).toBeTruthy()
    await act(async () => { slow.resolve({ ok: true, html: '<article><h1>Fixture channel stats</h1></article>' }) })
    expect(screen.getByRole('heading', { name: 'Other channel stats' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Fixture channel stats' })).toBeNull()
  })
  it('never shows the previous creator’s failure on the next creator', async () => {
    const slow = deferred()
    mockLoads.set('/analytics/fixturechan', unavailable)
    mockLoads.set('/analytics/otherchan', () => slow.promise)
    const { container } = render(<MemoryRouter initialEntries={['/analytics/fixturechan']}><Nav /><ReviewedRecapSummary /></MemoryRouter>)
    expect(await screen.findByRole('link', { name: 'Reload this profile' })).toBeTruthy()
    await act(async () => { screen.getByRole('link', { name: 'Other' }).click() })
    expect(screen.queryByRole('link', { name: 'Reload this profile' })).toBeNull()
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy()
    await act(async () => { slow.resolve({ ok: true, html: '<article><h1>Other channel stats</h1></article>' }) })
    expect(screen.getByRole('heading', { name: 'Other channel stats' })).toBeTruthy()
  })
  it('asks again when the visitor comes back to a profile that failed', async () => {
    let attempts = 0
    mockLoads.set('/analytics/otherchan', () => {
      attempts += 1
      return attempts === 1 ? unavailable() : Promise.resolve({ ok: true, html: '<article><h1>Other channel stats</h1></article>' })
    })
    render(<MemoryRouter initialEntries={['/analytics/otherchan']}><Nav /><ReviewedRecapSummary /></MemoryRouter>)
    expect(await screen.findByRole('link', { name: 'Reload this profile' })).toBeTruthy()
    await act(async () => { screen.getByRole('link', { name: 'Elsewhere' }).click() })
    await act(async () => { screen.getByRole('link', { name: 'Other' }).click() })
    expect(await screen.findByRole('heading', { name: 'Other channel stats' })).toBeTruthy()
    expect(attempts).toBe(2)
  })
})
