import { test, expect, type Page } from '@playwright/test'

const apiOrigin = process.env.DISCOVERY_DATABASE_API_ORIGIN!
const month = '2026-08'
const entry = `/analytics/moments?collection=history&month=${month}`

async function connectDatabase(page: Page) {
  await page.routeWebSocket(/.*/, socket => socket.close())
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    // Synthetic identities must never trigger real creator/media lookups.
    if (url.hostname === '127.0.0.1') return route.continue()
    return route.abort()
  })
  await page.route('**/v1/**', async route => {
    const source = new URL(route.request().url())
    if (source.pathname === '/v1/public/discovery' || source.pathname.startsWith('/v1/public/discovery/')) {
      expect(route.request().method()).toBe('GET')
      // Real HTTP handler → isolated PostgreSQL. No synthetic catalogue response
      // or precomputed moment list is supplied by this browser test.
      const response = await page.request.get(`${apiOrigin}${source.pathname}${source.search}`)
      return route.fulfill({ response })
    }
    return route.fulfill({ status: 503, json: { error: 'synthetic_fixture_has_no_media_or_account' } })
  })
}

test.beforeEach(async ({ page }) => { await connectDatabase(page) })

const alpha = '2026-08-03'
const beta = '2026-08-04'
const cards = (page: Page, day: string) => page.locator(`section[data-mark="${day}"] .mr-card[data-key]`)
const detail = (page: Page) => page.getByRole('dialog', { name: /^Moment: / })

test('stored category identity reaches the archive and survives creator navigation', async ({ page, request }) => {
  const response = await request.get(`${apiOrigin}/v1/public/discovery?month=${month}&login=fixturealpha&limit=100`)
  const rows = (await response.json()).items.filter((item: { category: string }) => item.category === 'Minecraft')
  expect(rows.length).toBeGreaterThan(0)
  for (const row of rows) {
    expect(row.categoryId).toBe('27471')
    expect(row.boxArtUrl).toBe('https://static-cdn.jtvnw.net/ttv-boxart/27471-210x280.jpg')
  }
  await page.goto(`${entry}&day=${alpha}&creator=fixturealpha`)
  await expect(cards(page, alpha)).toHaveCount(3)
  await expect(cards(page, alpha).first()).toContainText('Minecraft')
  await expect(cards(page, beta)).toHaveCount(0)
  await page.getByRole('button', { name: /Show every channel/ }).click()
  await expect(page).not.toHaveURL(/creator=fixturealpha/)
  await expect(cards(page, alpha).first()).toContainText('Minecraft')
})

test('only an archived video reference offers a replay link, without embedding playback', async ({ page, request }) => {
  const response = await request.get(`${apiOrigin}/v1/public/discovery?month=${month}&login=fixturealpha`)
  expect((await response.json()).items[0].archiveArtwork.kind).toBe('archive_thumbnail')
  await page.goto(`${entry}&day=${alpha}`)
  await cards(page, alpha).first().click()
  await expect(detail(page).getByRole('button', { name: 'Close', exact: true })).toBeVisible()
  await expect(detail(page).locator('iframe,video')).toHaveCount(0)
  const ranked = await request.get(`${apiOrigin}/v1/public/discovery/ranked?from=${alpha}&to=${beta}&limit=20&sort=volume`)
  const { items } = await ranked.json()
  const selected = items.find((item: { id: string }) => item.id === new URL(page.url()).searchParams.get('pick'))
  expect(selected.vodId).toMatch(/^\d+$/)
  const href = await detail(page).getByRole('link', { name: /^Watch the lead-up/ }).getAttribute('href')
  expect(new URL(href!).pathname).toBe(`/videos/${selected.vodId}`)
})

test('stored results paginate without duplicates and the archive ranks three per stream', async ({ page, request }) => {
  const url = new URL('/v1/public/discovery', apiOrigin)
  url.search = `month=${month}&limit=50`
  const identities = new Set<string>()
  for (let i = 0; i < 4; i++) {
    const response = await request.get(url.href)
    expect(response.ok()).toBe(true)
    const data = await response.json()
    for (const row of data.items) {
      expect(identities.has(row.id)).toBe(false)
      identities.add(row.id)
    }
    if (!data.nextCursor) break
    url.searchParams.set('cursor', data.nextCursor)
  }
  expect(identities.size).toBe(120)
  await page.goto(`${entry}&day=${beta}`)
  await expect(cards(page, beta)).toHaveCount(3)
  await expect(cards(page, alpha)).toHaveCount(3)
  const keys = await page.locator('section[data-mark^="2026-08"] .mr-card[data-key]').evaluateAll(rows => rows.map(row => row.getAttribute('data-key')))
  expect(new Set(keys).size).toBe(6)
})

test('day and creator scope preserve exact selection and Back', async ({ page }) => {
  await page.goto(`${entry}&day=${beta}&creator=fixturebeta`)
  const first = cards(page, beta).first()
  await expect(first).toContainText('Fixture Beta')
  await first.click()
  await expect(page).toHaveURL(/pick=dm_/)
  const id = new URL(page.url()).searchParams.get('pick')!
  await expect(detail(page).locator('article')).toHaveAttribute('data-key', await first.getAttribute('data-key') ?? '')
  expect(id).toMatch(/^dm_[0-9a-f]+$/)
  await expect(detail(page)).toContainText('No video link for this moment')
  await expect(detail(page).getByRole('link', { name: /^Watch/ })).toHaveCount(0)
  await page.goBack()
  await expect(detail(page)).toBeHidden()
  await expect(page).toHaveURL(/creator=fixturebeta/)
  await expect(first).toBeFocused()
})

test('a measured quiet day stays distinct from a missing day', async ({ page }) => {
  await page.goto(`${entry}&day=${alpha}`)
  await expect(page.locator('[data-mark="2026-08-06"]')).toContainText('no moments')
  await expect(page.locator('[data-mark="2026-08-05"]')).toContainText('not recorded')
})

test('calendar reads stored counts and jumps to the selected day', async ({ page }) => {
  await page.goto(`${entry}&day=${alpha}`)
  await expect(cards(page, alpha)).toHaveCount(3)
  await page.getByRole('button', { name: 'Pick a day' }).click()
  const picker = page.getByRole('dialog', { name: 'Pick a day' })
  const target = picker.locator(`[data-day="${beta}"]`)
  await expect(target).toHaveAccessibleName(/3 moments.*Fixture Beta/)
  await target.click()
  await expect(picker).toBeHidden()
  await expect(cards(page, beta).first()).toBeInViewport()
})

for (const width of [390, 768, 1440]) {
  test(`database-backed day and selected moment at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 960 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(`${entry}&day=${alpha}`)
    const first = cards(page, alpha).first()
    await expect(first).toContainText('FixtureReaction')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await first.click()
    await expect(detail(page)).toContainText('Minecraft')
    await expect(detail(page)).toContainText('4,000')
    await expect(detail(page).locator('figure').first()).toBeVisible()
    await page.screenshot({ path: info.outputPath(`stored-detail-${width}.png`) })
    if (width === 1440) await page.evaluate(() => { document.documentElement.style.zoom = '2' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await detail(page).getByRole('button', { name: 'Close', exact: true }).click()
    await expect(detail(page)).toBeHidden()
    await expect(first).toBeFocused()
  })
}
