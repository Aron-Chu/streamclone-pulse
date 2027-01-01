import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Help from '../src/routes/public/Help'
import NotFound from '../src/routes/public/NotFound'
import Privacy from '../src/routes/public/Privacy'
import { supportDiagnostics } from '../src/lib/supportDiagnostics'

function renderRoute(node: ReactNode) {
  return render(<MemoryRouter>{node}</MemoryRouter>)
}

describe('public release routes', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('documents real portal routes and the sections old links open', () => {
    renderRoute(<Help />)
    expect(document.querySelector('#api a[href="/docs/api"]')).toBeTruthy()
    // The sections /support, /feedback and their old anchors open (src/routes/index.tsx).
    for (const id of ['install', 'hub', 'coverage', 'api', 'fix', 'billing-email', 'ask', 'contact', 'security', 'feedback']) expect(document.getElementById(id), id).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/public API.*coming soon/i)
  })

  it('lists the page sections in reading order, matching the rail', () => {
    renderRoute(<Help />)
    const rail = Array.from(document.querySelectorAll('.doc__rail > ol a')).map((link) => link.getAttribute('href')!)
    expect(rail).toEqual(['#install', '#fix', '#switch', '#coverage', '#twitch-access', '#billing-email', '#hub', '#numbers', '#guides', '#ask', '#api'])
    const targets = rail.map((href) => document.getElementById(href.slice(1))!)
    targets.slice(1).forEach((target, index) => {
      expect(targets[index]!.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING, rail[index + 1]).toBeTruthy()
    })
  })

  it('offers a public issue path and keeps diagnostics strictly allowlisted', () => {
    // A build without a Turnstile key: the form on /help offers the labelled public path.
    renderRoute(<Help />)
    expect(screen.getByRole('link', { name: 'Open a public issue on GitHub (opens in a new tab)' }).getAttribute('href')).toBe('https://github.com/Aron-Chu/streamclone-pulse/issues')
    const diagnostic = supportDiagnostics({ userAgent: 'Chrome/125 token=private email=private', online: true, width: 390, height: 844 })
    expect(diagnostic).toContain('Chrome/125')
    expect(diagnostic).not.toContain('private')
    expect(diagnostic).not.toContain('token=')
  })
  it('provides a real extension install target from the homepage CTA', () => {
    renderRoute(<Help />)
    const heading = screen.getByRole('heading', { level: 2, name: 'Install' })
    expect(heading.id).toBe('install-title')
    expect(heading.closest('section')?.id).toBe('install')
    expect(screen.getByRole('link', { name: 'Service status' }).getAttribute('href')).toBe('/status')
  })

  it('publishes a dedicated privacy policy with a contact path', () => {
    renderRoute(<Privacy />)
    expect(screen.getByRole('heading', { name: /^privacy policy$/i })).toBeTruthy()
    expect(screen.getByTestId('privacy-contact').querySelector('a[href="mailto:privacy@streampulse.stream"]')).toBeTruthy()
    expect(screen.getByRole('link', { name: /help page/i }).getAttribute('href')).toBe('/help')
    const body = screen.getByTestId('privacy-policy').textContent ?? ''
    expect(body).toMatch(/beta access key is sent only to the hosted enrollment endpoint/i)
    expect(body).toMatch(/device token stored locally/i)
    expect(body).toMatch(/not sold, used for advertising, or used for unrelated profiling/i)
    expect(body).toMatch(/does not download or evaluate remotely hosted JavaScript or WebAssembly/i)
    expect(body).toContain('sends no product usage events or crash reports')
    expect(body).not.toMatch(/Share anonymous product usage|Share crash diagnostics/i)
    expect(body).toContain('limited to invited Chrome testers')
    // Released versions still run the trial. Newer ones keep its stored time but give the looks no end.
    expect(body).toMatch(/In version 0\.3\.3 and earlier, that time starts a 14-day looks trial/)
    expect(body).toMatch(/Newer versions have no end date/)
    expect(body).toMatch(/even if your 14 days had passed/)
    expect(body).toMatch(/until you uninstall the extension, is not sent\s+to StreamPulse/)
    expect(body).toMatch(/Sentry \(error monitoring\)/i)
    expect(body).not.toMatch(/support@streampulse\.stream/i)
    expect(body).not.toMatch(/security@streampulse\.stream/i)
  })

  it('describes local My Moments records and opt-in account history sync', () => {
    renderRoute(<Privacy />)
    // Every section is open (board site-pages-30nov, Legal reader ★A): the list follows its heading
    // (the row that holds the heading and its # link).
    const heading = screen.getByRole('heading', { name: /what is stored in the browser/i })
    let storage: Element | null = (heading.closest('.legal-head') ?? heading).nextElementSibling
    while (storage && storage.tagName !== 'UL' && storage.tagName !== 'H2') storage = storage.nextElementSibling
    const entry = [...(storage?.querySelectorAll('li') ?? [])].find(item => item.textContent?.includes('pulse-my-moments-v1'))
    const text = entry?.textContent?.replace(/\s+/g, ' ') ?? ''
    expect(text).toMatch(/Extension IndexedDB/)
    expect(text).toMatch(/history \(off by default/i)
    expect(text).toMatch(/notes you add to saved moments/i)
    expect(text).toMatch(/bookmarks you save while no account is linked/i)
    expect(text).toMatch(/These records do not sync through your browser profile/i)
    expect(text).toContain('Chrome Web Store build (including in Brave) or the Edge Add-ons build')
    expect(text).toContain('turn on account history sync for a previously linked StreamPulse account')
    expect(text).toContain('When you turn it on and the service supports sync, the extension sends eligible watched jumps to StreamPulse')
    expect(text).toMatch(/Notes and saved pictures stay in this browser/i)
    expect(text).toMatch(/incognito windows neither read these records nor add to them/i)
    expect(text).toMatch(/uninstalling the extension deletes the local copy/i)
    expect(text).toMatch(/Bookmarks saved while an account is linked are stored by StreamPulse with that account/i)
  })

  it('publishes actionable extension and analytics help', () => {
    // A production publish runs this suite with the real invite set.
    vi.stubEnv('VITE_PUBLIC_DISCORD_INVITE_URL', '')
    renderRoute(<Help />)
    const page = screen.getByTestId('help-page')
    expect(screen.getByRole('heading', { level: 2, name: 'Fix problems' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Service status' }).getAttribute('href')).toBe('/status')
    expect(page.querySelector('a[href="mailto:privacy@streampulse.stream"]')).toBeTruthy()
    const body = page.textContent ?? ''
    expect(body).toMatch(/for privacy, legal, billing and refund questions/i)
    // This build has no Turnstile key and no Discord invite: Ask us names only the place the card links to.
    expect(screen.getByTestId('help-ask-intro').textContent).toBe('Ask in public on GitHub. The link is below.')
    expect(screen.getByTestId('support-form-unavailable')).toBeTruthy()
    expect(screen.queryByTestId('support-form')).toBeNull()
    // The mailbox is not called "not support" any more.
    expect(body).not.toMatch(/not a routine product-support mailbox/i)
    expect(body).not.toMatch(/Turnstile/i)
    expect(body).not.toMatch(/support@streampulse\.stream/i)
    expect(body).not.toMatch(/security@streampulse\.stream/i)
  })

  it('renders a useful 404 instead of silently redirecting', () => {
    renderRoute(<NotFound />)
    const page = screen.getByTestId('not-found')
    expect(within(page).getByRole('heading', { level: 1, name: 'There’s no page here' })).toBeTruthy()
    expect(within(page).getByRole('combobox')).toBeTruthy()
    expect(within(page).getByRole('link', { name: /open the hub/i }).getAttribute('href')).toBe('/analytics')
    expect(within(page).getByRole('link', { name: 'Help' }).getAttribute('href')).toBe('/help')
  })
})
