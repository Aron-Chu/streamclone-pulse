import { test, expect, type Page } from '@playwright/test'
import { installMockApi } from './helpers/mockApi'

// The front page's demo (board extension-brainchat 11-22, ★ A1 cue): a silent 20-second video of the panel beside
// Twitch chat, with a Pause button.

const CUE = 'See the extension beside Twitch chat'

/** Nothing leaves the machine: the mock API answers what it knows, any other API call gets a 503, other sites are blocked. */
async function offline(page: Page, baseURL: string | undefined) {
  const app = new URL(baseURL ?? 'http://127.0.0.1:5173').origin
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/v1/')) return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
    if (url.origin !== app) return route.abort('blockedbyclient')
    return route.continue()
  })
  // Registered last, so its routes answer first.
  await installMockApi(page)
}

async function openHome(page: Page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 })
  // The page arrives prerendered and the app then draws it again in place, about a quarter second in. Wait for the
  // app's own heading (React marks its nodes), so no test holds a prerendered node that is about to be swapped out.
  await page.waitForFunction(() => {
    const heading = document.querySelector('#root h1')
    return heading != null && Object.keys(heading).some((key) => key.startsWith('__reactFiber'))
  }, null, { timeout: 15_000 })
}

async function scrollToDemo(page: Page) {
  await page.locator('#demo .sl-container > div:nth-child(2)').scrollIntoViewIfNeeded()
  await expect(page.locator('.sl-film__video')).toBeVisible({ timeout: 15_000 })
}

const film = (page: Page) => page.locator('.sl-film__video')
const time = (page: Page) => film(page).evaluate((video: HTMLVideoElement) => video.currentTime)
const paused = (page: Page) => film(page).evaluate((video: HTMLVideoElement) => video.paused)

async function assertNoPageOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
}

test.describe('landing demo beside Twitch chat', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await offline(page, baseURL)
  })

  test('the hero cue scrolls to the demo, focuses it and plays the video from the top', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await openHome(page)
    const cue = page.getByRole('link', { name: CUE })
    await expect(cue).toHaveAttribute('href', '#demo')
    await cue.click()
    await expect(page.locator('#demo')).toBeFocused()
    // The cue fades once the page has scrolled.
    await expect(cue).toHaveAttribute('data-gone', '')
    await expect(film(page)).toBeVisible({ timeout: 15_000 })
    await expect.poll(() => time(page), { timeout: 15_000 }).toBeGreaterThan(0.5)
    expect(await time(page)).toBeLessThan(15)
  })

  for (const width of [1440, 390]) {
    test(`the video fits its column, moves nothing as it loads, and pauses for good at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await openHome(page)
      const next = page.getByRole('heading', { name: 'Also in the works' })
      const top = () => next.evaluate((node) => node.getBoundingClientRect().top + scrollY)
      await page.evaluate(() => document.fonts.ready)
      const before = await top()
      await scrollToDemo(page)
      expect(Math.abs(await top() - before)).toBeLessThanOrEqual(2)
      const fit = await film(page).evaluate((video) => {
        const box = video.getBoundingClientRect()
        const column = video.closest('.sl-container')!
        const style = getComputedStyle(column)
        const outer = column.getBoundingClientRect()
        return { ratio: box.width / box.height, left: box.left - outer.left - parseFloat(style.paddingLeft), right: outer.right - parseFloat(style.paddingRight) - box.right }
      })
      expect(Math.abs(fit.ratio - 16 / 9)).toBeLessThan(0.01)
      expect(fit.left).toBeGreaterThanOrEqual(-1)
      expect(fit.right).toBeGreaterThanOrEqual(-1)
      await expect.poll(() => time(page), { timeout: 15_000 }).toBeGreaterThan(0.2)
      const src = await film(page).evaluate((video: HTMLVideoElement) => video.currentSrc)
      expect(src).toContain(width === 390 ? 'beside-chat-720' : 'beside-chat-1280')
      await page.getByRole('button', { name: 'Pause video' }).click()
      await expect(page.getByRole('button', { name: 'Play video' })).toBeVisible()
      await page.evaluate(() => scrollTo(0, 0))
      await scrollToDemo(page)
      await page.waitForTimeout(500)
      expect(await paused(page)).toBe(true)
      await assertNoPageOverflow(page)
    })
  }

  test('reduced motion shows the picture, downloads no video, and Play still works', async ({ page }) => {
    const videos: string[] = []
    page.on('request', (request) => { if (/beside-chat-.*\.(mp4|webm)/.test(request.url())) videos.push(request.url()) })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openHome(page)
    await page.getByRole('link', { name: CUE }).click()
    await expect(page.locator('#demo')).toBeFocused()
    await expect(film(page)).toBeVisible({ timeout: 15_000 })
    await page.waitForTimeout(1_500)
    expect(await paused(page)).toBe(true)
    expect(videos).toEqual([])
    await page.getByRole('button', { name: 'Play video' }).click()
    await expect.poll(() => time(page), { timeout: 15_000 }).toBeGreaterThan(0.2)
  })
})

test.describe('Also in the works, under the demo (board demos-1dec, ★ A)', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await offline(page, baseURL)
  })

  for (const width of [1440, 860, 390]) {
    test(`keeps the three interactive project demos usable at ${width}px`, async ({page}) => {
      await page.setViewportSize({width, height: 900})
      await page.emulateMedia({reducedMotion: 'reduce'})
      await openHome(page)
      const section = page.getByRole('region', {name:'Also in the works'})
      const picks = section.getByRole('navigation', {name:'Project demos'}).getByRole('button')
      await expect(picks).toHaveCount(3)
      await expect(picks.first()).toHaveAttribute('aria-pressed', 'true')
      await expect(section.getByRole('slider', {name:'In point'})).toBeVisible()
      const trim = section.getByRole('slider', {name:'In point'})
      await trim.press('ArrowUp')
      await expect(trim).toHaveAttribute('aria-valuenow','271')
      await trim.press('Home')
      await expect(trim).toHaveAttribute('aria-valuenow','225')
      await picks.nth(1).click()
      await expect(picks.nth(1)).toHaveAttribute('aria-pressed','true')
      await expect(section.locator('#result canvas')).toBeVisible()
      await section.getByText('Crop to fill',{exact:true}).click()
      const box = section.getByRole('slider', {name:'Crop position'})
      await box.press('Home')
      await expect(box).toHaveAttribute('aria-valuenow','0')
      await section.getByText('Whole picture',{exact:true}).click()
      await expect(box).toBeHidden()
      const seek = section.getByRole('slider', {name:'Sample playhead'})
      await seek.evaluate((node: HTMLInputElement) => {
        node.value = '4.25'
        node.dispatchEvent(new Event('input', {bubbles:true}))
      })
      await expect(seek).toHaveValue('4.25')
      await section.getByRole('button',{name:'Enlarge the result'}).click()
      await expect(section.getByRole('dialog')).toHaveAccessibleName('Sample result · Whole picture')
      await page.keyboard.press('Escape')
      await assertNoPageOverflow(page)
      await picks.nth(2).click()
      await expect(section.getByRole('link')).toHaveAttribute('href','/brainchat')
      await expect(section.locator('.sl-itw-bc__ans')).toBeVisible()
      await assertNoPageOverflow(page)
    })
  }
})
