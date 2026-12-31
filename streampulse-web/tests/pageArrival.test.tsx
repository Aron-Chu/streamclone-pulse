import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { BrowserRouter, Link } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { AppRoutes, preloadOpeningPage } from '../src/routes/index'

let release: (() => void) | undefined
vi.mock('../src/routes/analytics/AnalyticsHubV5Page', async () => {
  await new Promise<void>((resolve) => { release = resolve })
  return { default: () => <h1>The Hub</h1> }
})
vi.mock('../src/routes/public/Terms', () => ({ default: () => <><h1>Terms</h1><Link to="/analytics">Hub</Link></> }))

afterEach(cleanup)

it('shows the next big page as an outline at once, under the site header, then the page', async () => {
  window.history.replaceState(null, '', '/terms')
  await preloadOpeningPage('/terms')
  const { container } = render(<BrowserRouter><AppRoutes /></BrowserRouter>)
  expect(screen.getByRole('heading', { name: 'Terms' })).toBeTruthy()
  expect(container.querySelector('[data-analytics-route-skeleton]')).toBeNull()

  fireEvent.click(screen.getByRole('link', { name: 'Hub' }))
  await act(async () => { await Promise.resolve() })
  const outline = container.querySelector('[data-analytics-route-skeleton]')
  expect(outline?.querySelector('.site-header')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toBe('Opening the Hub')
  expect(screen.queryByRole('heading', { name: 'Terms' })).toBeNull()

  await vi.waitFor(() => { expect(release).toBeDefined() })
  release?.()
  expect(await screen.findByRole('heading', { name: 'The Hub' })).toBeTruthy()
  expect(container.querySelector('[data-analytics-route-skeleton]')).toBeNull()

  // Back keeps the page a reader is leaving until the last one is in, so the browser can put them back in their place.
  await act(async () => {
    const popped = new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }))
    window.history.back()
    await popped
  })
  expect(container.querySelector('[data-analytics-route-skeleton]')).toBeNull()
  expect(screen.getByRole('heading', { name: 'Terms' })).toBeTruthy()
})
