import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from './helpers/portalMockedTest'

/**
 * /changelog in a real browser (board site-pages-30nov, Changelog ★A, 30 Nov):
 * a timeline with the version and date in a sticky margin, every change open,
 * and the latest release's known limitations said once at the top. Read from
 * the notes on disk, so marking a version released changes no test.
 */

interface Release {
  version: string
  status: string
  preview?: string[]
  new?: string[]
  changed?: string[]
  improved?: string[]
  fixed?: string[]
  knownIssues?: string[]
}

const notes = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../src/shared/release-notes.json'), 'utf8')) as { releases: Release[] }
const released = notes.releases.filter((release) => release.status === 'released')
const latest = released[0]
const GROUPS = ['new', 'changed', 'improved', 'fixed'] as const

async function openChangelog(page: Page) {
  const origin = new URL(test.info().project.use.baseURL ?? 'http://127.0.0.1:4173').origin
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/v1/')) return route.fulfill({ status: 503, json: { error: 'unavailable' } })
    return url.origin === origin ? route.continue() : route.abort('blockedbyclient')
  })
  await page.goto('/changelog')
  await expect(page.getByTestId('changelog-page')).toBeVisible()
  // The served page is on screen first; wait until React's own copy has replaced it, so no step holds a removed node.
  await page.waitForFunction(() => Object.keys(document.querySelector('[data-testid="changelog-page"]') ?? {}).some((key) => key.startsWith('__react')))
}

test('says what is still true once, then the latest release first', async ({ page }) => {
  await openChangelog(page)
  await expect(page.getByText('What changed in each version of the StreamPulse extension.')).toBeVisible()
  const first = await page.getByTestId('changelog-page').evaluate((root) => root.querySelector('article')?.id)
  expect(first).toBe(`v${latest.version}`)
  if (latest.knownIssues?.length) {
    const still = page.getByTestId('changelog-still-true')
    await expect(still.getByRole('heading', { level: 2 })).toHaveText(`Still true in v${latest.version}`)
    await expect(still.locator('li')).toHaveText(latest.knownIssues)
  }
  await expect(page.locator(`[id="v${latest.version}"] .changelog-release__latest`)).toHaveText('Latest')
})

test('every group is open, under its own heading', async ({ page }) => {
  await openChangelog(page)
  for (const release of released) {
    const section = page.locator(`[id="v${release.version}"]`)
    const filled = GROUPS.filter((key) => (release[key]?.length ?? 0) > 0)
    await expect(section.locator('.changelog-group')).toHaveCount(filled.length)
    for (const key of filled) {
      const group = section.locator(`[data-category="${key}"]`)
      await expect(group.locator('li')).toHaveCount(release[key]!.length)
      await expect(group.locator('li').first()).toBeVisible()
    }
  }
})

test('the version and date stay in view beside a long release', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openChangelog(page)
  const release = page.locator(`[id="v${latest.version}"]`)
  const when = release.locator('.changelog-release__when')
  // Scroll the release's last line into view: its margin label is still on screen if the release is tall enough.
  await release.locator('.changelog-release__body > :last-child').scrollIntoViewIfNeeded()
  const { top, tall } = await release.evaluate((node) => ({
    top: node.querySelector('.changelog-release__when')!.getBoundingClientRect().top,
    tall: node.getBoundingClientRect().height > window.innerHeight,
  }))
  if (tall) expect(top).toBeGreaterThanOrEqual(56)
  await expect(when).toBeVisible()
})

test('fits a 390px phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openChangelog(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  // On a phone the version sits under the title.
  const release = page.locator(`[id="v${latest.version}"]`)
  const [title, when] = await Promise.all([
    release.locator('h2').boundingBox(),
    release.locator('.changelog-release__when').boundingBox(),
  ])
  expect(when!.y).toBeGreaterThan(title!.y)
})
