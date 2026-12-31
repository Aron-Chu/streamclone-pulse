import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import Landing from '../src/routes/public/Landing'
import { prerenderPublicPage } from '../src/prerender'
import { normalizePublicHub } from '../src/lib/publicHub'
import { clearPublicHubCacheForTests, flushPublicHubCacheWritesForTests, readPublicHubCacheForCurrentBackend, schedulePublicHubCacheWrite } from '../src/lib/publicHubCache'

// Plain-function mocks (not vi.fn) so the global afterEach restoreAllMocks in
// tests/setup.ts cannot wipe their implementations between cases.
vi.mock('../src/lib/publicHub', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/publicHub')>()
  const hub = {
    generatedAt: new Date().toISOString(),
    poolSize: 0,
    corpus: {},
    coverage: {},
    activity: { points: [], windowMinutes: 30, channelCount: 0 },
    emoteIntel: {},
    topEmotes: [{ name: 'KEKW', provider: '7tv', count: 900, sharePct: 22 }],
    topMovers: [
      {
        login: 'xqc',
        displayName: 'xQc',
        viewers: 12_000,
        chatPerMin: 400,
        seventvPerMin: 120,
        trendPct: 8,
      },
      // The channel strip needs at least three active, rising channels.
      { login: 'ludwig', displayName: 'ludwig', viewers: 9_000, chatPerMin: 300, seventvPerMin: 60, trendPct: 12 },
      { login: 'tarik', displayName: 'tarik', viewers: 8_000, chatPerMin: 200, seventvPerMin: 30, trendPct: 5 },
    ],
    liveChannels: [
      { login: 'tarik', displayName: 'tarik', viewers: 8_000, chatPerMin: 200, seventvPerMin: 30, trendPct: 5, coverageState: 'full' },
      { login: 'xqc', displayName: 'xQc', viewers: 12_000, chatPerMin: 400, seventvPerMin: 120, trendPct: 8, coverageState: 'full' },
    ],
    moments: [],
  }
  return {
    ...actual,
    fetchPublicHubBase: () =>
      Promise.resolve({
        data: hub,
        loadSource: 'full' as const,
        hubEndpointOk: true,
      }),
  }
})

function renderLanding() {
  return render(
    <MemoryRouter>
      <Landing />
    </MemoryRouter>,
  )
}

/** Answers matchMedia as a screen at least 961px wide (or not), with motion allowed (or reduced); restored after each test. */
function stubWideScreen(wide: boolean, motion = true) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string): MediaQueryList => ({
    matches: (wide && query === '(min-width: 961px)') || (motion && query === '(prefers-reduced-motion: no-preference)'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }))
}

