import { act, fireEvent, render, screen, cleanup } from '@testing-library/react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AnalyticsPreferences } from '../src/ui/components/AnalyticsPreferences'
import Privacy from '../src/routes/public/Privacy'

const analytics = vi.hoisted(() => ({
  preference: 'unset' as 'allowed' | 'declined' | 'unset',
  blocked: false,
  configured: true,
  subscribers: new Set<() => void>(),
  setPreference: vi.fn(),
}))

vi.mock('../src/lib/productAnalytics', () => ({
  getAnalyticsPreference: () => analytics.preference,
  setAnalyticsPreference: (preference: 'allowed' | 'declined') => {
    analytics.setPreference(preference)
    analytics.preference = preference
    analytics.subscribers.forEach(subscriber => subscriber())
  },
  subscribeAnalyticsPreference: (subscriber: () => void) => {
    analytics.subscribers.add(subscriber)
    return () => { analytics.subscribers.delete(subscriber) }
  },
  analyticsBlockedByBrowser: () => analytics.blocked,
  analyticsConfigured: () => analytics.configured,
}))

beforeEach(() => {
  cleanup()
  analytics.preference = 'unset'
  analytics.blocked = false
  analytics.configured = true
  analytics.subscribers.clear()
  analytics.setPreference.mockClear()
})

describe('voluntary public website analytics preferences', () => {
  it('starts off with an unforced, closed disclosure and collects no consent on render', () => {
    render(<AnalyticsPreferences />)
    const disclosure = screen.getByText('Analytics preferences').closest('details')!
    expect(disclosure.open).toBe(false)
    expect(screen.getByRole('status', { hidden: true }).textContent).toBe('Anonymous website analytics are off.')
    expect(analytics.setPreference).not.toHaveBeenCalled()
  })

  it('lets a visitor explicitly opt in, then withdraw without navigating away', () => {
    render(<AnalyticsPreferences />)
    fireEvent.click(screen.getByText('Analytics preferences'))
    fireEvent.click(screen.getByRole('button', { name: 'Allow anonymous analytics' }))
    expect(analytics.setPreference).toHaveBeenCalledWith('allowed')
    expect(screen.getByRole('status').textContent).toContain('analytics are on')
    const allow = screen.getByRole('button', { name: 'Allow anonymous analytics', pressed: true })
    expect(allow.hasAttribute('disabled')).toBe(false)
    allow.focus()
    fireEvent.click(allow)
    expect(document.activeElement).toBe(allow)
    expect(analytics.setPreference).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Turn analytics off' }))
    expect(analytics.setPreference).toHaveBeenLastCalledWith('declined')
    expect(screen.getByRole('button', { name: 'Keep analytics off', pressed: true })).toBeTruthy()
    expect(allow.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('status').textContent).toBe('Anonymous website analytics are off.')
  })

  it('honors a browser privacy signal even when an old saved choice allowed analytics', () => {
    analytics.preference = 'allowed'
    analytics.blocked = true
    render(<AnalyticsPreferences />)
    fireEvent.click(screen.getByText('Analytics preferences'))
    const allow = screen.getByRole('button', { name: 'Allow anonymous analytics' })
    expect(allow.hasAttribute('disabled')).toBe(true)
    fireEvent.click(allow)
    expect(analytics.setPreference).not.toHaveBeenCalled()
    expect(screen.getByRole('status').textContent).toContain('your browser asks websites not to track')
    fireEvent.click(screen.getByRole('button', { name: 'Keep analytics off' }))
    expect(analytics.setPreference).toHaveBeenCalledWith('declined')
  })

  it('explains that analytics are unavailable and cannot be enabled in an unconfigured build', () => {
    analytics.configured = false
    render(<AnalyticsPreferences />)
    fireEvent.click(screen.getByText('Analytics preferences'))
    const allow = screen.getByRole('button', { name: 'Allow anonymous analytics' })
    expect(allow.hasAttribute('disabled')).toBe(true)
    fireEvent.click(allow)
    expect(analytics.setPreference).not.toHaveBeenCalled()
    expect(screen.getByRole('status').textContent).toContain('currently unavailable and off')
  })

  it('reflects preference changes elsewhere and releases its subscription on unmount', () => {
    const { unmount } = render(<AnalyticsPreferences />)
    fireEvent.click(screen.getByText('Analytics preferences'))
    act(() => {
      analytics.preference = 'allowed'
      analytics.subscribers.forEach(subscriber => subscriber())
    })
    expect(screen.getByRole('status').textContent).toContain('analytics are on')
    unmount()
    expect(analytics.subscribers.size).toBe(0)
  })

  it.each([
    { name: 'a privacy signal', preference: 'allowed', blocked: true, configured: true, status: 'Analytics are off because your browser asks websites not to track.' },
    { name: 'a configured build', preference: 'unset', blocked: false, configured: true, status: 'Anonymous website analytics are off.' },
    { name: 'a saved opt-out', preference: 'declined', blocked: false, configured: true, status: 'Anonymous website analytics are off.' },
    { name: 'a saved opt-in', preference: 'allowed', blocked: false, configured: true, status: 'Anonymous website analytics are on. You can turn them off at any time.' },
  ] as const)('hydrates the prerendered footer without a mismatch, then shows $name', async ({ preference, blocked, configured, status }) => {
    // The prerender runs without a browser: no saved choice, no privacy signal, no beacon, no token.
    analytics.blocked = false
    analytics.configured = false
    const served = renderToString(<AnalyticsPreferences />)
    expect(served).toContain('Optional website analytics are currently unavailable and off.')

    analytics.preference = preference
    analytics.blocked = blocked
    analytics.configured = configured
    const container = document.createElement('div')
    container.innerHTML = served
    document.body.append(container)
    const servedStatus = container.querySelector('[role="status"]')
    const recoverable: unknown[] = []
    let root: Root | undefined
    try {
      await act(async () => {
        root = hydrateRoot(container, <AnalyticsPreferences />, { onRecoverableError: error => { recoverable.push(error) } })
      })

      expect(recoverable).toEqual([])
      expect(container.querySelector('[role="status"]')).toBe(servedStatus)
      expect(servedStatus?.textContent).toBe(status)
      if (preference === 'declined') {
        expect(container.querySelector('button[aria-pressed="true"]')?.textContent).toBe('Keep analytics off')
      }
    } finally {
      act(() => root?.unmount())
      container.remove()
    }
  })

  it('closes on Escape and returns keyboard focus to the disclosure control', () => {
    render(<AnalyticsPreferences />)
    const summary = screen.getByText('Analytics preferences')
    fireEvent.click(summary)
    const off = screen.getByRole('button', { name: 'Keep analytics off' })
    off.focus()
    fireEvent.keyDown(off, { key: 'Escape' })
    expect(summary.closest('details')!.open).toBe(false)
    expect(document.activeElement).toBe(summary)
    expect(analytics.setPreference).not.toHaveBeenCalled()
  })
})

