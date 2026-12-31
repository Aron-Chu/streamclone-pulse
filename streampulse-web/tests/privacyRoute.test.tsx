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

  it('leads with what stays, what is sent, how sync stops and the limits, before anything about billing', async () => {
    renderPath('/privacy')
    const policy = await screen.findByTestId('privacy-policy')
    const lead = screen.getByTestId('privacy-lead')
    expect([...lead.querySelectorAll('dt')].map(term => term.textContent)).toEqual(
      ['Stays in your browser', 'Goes to StreamPulse', 'Sync, and how to stop it', 'Limits'])
    // Short enough to read on one phone screen.
    expect(lead.textContent!.split(/\s+/).length).toBeLessThan(175)
    const range = document.createRange()
    range.setStart(policy, 0)
    range.setEndBefore(lead)
    const before = range.cloneContents()
    // The contents list names every section; what is read first is the text.
    before.querySelectorAll('nav, details').forEach(list => list.remove())
    expect(before.textContent).toContain('At a glance')
    expect(before.textContent).not.toMatch(/billing|supporter|payment/i)
    expect(lead.textContent).not.toMatch(/never tracks|anonymous|nothing leaves/i)
  })

  it('separates the lookups that happen signed out from sync, pictures and the older Protect connection', async () => {
    renderPath('/privacy')
    await screen.findByTestId('privacy-policy')
    const text = (id: string) => (screen.getByTestId(id).textContent ?? '').replace(/\s+/g, ' ')
    expect(text('privacy-feature-moments')).toContain('a stream ID and the start of a time window')
    expect(text('privacy-policy')).toContain('Once StreamPulse confirms, the account’s copy is deleted. A batch of up to 50 watches already on its way can still arrive.')
    expect(text('privacy-policy')).toContain('Changing channels or opening another tab can replace them sooner.')
    expect(text('privacy-remote-picture')).toContain('the channel, the stream ID, the video ID if there is one and the second of the moment')
    expect(text('privacy-video-hint')).toContain('It is separate from a linked account.')
    expect(text('privacy-policy')).toContain('An unconfirmed email sign-in expires after 15 minutes, and a Twitch sign-in after 10.')
  })

  it('says what turning history sync off does, and never promises more than it does', async () => {
    renderPath('/privacy')
    await screen.findByTestId('privacy-policy')
    const moments = (screen.getByTestId('privacy-feature-moments').textContent ?? '').replace(/\s+/g, ' ')
    // The two orders a request and the switch can reach the server in: internal/accounts,
    // TestPostgresHistoryWithdrawalRacesASyncInBothOrders.
    expect(moments).toContain('StreamPulse refuses a batch that arrives after sync is off, and deletes one that arrived before.')
    expect(moments).toContain('A request already sent can’t be called back.')
    expect(moments).toContain('Your other browsers signed in to that account then start keeping and sending their watches too. You can turn History off in each one.')
    expect(moments).toContain('each one signed in to that account finds out the next time it checks with StreamPulse')
    expect(moments).toContain('stops showing an expired watch within about a minute on a page you leave open')
    expect(moments).toContain('Signing out does not delete the account')
    expect(moments).toContain('If StreamPulse can’t be reached: version 0.3.3 and earlier change nothing, so try again.')
    expect(moments).toContain('Until then the account may still hold it, and the page tells you.')
    expect(moments).toContain('Newer versions stop sending from this browser at once, and ask again on their own while you stay signed in, for example when the browser starts or when you open My Moments. If you sign out first, they ask again after you sign back in to the same account here.')
    expect(moments).toContain('Turning sync off: the switch is on the extension’s settings page, under My Moments history (Privacy & data in version 0.3.3 and earlier).')
    expect(moments).not.toMatch(/hidden at once|StreamPulse refuses it\./)
  })

  it('sums up each feature: what it reads, sends, keeps and how to delete it', async () => {
    renderPath('/privacy')
    await screen.findByTestId('privacy-policy')
    const text = (id: string) => screen.getByTestId(`privacy-feature-${id}`).textContent ?? ''
    expect(text('panel')).toMatch(/They can show which Twitch\s+page you opened/)
    expect(text('chat')).toMatch(/nothing from those lines/)
    expect(text('moments')).toMatch(/History sync is a\s+separate switch and starts off/)
    expect(text('moments')).toMatch(/7, 30 or 90 days/)
    expect(text('moments')).toMatch(/Turning sync off deletes the account's copy once StreamPulse confirms, and\s+leaves the one\s+in this browser/)
    expect(text('account')).toMatch(/membership status and\s+renewal date/)
    expect(text('website')).toContain('your browser converts stream times to your local clock')
    expect(document.body.textContent).not.toMatch(/public 0\.3\.1/)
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
