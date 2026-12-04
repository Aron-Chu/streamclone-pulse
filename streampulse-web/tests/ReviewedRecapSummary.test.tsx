import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../src/generated/recap-page-metadata.json', () => ({ default: {
  '/analytics/fixturechan': { title: 'Channel stats', description: 'Measured window', canonicalPath: '/analytics/fixturechan', robots: 'index,follow' },
  '/analytics/fixturechan/123': { title: 'Fixture recap', description: 'Synthetic reviewed summary metadata.', canonicalPath: '/analytics/fixturechan/123', robots: 'index,follow' },
} }))
vi.mock('../src/generated/reviewed-channel-stats.json', () => ({ default: {
  '/analytics/fixturechan': '<article><h1>Fixture channel stats</h1></article>',
} }))
import { ReviewedRecapSummary, useReviewedRecapShown } from '../src/ui/ReviewedRecapSummary'

afterEach(() => { cleanup(); document.getElementById('reviewed-recap-summary')?.remove() })
function template(path = '/analytics/fixturechan/123') {
  const element = document.createElement('template')
  element.id = 'reviewed-recap-summary'; element.dataset.canonicalPath = path
  element.innerHTML = '<article><h1>Reviewed synthetic reaction summary</h1><a href="/docs#extension">Install guide</a></article>'
  document.body.appendChild(element)
}
describe('reviewed summary after app boot', () => {
  it('shows the approved channel stats on an in-app visit even with a different document template', () => {
    template()
    render(<MemoryRouter initialEntries={['/analytics/fixturechan']}><ReviewedRecapSummary /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Fixture channel stats' })).toBeTruthy()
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