describe('landing page', () => {
  it('takes the served page over on a return visit, then shows the numbers saved last time', async () => {
    const page = <MemoryRouter><Landing /></MemoryRouter>
    const host = document.body.appendChild(document.createElement('div'))
    host.innerHTML = renderToString(page)
    const served = host.querySelector('h1')
    schedulePublicHubCacheWrite('30m', normalizePublicHub({ generatedAt: new Date().toISOString(), hasHubData: true, topEmotes: [{ name: 'SAVED', provider: '7tv', count: 900, sharePct: 22 }] }), 'tickers')
    flushPublicHubCacheWritesForTests()
    expect(readPublicHubCacheForCurrentBackend('30m', 'tickers')).not.toBeNull()

    const problems: unknown[] = []
    // Without act: it runs every update at once, and the browser takes the page over piece by piece.
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false)
    const root = hydrateRoot(host, page, { onRecoverableError: (error) => { problems.push(error) } })
    try {
      await vi.waitFor(() => expect(host.textContent).toMatch(/SAVED|KEKW/))
      expect(problems).toEqual([])
      expect(host.querySelector('h1')).toBe(served)
    } finally {
      root.unmount()
      await new Promise((done) => setTimeout(done))
      vi.unstubAllGlobals()
      host.remove()
      clearPublicHubCacheForTests()
    }
  })

  it('keeps the search and demo with the requested streamer chat stats links', async () => {
    renderLanding()
    await screen.findByRole('heading', { name: /actually reacted to/i })

    // Keep one search; the streamer directory follows the demo (Aron, 11-03). The header's is the same box docked
    // (11-18), held back until the hero's field has gone up under the header.
    const main = within(screen.getByRole('main'))
    expect(main.getAllByRole('search')).toHaveLength(1)
    // true of searching and reading; rating a moment asks for a sign-in, so it promises no more than this
    expect(main.getAllByRole('search')[0]!.closest('.sl-search')!.nextElementSibling!.textContent).toBe('Free to search. No account needed.')
    expect(main.getAllByRole('combobox', { name: /search streamers or games/i })).toHaveLength(1)
    const dock = document.querySelector('.site-header .hv5-dock')
    expect(dock).toBeTruthy()
    expect(dock!.hasAttribute('data-shown')).toBe(false)
    expect(document.querySelector<HTMLButtonElement>('.site-header .hv5-dock-btn')!.hidden).toBe(true)
    // Also in the works, right after the demo (board demos-1dec, ★ A; it replaced BrainChat's card, ★ B1 11-22). The
    // Fastest chats band is gone (debloat board 11-24): the hero leads straight to the demo.
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'See it beside Twitch chat',
      'Also in the works',
      'Twitch chat stats by streamer',
      'What is StreamPulse?',
      'Guides',
    ])
    const demo = within(screen.getByRole('region', { name: 'See it beside Twitch chat' }))
    expect(demo.getByText('To see chat activity while watching Twitch, select Pulse beside Chat on a channel we track.')).toBeTruthy()
    expect(demo.getByRole('link', { name: 'How to read the chart' }).getAttribute('href')).toBe('/guides/find-twitch-moments#data-details')
    // What the film shows but the free panel lacks is said once, in the caption under it.
    const note = demo.getByText(/Some of what it shows isn’t out yet/)
    expect(note.textContent).toMatch(/^Sample data\./)
    expect(document.querySelector('#demo .sl-section-head')!.nextElementSibling!.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(document.querySelector('#demo .sl-section-head')!.textContent).not.toMatch(/clip|supporter/i)
    expect(demo.getByRole('link', { name: 'Find highlights in a Twitch VOD' }).getAttribute('href')).toBe('/guides/find-twitch-moments#review-moment')
    // Two ways in: the website needs no install, and the extension adds the panel on Twitch.
    const about = screen.getByRole('heading', { name: 'What is StreamPulse?' }).closest('section')!
    expect(about.textContent).toMatch(/Open the Hub on this website.*nothing to install/)
    expect(about.textContent).toMatch(/free desktop extension for Chrome, Edge or Firefox.*beside Twitch chat/)
    const guides = within(screen.getByRole('navigation', { name: 'Guides' }))
    expect(guides.getByRole('link', { name: 'Create a Twitch VOD timestamp link' }).getAttribute('href')).toBe('/guides/twitch-vod-timestamps')
    expect(guides.getByRole('link', { name: 'Find and bookmark Twitch moments' }).getAttribute('href')).toBe('/guides/find-twitch-moments')
    expect(guides.getAllByRole('link')).toHaveLength(2)
    expect(screen.getByRole('heading', { name: 'Guides' }).closest('section')!.querySelectorAll('p')).toHaveLength(0)
    expect(screen.queryByRole('heading', { name: 'Look up a streamer' })).toBeNull()
    expect(document.querySelector('[data-cta="chrome-install-closing"]')).toBeNull()
    // The shared site footer: the destinations, then site information.
    const footer = screen.getByRole('navigation', { name: 'Footer' })
    for (const name of ['Hub', 'Moments', 'Help', 'Status', 'Changelog', 'Privacy', 'Terms']) {
      expect(within(footer).getByRole('link', { name })).toBeTruthy()
    }
    expect(screen.getByText(/not affiliated with twitch/i)).toBeTruthy()
    for (const gone of [/designed around trust/i, /how it works/i, /^resources$/i, /feature by feature/i]) {
      expect(screen.queryByRole('heading', { name: gone })).toBeNull()
    }
    expect(screen.queryByText(/public analytics — no account needed/i)).toBeNull()
    expect(screen.queryByText(/see an example of the pulse tab/i)).toBeNull()
    // The old roadmap and the Signal replay stay off; ReplayForge is back only in "Also in the works" (1 Dec).
    expect(screen.queryByRole('heading', { name: /^roadmap$/i })).toBeNull()
    expect(screen.queryByRole('heading', { name: /see a stream become a signal/i })).toBeNull()
    expect(screen.queryByRole('link', { name: /replayforge/i })).toBeNull()
    expect(screen.queryByRole('link', { name: /^(roadmap|signal replay)$/i })).toBeNull()
  })

  it.each(['#%', '#100%', '#%E0%A4%A'])('ignores a malformed %s link fragment instead of crashing', async (hash) => {
    const original = Element.prototype.scrollIntoView
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    window.history.replaceState(null, '', `/${hash}`)
    try {
      renderLanding()
      expect(await screen.findByRole('heading', { name: /actually reacted to/i })).toBeTruthy()
      expect(scrollIntoView).not.toHaveBeenCalled()
    } finally {
      window.history.replaceState(null, '', '/')
      Element.prototype.scrollIntoView = original
    }
  })

  it('offers the busiest live channels to try, and / focuses the search', async () => {
    renderLanding()
    const heading = await screen.findByRole('heading', { name: /actually reacted to/i })
    const hero = within(heading.closest('section') as HTMLElement)
    const chips = await hero.findAllByRole('link', { name: /, live, .* viewers$/i })
    expect(chips.map((chip) => chip.lastElementChild?.textContent)).toEqual(['xQc', 'tarik'])
    expect(chips[0]!.getAttribute('href')).toBe('/analytics/xqc')

    const box = hero.getByRole('combobox', { name: /search streamers or games/i })
    fireEvent.keyDown(document.body, { key: '/' })
    expect(document.activeElement).toBe(box)
  })

  it('routes hero CTAs correctly', async () => {
    renderLanding()
    const heading = await screen.findByRole('heading', { name: /actually reacted to/i })
    const hero = heading.closest('section')
    expect(hero).toBeTruthy()
    const heroScope = within(hero!.querySelector<HTMLElement>('.sl-hero__actions')!)

    expect(heroScope.getByRole('link', { name: /open the hub/i }).getAttribute('href')).toBe('/analytics')
    const install = heroScope.getByRole('link', { name: /Add StreamPulse to Chrome/i })
    const installUrl = new URL(install.getAttribute('href') ?? '')
    expect(`${installUrl.origin}${installUrl.pathname}`).toBe(
      'https://chromewebstore.google.com/detail/streampulse/nifgoonpcgmdhiffcpmhndjgkgahnelg',
    )
    expect(installUrl.searchParams.get('utm_source')).toBe('streampulse.stream')
    expect(installUrl.searchParams.get('utm_medium')).toBe('referral')
    expect(installUrl.searchParams.get('utm_campaign')).toBe('website_install')
    expect(installUrl.searchParams.get('utm_content')).toBe('home')
    expect(install.getAttribute('target')).toBe('_blank')
    expect(install.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('restores the ungated demo sequence and preserves working in-page navigation', async () => {
    const { container } = renderLanding()
    await screen.findByRole('heading', { name: /actually reacted to/i })
    const samples = container.querySelectorAll('details.sl-optional-demo')
    expect(samples).toHaveLength(0)
    expect(container.querySelector('.sl-herobg')).not.toBeNull()
    // The demo follows the hero directly (debloat board 11-24: the Fastest chats band is gone).
    expect(container.querySelector('main > section:nth-child(2)')?.id).toBe('demo')
    expect(container.querySelector('.sl-cn')).toBeNull()
    // The hero's cue (★ A1) leads to the demo, which takes focus from it; Also in the works follows the demo.
    const cue = screen.getByRole('link', { name: 'See the extension beside Twitch chat' })
    expect(cue.getAttribute('href')).toBe('#demo')
    expect(cue.closest('.sl-stage')?.querySelector('.sl-hero__desk')?.nextElementSibling).toBe(cue)
    expect(container.querySelector('#demo')?.getAttribute('tabindex')).toBe('-1')
    expect(container.querySelector('#demo')?.nextElementSibling?.getAttribute('aria-labelledby')).toBe('in-the-works-title')
    expect(container.querySelector('#analysis')).toBeNull()
    expect(container.querySelector('#roadmap')).toBeNull()
    expect(container.querySelectorAll('.lsg')).toHaveLength(0)
    for (const anchor of container.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
      expect(container.querySelector(anchor.getAttribute('href')!)).not.toBeNull()
    }
    expect(screen.getByRole('link', { name: 'Skip to main content' }).getAttribute('href')).toBe('#landing-main')
  })

  it('does not expose legacy /setup or /login nav CTAs', async () => {
    renderLanding()
    await screen.findByRole('heading', { name: /actually reacted to/i })
    // One header on every page (11-24): its links, and the front page's Open the Hub beside them.
    const navScope = within(screen.getByRole('banner'))
    expect(navScope.queryByRole('link', { name: /sign in/i })).toBeNull()
    expect(navScope.queryByRole('link', { name: /\/setup/i })).toBeNull()
    expect(navScope.getByRole('link', { name: /open the hub/i }).getAttribute('href')).toBe('/analytics')
  })

  it('mounts the chat backdrop only on screens at least 961px wide', async () => {
    stubWideScreen(true)
    const wide = renderLanding()
    await screen.findByRole('heading', { name: /actually reacted to/i })
    expect(wide.container.querySelector('.sl-chatbg')).not.toBeNull()
    expect(wide.container.querySelector('.sl-herobg')?.getAttribute('aria-hidden')).toBe('true')
    // The channel names and moment labels it draws stay out of search-result snippets.
    expect(wide.container.querySelector('.sl-herobg')?.hasAttribute('data-nosnippet')).toBe(true)
    expect(wide.container.querySelector('.sl-fx')?.hasAttribute('data-nosnippet')).toBe(true)
    wide.unmount()

    stubWideScreen(false)
    const narrow = renderLanding()
    await screen.findByRole('heading', { name: /actually reacted to/i })
    expect(narrow.container.querySelector('.sl-chatbg')).toBeNull()
    expect(narrow.container.querySelector('.sl-ridge')).not.toBeNull()
  })

  it('keeps the still chat columns and ridge but leaves the emote rain out under reduced motion', async () => {
    stubWideScreen(true, false)
    const { container } = renderLanding()
    await screen.findByRole('heading', { name: /actually reacted to/i })
    expect(container.querySelector('.sl-fx')).toBeNull()
    expect(container.querySelector('.sl-chatbg')).not.toBeNull()
    expect(container.querySelector('.sl-ridge')).not.toBeNull()
  })

  it('keeps the emote rain, the chat backdrop and the removed sections out of the prerendered page', () => {
    stubWideScreen(true, true)
    const html = prerenderPublicPage('/')
    // The whole background mounts after load, so none of it is in the prerendered page.
    expect(html).not.toContain('sl-fx')
    expect(html).not.toContain('sl-herobg')
    expect(html).not.toContain('sl-chatbg')
    expect(html).not.toContain('id="roadmap"')
    expect(html).not.toContain('id="analysis"')
    expect(html).not.toContain('class="lsg')
  })

  it('says what a viewer gets in plain words, with no design-doc jargon', async () => {
    const { container } = renderLanding()
    await screen.findByRole('heading', { name: /actually reacted to/i })
    const text = container.textContent ?? ''
    for (const jargon of [/coverage honesty/i, /backend-scored/i, /server-authored/i, /backfill state/i, /source of truth/i, /coverage-honest/i, /aggregate-first/i, /twitch-native/i]) {
      expect(text).not.toMatch(jargon)
    }
  })

  it('keeps the Developer reference in Docs, not on the home page', async () => {
    const { container } = renderLanding()
    await screen.findByRole('heading', { name: /actually reacted to/i })
    expect(screen.queryByText('Developer reference')).toBeNull()
    expect(container.querySelector('a[href="/docs#api"]')).toBeNull()
  })

  it('shows the live emote and mover tickers', async () => {
    renderLanding()
    await screen.findByRole('heading', { name: /actually reacted to/i })
    expect(screen.getByText(/trending emotes/i)).toBeTruthy()
    expect(screen.getByText(/trending channels/i)).toBeTruthy()
  })

  it('says who of the 20 is live from the one Hub read, and stops saying it 10 minutes later (S1, the review)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      renderLanding()
      // xQc is in the made-up Hub answer and in the 20
      await screen.findByRole('link', { name: /^xQc\s*, live now/ })
      await act(async () => { vi.advanceTimersByTime(9 * 60_000) })
      expect(screen.queryByRole('link', { name: /, live now/ })).toBeTruthy()
      await act(async () => { vi.advanceTimersByTime(60_000 + 1000) })
      expect(screen.queryByRole('link', { name: /, live now/ })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('reads the clock again when the tab comes back, so a sleeping laptop never wakes to a stale live mark (round 2, 29 Nov)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      renderLanding()
      await screen.findByRole('link', { name: /^xQc\s*, live now/ })
      // the clock jumps 11 minutes with no timer run, as after a sleep; only coming back to the tab can notice
      vi.setSystemTime(Date.now() + 11 * 60_000)
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
      expect(screen.queryByRole('link', { name: /, live now/ })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('landing hero on a phone (P1, 11-02)', () => {
  it('marks Open the Hub for the phone style and says the extension is for desktop', async () => {
    renderLanding()
    await screen.findByRole('heading', { name: /actually reacted to/i })
    const hub = screen.getAllByRole('link', { name: /open the hub/i }).find((a) => a.closest('.sl-hero__actions'))!
    expect(hub.className).toContain('sl-hero__hub')
    // the outline style stays for wider screens
    expect(hub.className).toContain('sc-btn--outline')
    const desk = document.querySelector('.sl-stage > p.sl-hero__desk')!
    expect(desk.textContent).toBe('Desktop extension for Chrome, Edge and Firefox')
    expect(desk.previousElementSibling?.classList.contains('sl-hero__actions')).toBe(true)
  })

  it('hides the install button and fills Open the Hub only below 720 px', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/ui/components/landing/landing.css'), 'utf8')
    expect(css).toMatch(/@media \(max-width: 719px\) \{\s*\.sl-hero__actions \[data-cta="chrome-install-hero"\] \{ display: none; \}\s*\.sl-hero__actions \.sc-btn\.sl-hero__hub \{[^}]*background: hsl\(var\(--sc-primary\)\);/)
  })

  it('starts the swipeable Try row at its first name on phones, on both home pages', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/ui/components/landing/landing.css'), 'utf8')
    expect(css).toMatch(/\n\.sl-try \{[^}]*justify-content: center;/)
    expect(css).toMatch(/@media \(max-width: 719px\) \{[^@]*\n {2}\.sl-try \{[^}]*justify-content: flex-start;[^}]*overflow-x: auto;/)
    // a centred row that scrolls puts its first names past the left edge, where no swipe reaches them
    const replay = readFileSync(resolve(process.cwd(), 'src/ui/components/landing/replay/replay.css'), 'utf8')
    expect(replay).not.toMatch(/\.sl-try[^{}]*\{[^}]*justify-content/)
  })
})
