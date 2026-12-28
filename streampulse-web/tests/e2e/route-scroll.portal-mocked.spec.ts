import { expect, test, type Page } from './helpers/portalMockedTest'

import { appPage } from './helpers/appPage'
import { installHubUxMock } from './helpers/hubUxMock'
// The notes the page is built from; the extension's release step marks versions released.
import releaseNotes from '../../../src/shared/release-notes.json' with { type: 'json' }

/**
 * Route-change scroll, cold-load fragments and the extension's release-notes
 * destination (OP1-FUN-008/001/003).
 */

// Registered first, so the specific mocks installed later take precedence.
async function guardNetwork(page: Page, baseURL: string | undefined) {
  const origin = new URL(baseURL ?? 'http://127.0.0.1:4173').origin
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/v1/')) {
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'unavailable' }) })
    }
    if (url.origin === origin) return route.continue()
    return route.abort('blockedbyclient')
  })
}

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY))
const topOf = (page: Page, selector: string) =>
  page.locator(selector).evaluate((element) => Math.round(element.getBoundingClientRect().top))

/**
 * A followed #link landed: its section is at the top under the sticky top
 * navigation, or the page is scrolled as far as it goes (a section near the end
 * of the page, like the hub's Channels, cannot reach the top). The scroll
 * offset snaps to whole pixels, so below a fractional-height row the section
 * can sit a fraction of a pixel above 0 and still have landed.
 */
const landedOn = (page: Page, selector: string) =>
  page.locator(selector).evaluate((element) => {
    const top = element.getBoundingClientRect().top
    const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
    return top > -1 && (top <= 100 || atEnd)
  })

async function scrollToBottom(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect.poll(() => scrollY(page)).toBeGreaterThan(200)
}

/**
 * The reader wheels back up to the top of the page. The pointer may rest over
 * the hub chart, whose plot zooms on a plain wheel while Scroll zoom is on (the
 * default since 2026-10-09), so these page-scroll tests turn it off.
 */
async function wheelToTop(page: Page) {
  await page.mouse.move(195, 400)
  await page.mouse.wheel(0, -30_000)
  await expect.poll(() => scrollY(page)).toBe(0)
}

// Chromium identifies history entries through the Navigation API; other browsers may not.
const ENTRY_IDENTITY = [
  { name: 'with the Navigation API', hidden: false },
  { name: 'without the Navigation API', hidden: true },
] as const

/** These tests scroll the page with the wheel, never the chart (see wheelToTop). */
async function chartScrollZoomOff(page: Page) {
  await page.addInitScript(() => {
    try { window.localStorage.setItem('sp.chart.scrollZoom.v1', 'off') } catch { /* storage blocked */ }
  })
}

async function useEntryIdentity(page: Page, hidden: boolean) {
  if (hidden) {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'navigation', { configurable: true, value: undefined })
    })
  }
}

async function expectEntryIdentity(page: Page, hidden: boolean) {
  expect(await page.evaluate(() => typeof (window as { navigation?: { currentEntry?: { id?: unknown } } }).navigation?.currentEntry?.id))
    .toBe(hidden ? 'undefined' : 'string')
}

test.beforeEach(async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await guardNetwork(page, baseURL)
})

