import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { PUBLIC_HUB_CACHE_HUB_STALE_MS, PUBLIC_HUB_CACHE_STALE_MS } from '../src/lib/publicHubCache'
import { AppRoutes } from '../src/routes/index'

function LocationProbe() {
  const { pathname } = useLocation()
  return <span data-testid="pathname">{pathname}</span>
}

function renderPath(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocationProbe />
      <AppRoutes />
    </MemoryRouter>,
  )
}

describe('privacy route', () => {
  it('renders a real privacy policy on direct /privacy navigation', async () => {
    renderPath('/privacy')
    expect(await screen.findByTestId('privacy-policy')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1, name: /privacy policy/i })).toBeTruthy()
    expect(screen.getByTestId('pathname').textContent).toBe('/privacy')
    expect(screen.queryByRole('heading', { name: /operator console/i })).toBeNull()
    expect(screen.queryByRole('heading', { name: /^docs$/i })).toBeNull()
    expect(screen.getAllByText(/storage\.local/i).length).toBeGreaterThan(0)
    expect(screen.queryByText(/sp\.hub\.recentLogins/i)).toBeNull()
    expect(screen.getByText(/sp:publicHub:v1/i)).toBeTruthy()
    expect(screen.getByText(/sp:publicHubProjection:v1/i)).toBeTruthy()
    expect(screen.queryByText(/sp\.betaKey/i)).toBeNull()
    expect(screen.getByText(/sp\.chart\.scrollZoom\.v1/i)).toBeTruthy()
    expect(screen.getByText(/sp\.backendUrlOverride/i)).toBeTruthy()
  })

  it('names the hub and projection cache ages the code uses', async () => {
    renderPath('/privacy')
    const body = (await screen.findByTestId('privacy-policy')).textContent ?? ''
    expect(body).toContain(`for up to about ${PUBLIC_HUB_CACHE_HUB_STALE_MS / 3_600_000} hours`)
    expect(body).toContain(`used for about ${PUBLIC_HUB_CACHE_STALE_MS / 60_000} minutes`)
  })

  it('explains Twitch page-context use without claiming cookie extraction', async () => {
    renderPath('/privacy')
    const body = (await screen.findByTestId('privacy-policy')).textContent ?? ''
    expect(body).toMatch(/does not request or transmit Twitch cookies/i)
    expect(body).toMatch(/active Twitch browser session/i)
    expect(body).toMatch(/does not receive your Twitch cookies/i)
    expect(body).toMatch(/beta access key is sent only to the hosted enrollment endpoint/i)
    expect(body).toMatch(/discarded after that request/i)
    expect(body).toMatch(/device token stored locally/i)
  })

  it('discloses Moment pictures: on by default, tab memory, saved pictures and how to remove them', async () => {
    renderPath('/privacy')
    const line = (await screen.findByTestId('privacy-moment-pictures')).textContent ?? ''
    expect(line).toMatch(/Moment pictures, on by default/)
    expect(line).toMatch(/a small still of the Twitch player every few seconds/)
    expect(line).toMatch(/The stills stay in that tab's memory/)
    expect(line).toMatch(/keeps that one\s+picture with the saved moment in this browser's extension storage/)
    expect(line).toMatch(/up to 300 pictures or\s+8 MB; the oldest go first/)
    expect(line).toMatch(/Pictures are never uploaded/)
    expect(line).toMatch(/drops the stills at once, and you can remove saved pictures in Settings/)
    expect(line).not.toMatch(/never written to browser storage/)
  })

  it('discloses the VOD picture reads go to Twitch only', async () => {
    renderPath('/privacy')
    const line = (await screen.findByTestId('privacy-vod-frames')).textContent ?? ''
    expect(line).toMatch(/preview pictures and a small, low-resolution copy of the VOD's video from\s+Twitch/)
    expect(line).toMatch(/These reads go to Twitch;\s+StreamPulse receives none of them/)
  })

  it('avoids internal release-blocker / counsel commentary', async () => {
    renderPath('/privacy')
    await screen.findByTestId('privacy-policy')
    const body = document.body.textContent ?? ''
    expect(body).not.toMatch(/open release decision/i)
    expect(body).not.toMatch(/paid public signup/i)
    expect(body).not.toMatch(/counsel-required/i)
    expect(body).not.toMatch(/Chrome Web Store submission remains blocked/i)
  })

  it('exposes a real public support/contact link', async () => {
    renderPath('/privacy')
    const contact = await screen.findByTestId('privacy-contact')
    expect(contact.querySelector('a[href="mailto:privacy@streampulse.stream"]')).toBeTruthy()
    expect(contact.textContent).toMatch(/privacy@streampulse\.stream/i)
    expect(screen.getByRole('link', { name: /help page/i }).getAttribute('href')).toBe('/help')
  })

  it('exposes Help in the header and Privacy in the footer', async () => {
    renderPath('/privacy')
    const footer = await screen.findByRole('navigation', { name: 'Footer' })
    expect(within(footer).getByRole('link', { name: /^privacy$/i }).getAttribute('href')).toBe('/privacy')
    const navigation = screen.getByRole('navigation', { name: 'Main' })
    expect(within(navigation).getByRole('link', { name: /^help$/i }).getAttribute('href')).toBe('/help')
  })
})

describe('admin and unknown routes', () => {
  it('does not present /admin as an operator console', async () => {
    renderPath('/admin')
    expect(await screen.findByTestId('not-found')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: /operator console/i })).toBeNull()
    expect(screen.getByTestId('pathname').textContent).toBe('/admin')
  })

  it('renders not-found for unknown paths without redirecting to /', async () => {
    renderPath('/this-route-does-not-exist')
    expect(await screen.findByTestId('not-found')).toBeTruthy()
    expect(screen.getByTestId('pathname').textContent).toBe('/this-route-does-not-exist')
  })
})
