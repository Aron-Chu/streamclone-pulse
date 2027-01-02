import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ComponentType } from 'react'
import { describe, expect, it } from 'vitest'
import Privacy from '../src/routes/public/Privacy'
import Refunds from '../src/routes/public/Refunds'
import Help from '../src/routes/public/Help'
import Supporter from '../src/routes/public/Supporter'
import Terms from '../src/routes/public/Terms'

/**
 * The public Supporter pages must describe what the backend actually does
 * (audit LG-2, LG-3, LG-5, LG-6), and say plainly that paid sign-ups are closed.
 */
const pages: Array<[string, ComponentType, string]> = [
  ['Terms', Terms, 'terms-of-use'],
  ['Refunds', Refunds, 'refund-policy'],
  ['Supporter', Supporter, 'supporter-offer'],
  ['Privacy', Privacy, 'privacy-policy'],
]

function textOf(Page: ComponentType, testId: string): string {
  render(<MemoryRouter><Page /></MemoryRouter>)
  return screen.getByTestId(testId).textContent ?? ''
}

describe('Supporter legal copy', () => {
  it.each(pages)('%s states that Supporter sign-ups are not open yet', (_, Page, testId) => {
    render(<MemoryRouter><Page /></MemoryRouter>)
    const notice = screen.getByTestId('prelaunch-notice')
    expect(notice.textContent).toMatch(/^Supporter sign-ups aren’t open yet, so you can’t buy it today\./)
    expect(screen.getByTestId(testId).contains(notice)).toBe(true)
  })

  it.each(pages)('%s makes none of the withdrawn promises', (_, Page, testId) => {
    const body = textOf(Page, testId)
    for (const withdrawn of [
      /including any tax it calculates/i,
      /short grace period/i,
      /existing members/i,
      /existing Supporters/i,
      /suspended or ended/i,
      /unused part of the paid month/i,
      /if it ever ships/i,
      /designed, not shipped/i,
      /designed but not shipped/i,
    ]) expect(body, String(withdrawn)).not.toMatch(withdrawn)
  })

  it('Terms states the USD price, the renewal windows and what refunds and disputes do', () => {
    const body = textOf(Terms, 'terms-of-use')
    expect(body).toContain('US$3.99 per month, charged in US dollars')
    expect(body).toContain('Taxes are handled as stated at checkout')
    expect(body).toMatch(/cancel at any time in the Stripe Customer Portal/)
    expect(body).toMatch(/takes effect at the end of the period you already paid for/)
    expect(body).toMatch(/active for up to 72 hours after the paid period ends/)
    expect(body).toMatch(/7-day grace period/)
    expect(body).toMatch(/A full refund, or a payment dispute that reverses the charge, ends Supporter access for the period/)
    expect(body).toMatch(/A partial refund keeps that access/)
    expect(body).toMatch(/While a dispute is open, access is suspended/)
    expect(body).toMatch(/If StreamPulse ends a Supporter membership, the current month is refunded in full and Supporter access ends/)
    expect(body).toMatch(/no public Twitch chat badge — it is not included/)
  })

  it('Terms states the owner-supplied seller details while keeping sales closed', () => {
    render(<MemoryRouter><Terms /></MemoryRouter>)
    const seller = screen.getByTestId('terms-seller-and-law')
    expect(seller.textContent?.replace(/\s+/g, ' ')).toContain(
      'Aron Chu, 906 N Miller Rd, Unit 3099, Tempe, AZ 85288, USA.',
    )
    expect(seller.textContent).toContain('governed by the law of Arizona, USA')
    expect(screen.getByTestId('prelaunch-notice').textContent).toContain('aren’t open yet')
    expect(screen.queryByTestId('terms-pending-owner-input')).toBeNull()
  })

  it('Terms gives the Pulse Supporter section an anchor the extension links to (/terms#supporter)', () => {
    render(<MemoryRouter><Terms /></MemoryRouter>)
    // Its # link (LegalSections) is hidden from the accessible name.
    expect(screen.getByRole('heading', { level: 2, name: 'Pulse Supporter' }).id).toBe('supporter')
  })

  it('Supporter links billing help to the public Stripe portal, privacy mailbox and Supporter terms', () => {
    render(<MemoryRouter><Supporter /></MemoryRouter>)
    const contact = screen.getByRole('link', { name: 'contact us' })
    expect(contact.getAttribute('href')).toBe('mailto:privacy@streampulse.stream')
    expect(screen.getByTestId('supporter-billing-help').contains(contact)).toBe(true)
    const portal = screen.getByRole('link', { name: 'Stripe’s customer portal' })
    expect(portal.getAttribute('href')).toBe('https://billing.stripe.com/p/login/fZueVd91paK85MAgKt8AE00')
    expect(portal.getAttribute('target')).toBe('_blank')
    expect(portal.getAttribute('rel')?.split(/\s+/)).toEqual(expect.arrayContaining(['noopener', 'noreferrer']))
    expect(screen.getByTestId('supporter-billing-help').contains(portal)).toBe(true)
    expect(screen.getByRole('link', { name: 'Supporter terms' }).getAttribute('href')).toBe('/terms#supporter')
  })

  it('Refunds matches the backend access rules for refunds, disputes and failed renewals', () => {
    const body = textOf(Refunds, 'refund-policy')
    expect(body).toMatch(/A full refund ends Supporter access for the period that charge paid for/)
    expect(body).toMatch(/A partial refund keeps your access for the rest of that period/)
    expect(body).toMatch(/A membership ended by StreamPulse\. The current month is refunded in full, and Supporter access ends/)
    expect(body).toMatch(/While a dispute is open, Supporter access for the disputed period is suspended while it is under review/)
    expect(body).toMatch(/If the dispute reverses the charge, access for that period ends/)
    expect(body).toMatch(/active for up to 72 hours after the paid period ends/)
    expect(body).toMatch(/7-day grace period/)
    expect(body).toMatch(/self-service in the Stripe Customer Portal/)
    expect(body).toMatch(/Cancelling takes effect at the end of the period you have already paid for/)
  })

  it('Supporter states the USD price once, keeps the chat badge excluded and promises nothing more', () => {
    render(<MemoryRouter><Supporter /></MemoryRouter>)
    const terms = (screen.getByTestId('supporter-terms').textContent ?? '').replace(/\s+/g, ' ')
    expect(terms).toContain('US$3.99 a month. It renews monthly until you cancel.')
    expect(terms).toContain('You keep Supporter until the end of the month you paid for.')
    expect(terms).toContain('Stripe handles payment and shows the total, including any tax, before you pay.')
    const body = screen.getByTestId('supporter-offer').textContent ?? ''
    expect(body.match(/US\$3\.99/g)).toHaveLength(1)
    expect(body).toMatch(/There’s no public chat badge\./)
    // The extension also advertises Supporter wallpapers, so the page counts nothing and calls no list complete (12-31).
    expect(body).not.toMatch(/four looks|everything Supporter adds/)
    expect(body).not.toMatch(/at no extra cost/i)
    // Grace, refunds, disputes and the renewal window are in the linked Terms and refund policy.
    expect(screen.getByRole('link', { name: 'Cancellation & refunds' }).getAttribute('href')).toBe('/refunds')
  })

  it('Supporter lists the three perks the extension sells: title paint, the tenure crest and the backdrop', () => {
    render(<MemoryRouter><Supporter /></MemoryRouter>)
    const list = screen.getByRole('heading', { name: 'What you get' }).nextElementSibling!
    const items = [...list.querySelectorAll('li')].map(item => item.textContent ?? '')
    expect(items.some(item => /^Title paint/.test(item))).toBe(true)
    expect(items.some(item => /^Tenure crest/.test(item))).toBe(true)
    expect(items.some(item => /^Backdrop/.test(item))).toBe(true)
    expect(items.join(' ')).not.toMatch(/signature/i)
  })

  it('Supporter keeps the free offer and perk descriptions without claiming a free feature moved', () => {
    render(<MemoryRouter><Supporter /></MemoryRouter>)
    const body = screen.getByTestId('supporter-offer').textContent ?? ''
    expect(body).not.toMatch(/none will be moved|nothing free will move|will never be moved/i)
    expect(body).not.toMatch(/clip downloading/i)
    expect(screen.queryByTestId('supporter-moved')).toBeNull()
    expect(body).toContain('All analytics stay free.')
    expect(body).not.toMatch(/moved from free|was free up to|backdrop you saved/i)
    expect(body).not.toMatch(/header accent|overlay finishes/i)
  })

  it('Terms keeps the backdrop in the perk list without the removed migration claim', () => {
    const body = textOf(Terms, 'terms-of-use')
    expect(body).toContain("Backdrop: original StreamPulse art behind your Pulse panel header, in your paint's colours, still or drifting.")
    expect(body).not.toMatch(/moved from free|was free up to|backdrop you saved/i)
    expect(body).not.toMatch(/header accent|overlay finishes|none will be moved/i)
  })

  it.each([...pages.map(([name, Page]) => [name, Page] as const), ['Help', Help] as const])('%s states the owner-confirmed billing response time', (_, Page) => {
    render(<MemoryRouter><Page /></MemoryRouter>)
    const response = screen.getByText(/Aron answers billing, cancellation and refund requests within 7 days\./)
    expect(response.textContent).not.toMatch(/refunds? (completed|resolved|processed) within 7 days/i)
    expect(screen.getAllByRole('link').some(link => link.getAttribute('href') === 'mailto:privacy@streampulse.stream')).toBe(true)
  })

  it('Privacy keeps the privacy mailbox and describes the account cookies on the portal origin', () => {
    render(<MemoryRouter><Privacy /></MemoryRouter>)
    expect(screen.getByTestId('privacy-contact').querySelector('a[href="mailto:privacy@streampulse.stream"]')).toBeTruthy()
    const body = screen.getByTestId('privacy-policy').textContent ?? ''
    expect(body).toMatch(/card details go to Stripe, never to StreamPulse/)
    expect(body).toMatch(/set when you use the account pages on https:\/\/streampulse\.stream/)
    expect(body).not.toMatch(/all set by the StreamPulse API at/)
  })

  it('offers a local appearance trial without directing visitors to checkout', () => {
    render(<MemoryRouter><Supporter /></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'Get the extension' }).getAttribute('href')).toMatch(/^https:\/\/chromewebstore\.google\.com\//)
    const offer = screen.getByTestId('supporter-availability').textContent
    // True for the released version and for the next one, whichever the visitor has.
    expect(offer).toMatch(/In version 0\.3\.3 and earlier, choose Start 14-day trial/)
    expect(offer).toMatch(/In newer versions, choose\s+Use on Twitch\. The looks are free until Supporter goes on sale\./)
    expect(offer).toContain('No card or sign-in is required')
    expect(offer).not.toContain('Become a Supporter')
    expect(screen.queryByRole('link', { name: 'Use a StreamPulse website account' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Open account billing' })).toBeNull()
    expect(screen.getByTestId('supporter-offer').textContent).not.toMatch(/Restore my Supporter|restore link/)
  })
  it.each([['Privacy', Privacy, 'privacy-policy'], ['Terms', Terms, 'terms-of-use']] as const)('%s describes extension connections without requiring a Twitch identity', (_, Page, testId) => {
    const body = textOf(Page, testId)
    expect(body).toMatch(/extension(?:-only)? connections?/i)
    expect(body).toMatch(/without (a Twitch identity|Twitch)/)
    expect(body).not.toMatch(/To buy Supporter you'll sign in with Twitch|Continue with Twitch with the same Twitch account/)
    expect(body).not.toMatch(/does not keep your billing email or a hash of it/)
  })

  it('Privacy says what reaches StreamPulse from Stripe instead of claiming the billing email never does', () => {
    render(<MemoryRouter><Privacy /></MemoryRouter>)
    const billing = screen.getByTestId('privacy-billing-email').textContent ?? ''
    expect(billing).toMatch(/Verified payment notifications can send\s+StreamPulse that email, your name and billing address/)
    expect(billing).toMatch(/checks the notification's\s+signature and removes contact details before saving the new payment notification/)
    expect(billing).toMatch(/keyed, one-way hash of the billing email as a recovery\s+lookup, rather than the address itself/)
    expect(billing).toMatch(/does not automatically combine accounts\s+or grant Supporter access/)
    expect(screen.getByTestId('privacy-policy').textContent).toMatch(/This section describes what happens once paid sign-ups open/)
    expect(screen.getByTestId('privacy-installation-account').textContent).toMatch(/Looking at your status does not create a connection/)
    const connection = screen.getByTestId('privacy-installation-account').textContent ?? ''
    expect(connection).toMatch(/Continue with Twitch does not\s+create an extension-only connection/)
    expect(connection).toMatch(/earlier version\s+may still be saved in this browser/)
    expect(connection).not.toMatch(/Restore with Stripe email/)
    expect(screen.getByTestId('privacy-continue-with-twitch').textContent).not.toMatch(/If Continue with Twitch is offered/)
    expect(screen.getByTestId('privacy-installation-account').textContent).toMatch(/does not sync My Moments: bookmarks, notes and watched history stay in this browser/)
    const twitch = screen.getByTestId('privacy-continue-with-twitch').textContent ?? ''
    expect(twitch).toMatch(/keyed hash of your Twitch user ID/)
    expect(twitch).toMatch(/never receives your Twitch password, Twitch email or a\s+Twitch access token/)
  })

  it('Terms preserves billing management without promising automatic connection recovery', () => {
    render(<MemoryRouter><Terms /></MemoryRouter>)
    const billing = screen.getByTestId('terms-billing-email').textContent ?? ''
    expect(billing).toMatch(/reinstalling or using another browser does not\s+restore it automatically/)
    expect(billing).toMatch(/manage billing through Stripe with the email you\s+paid with/)
    expect(billing).toMatch(/Billing changes\s+do not move Supporter to another account/)
    expect(screen.getByTestId('terms-your-account').textContent).toMatch(/private credentials saved in your browser profile/)
    expect(screen.getByRole('link', { name: "Stripe's billing-email portal" }).getAttribute('href')).toMatch(/^https:\/\/billing\.stripe\.com\/p\/login\//)
  })

  it('Privacy says where Twitch display details are kept on the website and in the extension', () => {
    const body = textOf(Privacy, 'privacy-policy')
    expect(body).toMatch(/not stored on StreamPulse's servers\. On the website, only that\s+browser tab keeps them; in the extension, they're kept for the current browser session/)
    expect(body).toMatch(/Extension session storage \(storage\.session\) — short-lived Pulse and coverage caches for the current\s+browser session and, after the extension signs in with Twitch, your Twitch display name\s+and picture/)
  })

  // Without chat badges the extension never runs the silent first-install check, so the policy
  // doesn't describe it. Continue with Twitch is described as the user's choice, not as unavailable.
  it('Privacy leaves out the first-install Twitch check and describes Continue with Twitch as a choice', () => {
    const body = textOf(Privacy, 'privacy-policy')
    expect(body).not.toMatch(/Twitch sign-in only if you choose/)
    expect(screen.queryByTestId('privacy-extension-first-install')).toBeNull()
    expect(body).not.toMatch(/fresh install/)
    expect(body).not.toMatch(/Twitch sign-in is not available in this release/)
    expect(body).not.toMatch(/not available in this release\)/)
    expect(body).toMatch(/The extension uses Twitch sign-in only to confirm your Twitch user ID, when you choose Continue with Twitch\./)
    expect(body).toMatch(/sent only when you choose\s+Continue with Twitch\)/)
    const twitch = screen.getByTestId('privacy-third-party-twitch').textContent ?? ''
    expect(twitch).toMatch(/only when you choose Continue with Twitch, Twitch's sign-in service/)
  })

  it('Privacy describes the server-side extension record and Twitch’s disconnect notification', () => {
    render(<MemoryRouter><Privacy /></MemoryRouter>)
    const extensions = screen.getByTestId('privacy-extensions').textContent ?? ''
    expect(extensions).toMatch(/a device label, connection time, hashed credentials and\s+their expiry/)
    expect(extensions).toMatch(/Connection records remain\s+after access ends; revocation is not account deletion/)
    expect(screen.getByTestId('privacy-policy').textContent).toMatch(/An extension-only account has no account email address/)
    expect(screen.getByTestId('privacy-policy').textContent).not.toMatch(/email the address below from the account's own address|sessions and device links are revoked and the account record is removed/)
    const twitch = screen.getByTestId('privacy-third-party-twitch').textContent ?? ''
    expect(twitch).toMatch(/If you disconnect StreamPulse in your Twitch settings, Twitch sends\s+StreamPulse a notification with your Twitch user ID/)
    expect(twitch).toMatch(/only to sign\s+that account out everywhere and does not store/)
  })

  it('Refunds accepts requests after loss of the current billing email without asking for card secrets', () => {
    const body = textOf(Refunds, 'refund-policy')
    expect(body).not.toMatch(/address on the account/)
    expect(body).toMatch(/If possible, use\s+your current Stripe billing email/)
    expect(body).toMatch(/If you cannot access it, contact us anyway/)
    expect(body).not.toMatch(/from the billing\s+email you gave Stripe at checkout/)
    expect(body).toMatch(/do not include your full card number\s+or security code/)
  })
})