test.describe('in-app navigation scroll', () => {
  test('a footer link opens the next page at the top; Back keeps the browser restoration', async ({ page }) => {
    await page.goto('/help')
    await scrollToBottom(page)
    await page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'Privacy', exact: true }).click()
    await expect(page).toHaveURL(/\/privacy$/)
    await expect.poll(() => scrollY(page)).toBe(0)
    expect(await topOf(page, 'h1')).toBeGreaterThanOrEqual(0)

    await page.goBack()
    await expect(page).toHaveURL(/\/help$/)
    await expect.poll(() => scrollY(page)).toBeGreaterThan(0)
  })

  test('a pushed /help#install link lands on its section below the sticky header', async ({ page }) => {
    await page.goto('/guides/find-twitch-moments')
    await scrollToBottom(page)
    await page.getByRole('link', { name: 'Installation guide' }).click()
    await expect(page).toHaveURL(/\/help#install$/)
    // .app-shell section[id] carries scroll-margin-top: 6rem (96 px).
    await expect.poll(() => topOf(page, '#install')).toBeLessThanOrEqual(100)
    expect(await topOf(page, '#install')).toBeGreaterThanOrEqual(90)
  })

  test('Back to /help#api leaves the Developer reference the reader closed closed', async ({ page }) => {
    await page.goto('/help#api')
    const details = page.locator('details:has(#api)')
    await expect(details).toHaveAttribute('open', '')
    await details.locator('summary').click()
    await expect(details).not.toHaveAttribute('open', '')
    await scrollToBottom(page)
    await page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'Privacy', exact: true }).click()
    await expect(page).toHaveURL(/\/privacy$/)
    // The reader is on Privacy: Help is gone, so Back renders it afresh with the reference closed.
    await expect(page.getByTestId('help-page')).toHaveCount(0)

    await page.goBack()
    await expect(page).toHaveURL(/\/help#api$/)
    await expect(page.getByTestId('help-page')).toBeVisible()
    await page.waitForTimeout(1_200)
    await expect(details).not.toHaveAttribute('open', '')
  })

  // Old /docs links open a section of Help. Production answers /docs/api with an edge 301
  // straight to /help#api; without the edge (this preview, or a /docs#api link) the app moves it there.
  for (const path of ['/docs/api', '/docs#api']) {
    test(`the in-app ${path} redirect opens the collapsed #api section on Help`, async ({ page }) => {
      await page.goto(path)
      await expect(page).toHaveURL(/\/help#api$/)
      await expect(page.locator('details:has(#api)')).toHaveAttribute('open', '')
      await expect(page.locator('#api')).toBeInViewport()
      // The card's title lands below the 56px sticky header, not under it (audit PUBLIC-08).
      await expect.poll(() => topOf(page, 'details:has(#api) > summary')).toBeGreaterThanOrEqual(56)
    })
  }

  test('an old /support#billing-email link lands on that section of Help', async ({ page }) => {
    await page.goto('/support#billing-email')
    await expect(page).toHaveURL(/\/help#billing-email$/)
    await expect.poll(() => topOf(page, '#billing-email')).toBeLessThanOrEqual(100)
    expect(await topOf(page, '#billing-email')).toBeGreaterThanOrEqual(90)
  })

  // On the live site Pages 301s /support to /help?from=support and the browser keeps the anchor.
  test('the edge redirect for /support#billing-email lands on that section of Help', async ({ page }) => {
    await page.goto('/help?from=support#billing-email')
    await expect(page).toHaveURL(/\/help#billing-email$/)
    await expect.poll(() => topOf(page, '#billing-email')).toBeLessThanOrEqual(100)
    expect(await topOf(page, '#billing-email')).toBeGreaterThanOrEqual(90)
  })

  test('the edge redirect for /support opens Help at Fix problems', async ({ page }) => {
    await page.goto('/help?from=support')
    await expect(page).toHaveURL(/\/help#fix$/)
    await expect.poll(() => topOf(page, '#fix')).toBeLessThanOrEqual(100)
    expect(await topOf(page, '#fix')).toBeGreaterThanOrEqual(90)
  })

  test('an old /docs link opens Help at Install', async ({ page }) => {
    await page.goto('/docs')
    await expect(page).toHaveURL(/\/help#install$/)
    await expect(page.getByTestId('help-page')).toBeVisible()
  })
})

for (const identity of ENTRY_IDENTITY) {
  test.describe(`a native #link followed again lands again (${identity.name})`, () => {
    test.beforeEach(async ({ page }) => {
      await chartScrollZoomOff(page)
      await useEntryIdentity(page, identity.hidden)
    })

    test('Help table of contents: Install, Fix problems, then Install again', async ({ page }) => {
      await page.goto('/help')
      await expectEntryIdentity(page, identity.hidden)
      const toc = page.getByRole('navigation', { name: 'On this page' })
      await toc.getByRole('link', { name: 'Install' }).click()
      await expect(page).toHaveURL(/\/help#install$/)
      await expect.poll(() => topOf(page, '#install')).toBeLessThanOrEqual(100)
      await wheelToTop(page)
      await toc.getByRole('link', { name: 'Fix problems' }).click()
      await expect(page).toHaveURL(/\/help#fix$/)
      await wheelToTop(page)

      await toc.getByRole('link', { name: 'Install' }).click()
      await expect(page).toHaveURL(/\/help#install$/)
      // Past the settle window: nothing pulls the section away from its 96 px margin.
      await page.waitForTimeout(1_500)
      expect(await topOf(page, '#install')).toBeGreaterThanOrEqual(90)
      expect(await topOf(page, '#install')).toBeLessThanOrEqual(100)
    })
  })
}

test.describe('a Home #demo link while the fonts are still loading', () => {
  for (const width of [390, 1440]) {
    /** Lands on /#demo with every web font held back; `arrive` lets them in. */
    async function landWithSlowFonts(page: Page) {
      let arrive = () => {}
      const fonts = new Promise<void>((resolve) => { arrive = resolve })
      await page.route('**/*.woff2', async (route) => { await fonts; await route.fallback() })
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/#demo', { waitUntil: 'domcontentloaded' })
      await expect(page.locator('#root[data-prerendered]')).toHaveCount(0)
      await expect.poll(() => landedOn(page, '#demo')).toBe(true)
      // Past the first second, when only the held fonts keep the landing alive.
      await page.waitForTimeout(1_300)
      expect(await page.evaluate(() => document.fonts.status)).toBe('loading')
      return {
        async fontsArrive() {
          arrive()
          await page.evaluate(() => document.fonts.ready)
          await page.waitForTimeout(400)
        },
      }
    }

    for (const [name, move] of [
      ['the wheel', async (page: Page) => { await page.mouse.move(170, 240); await page.mouse.wheel(0, 335) }],
      ['Page Down', (page: Page) => page.keyboard.press('PageDown')],
    ] as const) {
      test(`leaves a reader who moved on with ${name} where they are, ${width} px`, async ({ page }) => {
        const landing = await landWithSlowFonts(page)
        const before = await topOf(page, '#demo')
        await move(page)
        await expect.poll(() => topOf(page, '#demo')).toBeLessThan(before - 100)
        await page.waitForTimeout(300)
        const reading = await topOf(page, '#demo')
        await landing.fontsArrive()
        // The section stays where the reader put it. The old jump brought it back to the top of the window.
        expect(Math.abs((await topOf(page, '#demo')) - reading)).toBeLessThan(60)
      })
    }

    test(`keeps the section in place for a reader who stays, ${width} px`, async ({ page }) => {
      const landing = await landWithSlowFonts(page)
      await landing.fontsArrive()
      expect(await landedOn(page, '#demo')).toBe(true)
    })
  }
})

test.describe('cold-load fragments on analytics routes', () => {
  for (const path of ['/analytics#channels', '/analytics?window=7d#channels', '/analytics#emotes']) {
    test(`${path} lands on its section once the hub has rendered`, async ({ page }) => {
      await installHubUxMock(page)
      await page.goto(path)
      const id = path.split('#')[1]
      await expect(page.locator(`#${id}`)).toBeVisible()
      await expect.poll(() => scrollY(page)).toBeGreaterThan(300)
      await expect.poll(() => landedOn(page, `#${id}`)).toBe(true)
    })
  }

  for (const [snapshot, identity] of [
    ['a cached hub snapshot', ENTRY_IDENTITY[0]],
    ['no cached hub snapshot', ENTRY_IDENTITY[0]],
    ['a cached hub snapshot', ENTRY_IDENTITY[1]],
  ] as const) {
    const named = identity.hidden ? ` (${identity.name})` : ''
    test(`Back from a channel returns to #channels with ${snapshot}${named}`, async ({ page }) => {
      await useEntryIdentity(page, identity.hidden)
      await installHubUxMock(page)
      await page.goto('/analytics#channels')
      await expectEntryIdentity(page, identity.hidden)
      await expect.poll(() => landedOn(page, '#channels')).toBe(true)
      await page.waitForTimeout(1_500)
      const left = await topOf(page, '#channels')
      expect(left).toBeGreaterThanOrEqual(0)

      await page.locator('#channels a[href^="/analytics/"]').first().click()
      await expect(page).toHaveURL(/\/analytics\/[a-z0-9_]+$/)
      // The channel page has replaced the hub (its route chunk loads first).
      await expect(page.locator('#channels')).toHaveCount(0)
      await expect.poll(() => scrollY(page)).toBe(0)
      if (snapshot === 'no cached hub snapshot') {
        await page.evaluate(() => {
          for (const key of Object.keys(localStorage)) if (key.startsWith('sp:publicHub')) localStorage.removeItem(key)
        })
        // Back first renders the loading skeleton, which clamps the browser's restored offset.
        await page.route(/\/v1\/public\/hub(\?.*)?$/, async (route) => {
          await new Promise((resolve) => setTimeout(resolve, 1_000))
          await route.fallback()
        })
      }
      await page.goBack()
      await expect(page).toHaveURL(/\/analytics#channels$/)
      // Back to the place the reader left, once the hub has rendered (the hold waits out the skeleton).
      await expect.poll(async () => Math.abs((await topOf(page, '#channels')) - left), { timeout: 10_000 }).toBeLessThanOrEqual(16)
      // Still there once the refreshed hub has replaced the snapshot or skeleton.
      await page.waitForTimeout(1_500)
      expect(Math.abs((await topOf(page, '#channels')) - left)).toBeLessThanOrEqual(16)
    })
  }
})

test.describe('Back to the Moments list', () => {
  // The Moments page remembers the reader's place per history entry; a pushed
  // page opening at the top must not overwrite that place before it is saved.
  // Loaded cards only: the loading placeholders share .moments-result (data-placeholder).
  const loadedRow = '.moments-result:not([data-placeholder])'
  /**
   * The page places each arrival (the top, or a remembered place) one animation
   * frame after it mounts, and the placeholders are already in the DOM then. A
   * frame asked for once the cards have loaded runs after that one, so the
   * reader's scroll that follows is theirs to keep.
   */
  const arrived = (page: Page) => page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
  const ways = [
    { name: 'the Menu Help link', leave: async (page: Page) => {
      await page.getByRole('button', { name: 'Menu', exact: true }).click()
      await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Help', exact: true }).click()
    } },
    { name: 'a footer link', leave: (page: Page) => page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'Privacy', exact: true }).click() },
  ] as const
  for (const { name, leave } of ways) {
    test(`returns the reader to their place in Latest after following ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 640 })
      // Latest leaves out a stream's first 5 minutes, so these rows sit later in their streams.
      await installHubUxMock(page, { momentOffsets: [1200, 1440] })
      await page.goto('/analytics/moments?view=recent')
      await expect(page.locator(loadedRow).first()).toBeVisible()
      await arrived(page)
      await scrollToBottom(page)
      // The nonsticky phone menu is reached by wheeling back to the bar. Back
      // restores that actual departure point; the footer case still leaves at the bottom.
      if (name === 'the Menu Help link') await wheelToTop(page)
      const left = await scrollY(page)

      await leave(page)
      await expect(page).not.toHaveURL(/\/analytics\/moments/)
      await expect.poll(() => scrollY(page)).toBe(0)

      await page.goBack()
      await expect(page).toHaveURL(/\/analytics\/moments\?view=recent$/)
      await expect(page.locator(loadedRow).first()).toBeVisible()
      await expect.poll(async () => Math.abs((await scrollY(page)) - left)).toBeLessThanOrEqual(2)
      // Still there once the page's own restore and any late rows have settled.
      await page.waitForTimeout(500)
      expect(Math.abs((await scrollY(page)) - left)).toBeLessThanOrEqual(2)
    })
  }
})

test('the extension "Release details" destination is a prerendered release-notes page', async ({ page }) => {
  const response = await page.goto('/changelog')
  expect(response?.status()).toBe(200)
  // The document itself carries the page, as Cloudflare Pages serves it on a cold load.
  expect(await response?.text()).toContain('data-testid="changelog-page"')
  await expect(page).toHaveTitle('Changelog — StreamPulse')
  await expect(page.getByRole('heading', { level: 1, name: 'Changelog' })).toBeVisible()
  // Released versions only: the page starts with the latest release and never shows an
  // "In development" placeholder for the version being built.
  const { releases } = releaseNotes as { releases: Array<{ version: string; status: string }> }
  const latestReleased = releases.find((release) => release.status === 'released')
  expect(latestReleased).toBeTruthy()
  // The first release on the page is the latest one, marked Latest (board site-pages-30nov, Changelog ★A).
  const firstRelease = page.getByTestId('changelog-page').locator('article').first()
  await expect(firstRelease).toBeVisible()
  await expect(firstRelease).toHaveAttribute('id', `v${latestReleased!.version}`)
  await expect(firstRelease.locator('.changelog-release__when')).toContainText(`v${latestReleased!.version}`)
  await expect(firstRelease.locator('.changelog-release__when')).toContainText('Latest')
  await expect(page.getByText(/In development/)).toHaveCount(0)
  await expect(page.getByText(/· Preview/)).toHaveCount(0)
  await expect(page.getByTestId('not-found')).toHaveCount(0)
})

/**
 * Skip to content moves past the bar at the top without putting the page's own
 * heading under it. The bar is sticky, so a target at the very top of the page
 * needs its scroll offset.
 */
for (const [width, height] of [[390, 844], [1440, 900]] as const) {
  for (const path of ['/guides/find-twitch-moments', '/analytics/moments', '/privacy']) {
    test(`Skip to content leaves the heading of ${path} in view under the bar at ${width}px`, async ({ page, baseURL }) => {
      await guardNetwork(page, baseURL)
      await page.setViewportSize({ width, height })
      await page.goto(path)
      await appPage(page)
      const heading = page.getByRole('heading', { level: 1 }).first()
      await expect(heading).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      await page.keyboard.press('Tab')
      const skip = page.getByRole('link', { name: 'Skip to main content' })
      await expect(skip).toBeFocused()
      const target = (await skip.getAttribute('href'))!
      expect(target).toMatch(/^#[\w-]+$/)
      await page.keyboard.press('Enter')
      await expect(page.locator(target)).toBeFocused()
      // The heading starts below the bar's lower edge, or below the screen's top where the bar has scrolled away.
      await expect.poll(async () => {
        const bar = (await page.locator('header.site-header').boundingBox())!
        const title = (await heading.boundingBox())!
        return Math.max(0, bar.y + bar.height) - title.y
      }).toBeLessThanOrEqual(0.5)
      await expect(heading).toBeInViewport({ ratio: 1 })
    })
  }
}
