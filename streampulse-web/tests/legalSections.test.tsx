import { cleanup, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Privacy from '../src/routes/public/Privacy'
import Terms from '../src/routes/public/Terms'

// Lets a test render the same page without the # links, to compare its words.
const state = vi.hoisted(() => ({ flat: false }))
vi.mock('../src/ui/components/LegalSections', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/ui/components/LegalSections')>()
  return {
    ...actual,
    LegalSections: (props: { children: ReactNode }) => (state.flat ? <>{props.children}</> : <actual.LegalSections {...props} />),
  }
})

beforeEach(() => { state.flat = false })
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

const PAGES = [
  { name: 'Privacy', Page: Privacy, root: 'privacy-policy', first: 'privacy-glance' },
  { name: 'Terms', Page: Terms, root: 'terms-of-use', first: 'summary' },
] as const

function renderPage(Page: typeof Privacy) {
  return render(<MemoryRouter><Page /></MemoryRouter>)
}

/** The rail's own links; the narrow-screen list repeats them. */
const railLinks = () => [...screen.getByRole('navigation', { name: 'Sections' }).querySelectorAll<HTMLAnchorElement>(':scope > ol a')]

// Board site-pages-30nov, Legal reader ★A (30 Nov): every section open, a rail of
// every section, and a # link on each heading. This replaces the 10-09 folds.
describe.each(PAGES)('$name reads as one open document', ({ Page, root, first }) => {
  it('folds nothing: no section is behind a toggle', () => {
    renderPage(Page)
    // The only toggle is the narrow-screen list of links; it holds no policy text.
    expect(screen.getByTestId(root).querySelector('details:not(.doc__toc)')).toBeNull()
  })

  it('lists every section in the rail, in reading order, starting with the summary block', () => {
    renderPage(Page)
    const ids = railLinks().map((link) => link.getAttribute('href')!.slice(1))
    expect([...document.querySelectorAll('.doc__toc a')].map((link) => link.getAttribute('href')!.slice(1))).toEqual(ids)
    expect(ids[0]).toBe(first)
    const headings = [...screen.getByTestId(root).querySelectorAll('h2[id]')].map((heading) => heading.id)
    expect(ids).toEqual(headings)
  })

  it('gives each visible section heading a named # link beside it, reachable by keyboard and kept out of its name', () => {
    renderPage(Page)
    const headings = [...screen.getByTestId(root).querySelectorAll('h2[id]:not(.sr-only)')]
    expect(headings.length).toBeGreaterThan(8)
    for (const heading of headings) {
      const hash = heading.nextElementSibling
      expect(hash?.matches('a.legal-hash'), heading.id).toBe(true)
      expect(hash?.getAttribute('href')).toBe(`#${heading.id}`)
      expect(hash?.getAttribute('aria-label')).toBe('Link to this section')
      expect(hash?.getAttribute('aria-describedby')).toBe(heading.id)
      expect(hash?.hasAttribute('aria-hidden')).toBe(false)
      expect(hash?.hasAttribute('tabindex')).toBe(false)
      expect(heading.querySelector('a')).toBeNull()
      expect(heading.parentElement?.className).toBe('legal-head')
    }
    expect(screen.getByTestId(root).querySelectorAll('h2.sr-only + a.legal-hash')).toHaveLength(0)
    // The summary block's heading is for the rail and screen readers only.
    expect(document.getElementById(first)?.className).toContain('sr-only')
  })

  it('keeps every word: the page reads exactly as it does without the # links', () => {
    const { container } = renderPage(Page)
    for (const hash of container.querySelectorAll('.legal-hash')) hash.remove()
    const linked = container.textContent
    cleanup()
    state.flat = true
    const flat = renderPage(Page).container.textContent
    expect(flat?.length).toBeGreaterThan(5_000)
    expect(linked).toBe(flat)
  })
})

describe('anchors still point at their sections', () => {
  it('Privacy: #feedback-form is the heading of the Feedback form section, with its paragraphs after it', () => {
    renderPage(Privacy)
    const heading = screen.getByRole('heading', { level: 2, name: 'Feedback form' })
    expect(heading.id).toBe('feedback-form')
    expect(heading.closest('[data-testid="privacy-feedback"]')?.querySelector('[data-testid="privacy-feedback-sent"]')).not.toBeNull()
  })

  it('Privacy with Seen in chat on: the rail lists it and its heading gets a # link', () => {
    vi.stubEnv('VITE_SUPPORTER_CHAT_BADGES', 'on')
    renderPage(Privacy)
    const heading = document.getElementById('seen-in-chat')!
    expect(heading.nextElementSibling?.getAttribute('href')).toBe('#seen-in-chat')
    expect(heading.closest('[data-testid="privacy-seen-in-chat"]')).not.toBeNull()
    expect(railLinks().find((link) => link.textContent === 'Seen in chat')?.getAttribute('href'))
      .toBe('#seen-in-chat')
  })

  it('Terms: #supporter is the Pulse Supporter heading, and the rail links to it', () => {
    renderPage(Terms)
    expect(screen.getByRole('heading', { level: 2, name: 'Pulse Supporter' }).id).toBe('supporter')
    expect(railLinks().find((link) => link.textContent === 'Pulse Supporter')?.getAttribute('href'))
      .toBe('#supporter')
  })
})

describe('LegalSections', () => {
  it('links headings with ids, including one a section opens with or a fragment holds, and leaves the rest alone', async () => {
    const actual = await vi.importActual<typeof import('../src/ui/components/LegalSections')>('../src/ui/components/LegalSections')
    const { container } = render(
      <actual.LegalSections>
        <h2 id="one">One</h2>
        <p>First paragraph.</p>
        <>
          <h2 id="two">Two</h2>
          <p>From a fragment.</p>
        </>
        <section data-testid="three">
          <h2 id="three">Three</h2>
          <p>Inside a section.</p>
        </section>
        <h2>No id</h2>
      </actual.LegalSections>,
    )
    const hashes = [...container.querySelectorAll('a.legal-hash')].map((hash) => hash.getAttribute('href'))
    expect(hashes).toEqual(['#one', '#two', '#three'])
    expect(container.querySelector('[data-testid="three"] > .legal-head > h2#three + a.legal-hash')).not.toBeNull()
    expect(container.textContent).toBe('One#First paragraph.Two#From a fragment.Three#Inside a section.No id')
  })
})
