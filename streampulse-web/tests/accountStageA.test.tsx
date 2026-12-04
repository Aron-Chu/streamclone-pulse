import { fireEvent, render, screen } from '@testing-library/react'
import SUPPORTER_PERKS from '../../src/shared/supporter-perks.json'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AccountPage from '../src/routes/account/AccountPage'
import BillingPage from '../src/routes/account/BillingPage'
import Supporter from '../src/routes/public/Supporter'
import Terms from '../src/routes/public/Terms'
import { SiteHeader } from '../src/ui/components/SiteHeader'

/**
 * Stage A of the account journey (closeout 2026-10-08 spec §3, P1): what the
 * public site says while Continue with Twitch is not open. No flags are read.
 * Public pages offer no website-account, email-restore or tester-bridge choice,
 * and every button shown works today.
 */
vi.mock('../src/ui/components/PublicLayout', () => ({ PublicLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }))

const calls: string[] = []
function stubSignedOut() {
  calls.length = 0
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${String(input)}`)
    return new Response(JSON.stringify({ error: 'sign_in_required' }), { status: 401 })
  }))
}
afterEach(() => { vi.unstubAllGlobals() })

describe('/supporter', () => {
  it('offers no website-account or restore choice and says how to join', () => {
    render(<MemoryRouter><Supporter /></MemoryRouter>)
    const body = screen.getByTestId('supporter-offer').textContent ?? ''
    expect(body).not.toMatch(/website account/i)
    expect(body).not.toMatch(/Restore my Supporter|restore link|installation/i)
    const availability = screen.getByTestId('supporter-availability').textContent ?? ''
    expect(availability).toMatch(/^Get the extension and try the looks in settings\. It’s free\./)
    expect(availability).toContain('To join: in the extension’s Account & Supporter page, choose Continue with Twitch, then Become a Supporter, and pay on Stripe. No separate StreamPulse sign-up is needed.')
    expect(screen.getByTestId('supporter-reinstall').textContent).toMatch(/Continue with Twitch in the extension with the same Twitch account to get it back/)
    // Restoring browser access is separate from Stripe billing.
    expect(screen.getByTestId('supporter-billing-help').textContent).toMatch(/Billing changes do not restore extension access/)
    for (const link of screen.getAllByRole('link')) expect(link.getAttribute('href')).not.toMatch(/^\/account(\/|$)/)
    expect(screen.queryByRole('button', { name: 'Continue with Twitch' })).toBeNull()
  })
})

describe('/account/sign-in', () => {
  it('is the tester sign-in: Twitch coming soon, the pilot email form, no Twitch call', () => {
    stubSignedOut()
    render(<MemoryRouter initialEntries={['/account/sign-in']}><AccountPage /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: 'Tester sign-in' })).toBeTruthy()
    expect(screen.getByTestId('twitch-coming-soon').textContent).toBe('Twitch sign-in is coming soon. Free tools work without an account.')
    expect(screen.getByTestId('pilot-sign-in-note')).toBeTruthy()
    expect(screen.getByLabelText('Email address')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Twitch/ })).toBeNull()
    expect(calls.some(call => call.includes('/twitch/'))).toBe(false)
  })
})

describe('/account/billing, signed out', () => {
  it('distinguishes extension billing-email access from tester sign-in', async () => {
    stubSignedOut()
    render(<MemoryRouter initialEntries={['/account/billing']}><BillingPage /></MemoryRouter>)
    expect((await screen.findByRole('link', { name: 'Tester sign-in' })).getAttribute('href')).toBe('/account/sign-in?returnTo=%2Faccount%2Fbilling')
    expect(screen.getByText((_, el) => el?.tagName === 'P' && /choose Continue with Twitch, then Become a Supporter\. Free tools work without an account/.test(el.textContent ?? ''))).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Manage billing by email' }).getAttribute('href')).toMatch(/^https:\/\/billing\.stripe\.com\/p\/login\//)
    expect(screen.getByText(/Tester sign-in does not show an extension membership/)).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Connect your extension' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Continue with Twitch' })).toBeNull()
  })
})

describe('/analytics support menu', () => {
  it('links no tester sign-in, closed billing action or connection-code bridge', () => {
    render(<MemoryRouter initialEntries={['/analytics']}><SiteHeader mainId="analytics-main" variant="analytics" /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    const menu = screen.getByRole('dialog')
    const hrefs = Array.from(menu.querySelectorAll('.site-menu__more a')).map(link => link.getAttribute('href'))
    expect(hrefs).toEqual(['/status', '/changelog', '/privacy', '/terms'])
    // the bar's own links sit at the top of the menu, which phones show in place of the bar's row
    expect(Array.from(menu.querySelectorAll('.site-menu__main a')).map(link => link.getAttribute('href'))).toEqual(['/analytics', '/analytics/moments', '/help'])
    expect(hrefs.some(href => href?.startsWith('/account'))).toBe(false)
    expect(menu.textContent).not.toMatch(/Manage membership|Manage subscription|Link extension/)
  })
})

// Owner decision 2026-10-09 (Terms option a): /supporter and the Terms list every
// perk the extension gives, from the one list in src/shared/supporter-perks.json
// that the extension renders too. These pin the exact text on both pages.
const PERKS = [
      'Title paint: your Pulse panel title in Glass, Etched or Halo paint, still, shimmering or drifting.',
      'Tenure crest: a crest beside your Pulse panel title, under any paint. It levels up at 3, 6, 12 and 24 months.',
      "Backdrop: original StreamPulse art behind your Pulse panel header, in your paint's colours, still or drifting.",
      'Supporter card: your crest and paint on your Supporter card in settings.',
    ]

describe('frozen Supporter benefit lists', () => {
  it('keeps the Supporter page list byte-identical to the shared perk list', () => {
    render(<MemoryRouter><Supporter /></MemoryRouter>)
    const items = Array.from(screen.getByTestId('supporter-perks').querySelectorAll('li')).map(li => li.textContent)
    expect(items).toEqual(PERKS)
    expect(items).toEqual(SUPPORTER_PERKS.names.map(name => `${name}: ${SUPPORTER_PERKS.details[name as keyof typeof SUPPORTER_PERKS.details]}`))
  })

  it('keeps the Terms “What you get” and “What you do not get” bullets byte-identical', () => {
    render(<MemoryRouter><Terms /></MemoryRouter>)
    const benefits = screen.getByTestId('terms-supporter-benefits')
    expect(Array.from(benefits.querySelectorAll('li')).map(li => li.textContent)).toEqual(PERKS)
    expect(benefits.textContent).toMatch(/^What you get: every Supporter perk the extension gives, the same list\s+as on the Supporter page:/)
    expect(benefits.textContent).toContain(`${SUPPORTER_PERKS.onlyYou} Nothing else is promised.`)
    expect(benefits.textContent?.trim().endsWith('Nothing else is promised.')).toBe(true)
    const items = Array.from(screen.getByTestId('terms-of-use').querySelectorAll('li')).map(li => li.textContent)
    expect(items).toContain('What you do not get: no public Twitch chat badge — it is not included — and no analytics, coverage or rate-limit changes of any kind.')
  })

  it('pins the shared perk list itself', () => {
    expect(SUPPORTER_PERKS.names).toEqual(['Title paint', 'Tenure crest', 'Backdrop', 'Supporter card'])
    expect(SUPPORTER_PERKS.onlyYou).toBe('Only you see these, in your own StreamPulse extension. Nothing is added to Twitch chat.')
    expect(SUPPORTER_PERKS).not.toHaveProperty('moved')
  })
})
