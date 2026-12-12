import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

// /changelog reads the extension's src/shared/release-notes.json, which the
// extension's release changes. This renders the page with notes shaped like
// the 0.2.2 release (no Changed group, three highlights, marked released) to
// prove the layout holds for that text as well as for the notes on disk. The
// Supporter lines use the owner-approved UP-1 wording.
vi.mock('../../src/shared/release-notes.json', () => ({
  default: {
    schemaVersion: 1,
    currentVersion: '0.2.2',
    releases: [
      {
        version: '0.2.2',
        status: 'released',
        releasedAt: null,
        title: 'Whole-stream charts and a new popup',
        summary: 'Whole-stream charts, a calmer Top Moments list and a redesigned popup.',
        preview: [
          'Send feedback and Discord links are in settings.',
          'Top Moments opens a card only when you pick one.',
          'The 7TV header backdrop is a Supporter perk; sign-ups are not open yet.',
          'A fourth highlight that the card leaves out.',
        ],
        new: ['Bookmarks work without an account.', 'The toolbar popup is redesigned.'],
        improved: ['Long streams chart end to end.'],
        fixed: ['Hiding Pulse in the right dock no longer draws a dark shape.', 'VODs without replay data no longer show a false outage.', 'Retry shows when StreamPulse cannot be reached.'],
        knownIssues: ['Accounts and Supporter sign-ups are not open yet.'],
        links: { details: '/changelog' },
      },
      {
        version: '0.2.1',
        status: 'released',
        releasedAt: '2026-08-31',
        title: 'Selected-minute clarity',
        summary: 'Exact bucket selection.',
        preview: ['An older highlight.'],
        new: ['Clicking a chart bucket opens a card.'],
        fixed: ['A locked bucket keeps its highlight.'],
        knownIssues: ['Accounts and Supporter sign-ups are not open yet.', 'Firefox is not supported yet.'],
        links: { details: '/changelog' },
      },
    ],
  },
}))

const { default: Changelog } = await import('../src/routes/public/Changelog')

afterEach(cleanup)

function renderPage() {
  render(<MemoryRouter initialEntries={['/changelog']}><Changelog /></MemoryRouter>)
  return screen.getByTestId('changelog-page')
}

// Board site-pages-30nov, Changelog ★A (30 Nov): a timeline with the version and
// date in the margin, every change open, and what is still true said once.
describe('/changelog layout with the 0.2.2 notes', () => {
  it('links the website language update separately from extension releases', () => {
    const page = renderPage()
    const languages = page.querySelectorAll('.changelog-page__languages a')
    expect(Array.from(languages, a => a.getAttribute('href'))).toEqual(['/es', '/pt-br', '/ja', '/zh-tw'])
  })

  it('says what is still true once, above the releases, from the latest release', () => {
    renderPage()
    const still = screen.getByTestId('changelog-still-true')
    expect(within(still).getByRole('heading', { level: 2, name: 'Still true in v0.2.2' })).toBeTruthy()
    expect([...still.querySelectorAll('li')].map((item) => item.textContent)).toEqual(['Accounts and Supporter sign-ups are not open yet.'])
    // The latest release does not repeat it, and an older one keeps only what the top box does not say.
    expect(document.getElementById('v0.2.2')!.querySelector('[data-category="knownIssues"]')).toBeNull()
    const older = document.getElementById('v0.2.1')!.querySelector('[data-category="knownIssues"]')!
    expect([...older.querySelectorAll('li')].map((item) => item.textContent)).toEqual(['Firefox is not supported yet.'])
    expect(older.querySelector('summary')!.textContent).toBe('Known limitations at release (1)')
  })

  it('opens every group, omits an empty one, and puts the version and date in the margin', () => {
    renderPage()
    const latest = document.getElementById('v0.2.2')!
    expect(latest.querySelector('details')).toBeNull()
    const groups = [...latest.querySelectorAll('[data-category]')].map((group) => ({
      key: (group as HTMLElement).dataset.category,
      label: group.querySelector('h3')!.textContent,
      items: group.querySelectorAll('li').length,
    }))
    expect(groups).toEqual([
      { key: 'new', label: 'New', items: 2 },
      { key: 'improved', label: 'Improved', items: 1 },
      { key: 'fixed', label: 'Fixed', items: 3 },
    ])
    expect(latest.querySelector('[data-category="changed"]')).toBeNull()
    expect(within(latest).getByRole('heading', { level: 2, name: 'Whole-stream charts and a new popup' })).toBeTruthy()
    expect(latest.querySelector('.changelog-release__when')!.textContent).toBe('v0.2.2ReleasedLatest')
    expect(document.getElementById('v0.2.1')!.querySelector('.changelog-release__when')!.textContent).toBe('v0.2.1Aug 31, 2026')
    // The highlights card is gone: the full list is the page.
    expect(screen.queryByTestId('changelog-whats-new')).toBeNull()
    expect(document.body.textContent).not.toContain('A fourth highlight')
  })
})
