import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import releaseNotes from '../../src/shared/release-notes.json'
import { AppRoutes, preloadOpeningPage } from '../src/routes/index'
import { resolvePageMetadata } from '../src/lib/pageMetadata'
import { prerenderPublicPage } from '../src/prerender'

interface ReleaseFixture {
  version: string
  status: string
  title: string
  summary: string
  preview?: string[]
  new?: string[]
  changed?: string[]
  improved?: string[]
  fixed?: string[]
  knownIssues?: string[]
  links?: { details?: string }
}

/** The page's note headings, in its order (the extension's changelog card uses the same). */
const CATEGORY_HEADINGS = [['new', 'New'], ['changed', 'Changed'], ['improved', 'Improved'], ['fixed', 'Fixed']] as const

const { releases } = releaseNotes as { releases: ReleaseFixture[] }
const webRoot = resolve(import.meta.dirname, '..')
const read = (path: string) => readFileSync(resolve(webRoot, path), 'utf8')

afterEach(cleanup)
// Public pages load on demand; load this one first, as main.tsx does for the page a visit opens on.
beforeAll(() => preloadOpeningPage('/changelog'))

describe('extension "Release details" destination (OP1-FUN-003)', () => {
  it('resolves every published details link to the release notes page, not the 404', () => {
    const details = [...new Set(releases.map((release) => release.links?.details).filter(Boolean))] as string[]
    expect(details).toEqual(['/changelog'])
    for (const path of details) {
      render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>)
      expect(screen.getByTestId('changelog-page')).toBeTruthy()
      expect(screen.queryByTestId('not-found')).toBeNull()
      cleanup()
    }
  })

  it('describes only released versions and starts with the latest release', () => {
    render(<MemoryRouter initialEntries={['/changelog']}><AppRoutes /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: 'Changelog' })).toBeTruthy()
    const released = releases.filter((release) => release.status === 'released')
    expect(released.length).toBeGreaterThan(0)
    const latest = released[0]
    for (const release of releases) {
      const section = document.getElementById(`v${release.version}`)
      if (release.status === 'released') {
        const scoped = within(section!)
        expect(scoped.getByRole('heading', { level: 2, name: release.title })).toBeTruthy()
        expect(scoped.getByText(release.summary)).toBeTruthy()
        expect(section!.querySelector('.changelog-release__version')!.textContent).toBe(`v${release.version}`)
      } else {
        // Unreleased entries, the version in development included, get no section.
        expect(section).toBeNull()
        expect(document.body.textContent).not.toContain(release.summary)
      }
    }
    expect(document.body.textContent).not.toContain('Preview')
    // Read from the notes, so a release step that marks a version released changes no test:
    // each released version lists its own notes, open, under the headings they fill.
    for (const release of released) {
      const section = document.getElementById(`v${release.version}`)!
      const filled = CATEGORY_HEADINGS.filter(([key]) => (release[key]?.length ?? 0) > 0)
      expect(within(section).queryAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(filled.map(([, label]) => label))
      const groups = [...section.querySelectorAll('.changelog-group')]
      expect(groups.map((group) => (group as HTMLElement).dataset.category)).toEqual(filled.map(([key]) => key))
      expect(groups.flatMap((group) => [...group.querySelectorAll('li')].map((item) => item.textContent))).toEqual(filled.flatMap(([key]) => release[key] ?? []))
      // Known limitations: the latest release's are said once at the top; an older release keeps only
      // the ones the top box does not already say, folded.
      const known = section.querySelector<HTMLDetailsElement>('details[data-category="knownIssues"]')
      const ownKnown = (release.knownIssues ?? []).filter((item) => !(latest.knownIssues ?? []).includes(item))
      if (release === latest || ownKnown.length === 0) expect(known).toBeNull()
      else {
        expect(known!.open).toBe(false)
        expect([...known!.querySelectorAll('li')].map((item) => item.textContent)).toEqual(ownKnown)
      }
    }
    const still = screen.queryByTestId('changelog-still-true')
    if (latest.knownIssues?.length) {
      expect(within(still!).getByRole('heading', { level: 2 }).textContent).toBe(`Still true in v${latest.version}`)
      expect([...still!.querySelectorAll('li')].map((item) => item.textContent)).toEqual(latest.knownIssues)
    } else expect(still).toBeNull()
    expect(document.getElementById(`v${latest.version}`)!.textContent).toContain('Latest')
    // No "Next version" placeholder: the first release on the page is the first released entry.
    expect(document.body.textContent).not.toContain('In development')
    expect(document.body.textContent).not.toContain('Next version')
    const page = screen.getByTestId('changelog-page')
    expect(page.querySelector('article')?.id).toBe(`v${released[0].version}`)
    expect(within(page).getByRole('link', { name: 'Help' }).getAttribute('href')).toBe('/help')
    // The page itself makes no claim about which build the Chrome Web Store lists, and
    // does not say Chrome-only: the extension is also built for Edge and Firefox.
    expect(screen.getByText('What changed in each version of the StreamPulse extension.')).toBeTruthy()
    expect(document.body.textContent).not.toContain('Chrome extension')
    expect(document.body.textContent).not.toContain('not on the Chrome Web Store yet')
    // Nor do the released notes it shows: the Store's current version is not recorded in them.
    expect(document.body.textContent).not.toMatch(/currently (listed|on the Chrome Web Store)/i)
  })

  it('is a prerendered, indexed page, so a cold load is served without edge rewrites', () => {
    expect(resolvePageMetadata('/changelog')).toEqual({
      title: 'Release Notes — StreamPulse',
      description: 'What changed in each released version of the StreamPulse browser extension, newest first, with new features, fixes and known limitations.',
      canonicalPath: '/changelog',
      robots: 'index,follow',
    })
    const html = prerenderPublicPage('/changelog')
    expect(html).toContain('data-testid="changelog-page"')
    expect(html).not.toContain('Page not found')

    expect(read('scripts/prerender.mjs')).toMatch(/path: 'changelog',\s+title: 'Release Notes — StreamPulse',/)
    expect(read('scripts/check-public-pages.mjs')).toContain("['changelog.html', 'Release Notes — StreamPulse', 'index,follow', 'https://streampulse.stream/changelog']")
    expect(read('scripts/check-public-links.mjs')).toMatch(/EXTERNALLY_PUBLISHED = \[[^\]]*'\/changelog'/)
    // It shows only released versions, so it is offered to search engines: indexed, and in the sitemap.
    expect(read('scripts/prerender.mjs')).toMatch(/canonicalPath: '\/changelog',\s+robots: 'index,follow',/)
    expect(read('public/sitemap.xml')).toContain('https://streampulse.stream/changelog')
    expect(read('public/sitemap.xml')).not.toContain('https://streampulse.stream/discord')
  })
})