describe('website analytics privacy disclosure', () => {
  it('discloses voluntary US processing, event limits, withdrawal limits and separate extension plans', () => {
    render(<MemoryRouter><Privacy /></MemoryRouter>)
    const policy = screen.getByTestId('privacy-policy').textContent ?? ''
    expect(policy).toContain('Last updated: December 31, 2026')
    expect(policy).toContain('never your entered link, timestamp or generated URL')
    expect(policy).toMatch(/All three include the tool category and the survey's identifier\. Submitting adds your Yes or Not yet answer\s+and the question/)
    expect(policy).toContain('no person profile, persistent survey history or free-text answer is created')
    expect(policy).toContain('Optional website analytics')
    expect(policy).toContain('off by default')
    expect(policy).toContain('United States region')
    expect(policy).toContain('your IP address is visible during transmission')
    expect(policy).toContain('not to retain the IP address or collect GeoIP')
    expect(policy).toContain('cannot recall events already transmitted')
    expect(policy).toContain('event retention period is six months')
    expect(policy).toContain('monthly batches')
    expect(policy).toContain('up to about two additional months')
    expect(policy).toContain('about two weeks after deletion')
    expect(policy).toContain('not an exact 180-day deletion deadline')
    expect(policy).toContain('Selected public summaries count only as a channel summary or stream recap category, without identifying the channel or stream')
    expect(policy).toContain('Account pages, dashboard activity and other channel or stream pages are excluded')
    expect(policy).toContain('The extension does not embed a Sentry or PostHog SDK')
    expect(policy).not.toContain('Product-analytics ingest is not active')
    expect(policy).not.toContain('nothing optional to consent to')
    expect(screen.getByText('Analytics preferences', { selector: 'summary' })).toBeTruthy()
  })
})
