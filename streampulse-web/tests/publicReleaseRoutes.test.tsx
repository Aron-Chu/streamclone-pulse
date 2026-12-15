import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import Help from '../src/routes/public/Help'
import NotFound from '../src/routes/public/NotFound'
import Privacy from '../src/routes/public/Privacy'
import { supportDiagnostics } from '../src/lib/supportDiagnostics'

function renderRoute(node: ReactNode) {
  return render(<MemoryRouter>{node}</MemoryRouter>)
}

describe('public release routes', () => {
  it('documents real portal routes, version meaning and the sections old links open', () => {
    renderRoute(<Help />)
    expect(screen.getByText('GET https://api.streampulse.stream/v1/portal/analytics/streams/:streamId')).toBeTruthy()
    expect(screen.getByText(/version in a store listing is the extension/)).toBeTruthy()
    // The sections /docs, /support, /feedback and their old anchors open (src/routes/index.tsx).
    for (const id of ['install', 'hub', 'coverage', 'api', 'fix', 'billing-email', 'ask', 'contact', 'security', 'feedback']) expect(document.getElementById(id), id).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/public API.*coming soon/i)
  })

  it('lists the page sections in reading order, matching the rail', () => {
    renderRoute(<Help />)
    const rail = Array.from(document.querySelectorAll('.doc__rail a')).map((link) => link.getAttribute('href')!)
    expect(rail).toEqual(['#install', '#hub', '#guides', '#fix', '#switch', '#coverage', '#billing-email', '#ask'])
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
    expect(screen.getByRole('link', { name: /service status/ }).getAttribute('href')).toBe('/status')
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
    expect(body).toMatch(/From version 0\.3\.1 the extension offers two optional switches/i)
    expect(body).toMatch(/off by default/i)
    expect(body).toMatch(/Share anonymous product usage/i)
    expect(body).toMatch(/Share crash diagnostics/i)
    expect(body).toContain('Sentry stores extension crash reports in the United States for 90 days from receipt.')
    expect(body).toMatch(/Firefox version doesn.t offer it yet/i)
    expect(body).toMatch(/Reports never include the error text, chat,\s+channel names/i)
    expect(body).not.toMatch(/Hosted diagnostics upload is not active/i)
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
    renderRoute(<Help />)
    const page = screen.getByTestId('help-page')
    expect(screen.getByRole('heading', { level: 2, name: 'Fix problems' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /service status/ }).getAttribute('href')).toBe('/status')
    expect(page.querySelector('a[href="mailto:privacy@streampulse.stream"]')).toBeTruthy()
    const body = page.textContent ?? ''
    expect(body).toMatch(/for privacy, legal, billing and refund questions/i)
    // This build has no Turnstile key, so the private form is not open yet:
    // Ask us points at the public places the form's card lists.
    expect(screen.getByTestId('help-ask-intro').textContent).toBe('Ask in public on Discord or GitHub. The links are below.')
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
    expect(within(page).getByRole('heading', { name: /page not found/i })).toBeTruthy()
    expect(within(page).getByRole('link', { name: /open the hub/i }).getAttribute('href')).toBe('/analytics')
  })
})
