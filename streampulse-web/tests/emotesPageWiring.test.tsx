/**
 * The Emotes page's switch (VITE_PUBLIC_EMOTES_PAGE): off, /analytics/emotes is the old alias that opens
 * the Hub and the header lists Hub, Moments and Help; on, the address is its own page with its own header
 * link and its own title.
 */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EMOTES_PATH, emotesPageEnabled } from '../src/lib/emotesPageFlag'
import { EMOTES_PAGE_METADATA, resolvePageMetadata } from '../src/lib/pageMetadata'
import { SITE_NAV_ITEMS, siteNavItems } from '../src/lib/siteNav'
import { siteNavCurrent } from '../src/ui/components/SiteHeader'

vi.mock('../src/routes/analytics/AnalyticsEmotesPage', () => ({
  default: () => <main aria-label="Emotes">Emotes route</main>,
}))
vi.mock('../src/routes/analytics/AnalyticsHubV5Page', () => ({
  default: () => <main aria-label="Hub">Hub route</main>,
}))

function LocationProbe() {
  const { pathname, search, hash } = useLocation()
  return <span data-testid="location">{pathname}{search}{hash}</span>
}

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('emotesPageEnabled', () => {
  it('is on only for "on" or "1"', () => {
    for (const value of ['on', '1']) {
      vi.stubEnv('VITE_PUBLIC_EMOTES_PAGE', value)
      expect(emotesPageEnabled(), value).toBe(true)
    }
    for (const value of ['', 'true', 'ON', ' on', '0', 'off']) {
      vi.stubEnv('VITE_PUBLIC_EMOTES_PAGE', value)
      expect(emotesPageEnabled(), value).toBe(false)
    }
    expect(EMOTES_PATH).toBe('/analytics/emotes')
  })
})

describe('the header’s links', () => {
  const pairs = (items: readonly { label: string; to: string }[]) => items.map((item) => [item.label, item.to])

  it('are Hub, Moments and Help without the page, as today', () => {
    expect(pairs(siteNavItems(false))).toEqual([['Hub', '/analytics'], ['Moments', '/analytics/moments'], ['Help', '/help']])
    // this test run's build has the switch off
    expect(pairs(SITE_NAV_ITEMS)).toEqual(pairs(siteNavItems(false)))
  })

  it('gain Emotes between Hub and Moments with the page', () => {
    expect(pairs(siteNavItems(true))).toEqual([['Hub', '/analytics'], ['Emotes', '/analytics/emotes'], ['Moments', '/analytics/moments'], ['Help', '/help']])
  })

  it('light Emotes, not Hub, on the Emotes page; without the page the address is still under Hub', () => {
    const current = (items: readonly { label: string; to: string }[], path: string) =>
      items.map((item) => [item.label, siteNavCurrent(item, path, items) ?? null])
    const on = siteNavItems(true)
    expect(current(on, '/analytics/emotes')).toEqual([['Hub', null], ['Emotes', 'page'], ['Moments', null], ['Help', null]])
    expect(current(on, '/analytics/emotes/')).toEqual([['Hub', null], ['Emotes', 'page'], ['Moments', null], ['Help', null]])
    expect(current(on, '/analytics')).toEqual([['Hub', 'page'], ['Emotes', null], ['Moments', null], ['Help', null]])
    // a channel whose name starts like the page's is a channel page, under Hub
    expect(current(on, '/analytics/emotesfan')).toEqual([['Hub', 'true'], ['Emotes', null], ['Moments', null], ['Help', null]])
    expect(current(on, '/analytics/moments/abc')).toEqual([['Hub', null], ['Emotes', null], ['Moments', 'true'], ['Help', null]])
    const off = siteNavItems(false)
    expect(current(off, '/analytics/emotes')).toEqual([['Hub', 'true'], ['Moments', null], ['Help', null]])
    expect(current(off, '/analytics/somechannel')).toEqual([['Hub', 'true'], ['Moments', null], ['Help', null]])
  })

  it('show Emotes in the bar of a build with the page, lit on its page', async () => {
    vi.stubEnv('VITE_PUBLIC_EMOTES_PAGE', 'on')
    vi.resetModules()
    const { SiteHeader } = await import('../src/ui/components/SiteHeader')
    render(<MemoryRouter initialEntries={['/analytics/emotes']}><SiteHeader mainId="analytics-main" variant="analytics" /></MemoryRouter>)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('aria-current')])).toEqual([
      ['Hub', '/analytics', null],
      ['Emotes', '/analytics/emotes', 'page'],
      ['Moments', '/analytics/moments', null],
      ['Help', '/help', null],
    ])
  })
})

describe('the page’s title and description', () => {
  it('are the Hub’s without the page, as the alias has them today', () => {
    vi.stubEnv('VITE_PUBLIC_EMOTES_PAGE', '')
    expect(resolvePageMetadata('/analytics/emotes')).toMatchObject({
      title: 'Twitch Chat Analytics: Live Stats & Top Emotes | StreamPulse',
      canonicalPath: '/analytics',
      robots: 'index,follow',
    })
  })

  it('are its own with the page: unlisted at first, on its own address, never claiming all of Twitch', () => {
    vi.stubEnv('VITE_PUBLIC_EMOTES_PAGE', '1')
    const metadata = resolvePageMetadata('/analytics/emotes')
    expect(metadata).toEqual(EMOTES_PAGE_METADATA)
    // noindex until the prerender carries a dated snapshot (call 37; EMOTES_PAGE_LISTED keeps it out of the sitemap)
    expect(metadata).toMatchObject({ canonicalPath: '/analytics/emotes', robots: 'noindex,nofollow' })
    expect(metadata.title).toBe('Most Used Twitch Emotes Right Now, Counted From Chat — StreamPulse')
    expect(metadata.title).not.toContain('&')
    expect(metadata.description).toContain('channels StreamPulse tracks')
    expect(metadata.description).not.toMatch(/all of Twitch|every (channel|stream)/i)
    // the trailing slash names the same page; the Hub and its other aliases keep the Hub's
    expect(resolvePageMetadata('/analytics/emotes/')).toEqual(EMOTES_PAGE_METADATA)
    expect(resolvePageMetadata('/analytics/hub').canonicalPath).toBe('/analytics')
    expect(resolvePageMetadata('/analytics').title).toBe('Twitch Chat Analytics: Live Stats & Top Emotes | StreamPulse')
  })
})

describe('the /analytics/emotes route', () => {
  async function renderAt(path: string) {
    vi.resetModules()
    const { AppRoutes } = await import('../src/routes/index')
    return render(<MemoryRouter initialEntries={[path]}><LocationProbe /><AppRoutes /></MemoryRouter>)
  }

  it('opens the Hub without the page, keeping the query and hash', async () => {
    vi.stubEnv('VITE_PUBLIC_EMOTES_PAGE', '')
    await renderAt('/analytics/emotes?range=24h#emotes')
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/analytics?range=24h#emotes'))
    expect(await screen.findByRole('main', { name: 'Hub' })).toBeTruthy()
    expect(screen.queryByRole('main', { name: 'Emotes' })).toBeNull()
  })

  it('is its own page with the page, not a redirect and not a channel named "emotes"', async () => {
    vi.stubEnv('VITE_PUBLIC_EMOTES_PAGE', 'on')
    await renderAt('/analytics/emotes?emote=KEKW')
    expect(await screen.findByRole('main', { name: 'Emotes' })).toBeTruthy()
    expect(screen.getByTestId('location').textContent).toBe('/analytics/emotes?emote=KEKW')
    expect(screen.queryByRole('main', { name: 'Hub' })).toBeNull()
  })
})
