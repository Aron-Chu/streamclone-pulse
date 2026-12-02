import { expect, test, type Page } from './helpers/portalMockedTest'

const DAY = 86_400_000
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** Certified, empty ranked collections for any creator; every other API read gets an empty body. */
async function installRankedCollections(page: Page, options: { creatorAvailabilityDelayMs?: number; withRows?: boolean } = {}) {
  const today = utcDay(Date.now())
  const todayMs = Date.parse(today)
  const firstDay = utcDay(todayMs - 30 * DAY)
  const asOf = new Date().toISOString()
  const availability: string[] = []
  const ranked: string[] = []
  await page.route('**/v1/**', async (route) => {
    const url = new URL(route.request().url())
    const login = url.searchParams.get('login') || ''
    if (url.pathname === '/v1/public/discovery/ranked/availability') {
      availability.push(login)
      if (login && options.creatorAvailabilityDelayMs) await new Promise((resolve) => setTimeout(resolve, options.creatorAvailabilityDelayMs))
      return route.fulfill({ json: { schemaVersion: 1, state: 'ready', scope: 'indexed_completed_public_irc_streams',
        login, asOf, serverToday: today, certifiedFrom: firstDay, certifiedThroughExclusive: today, verifiedAt: asOf, certificateGeneration: 1,
        days: Array.from({ length: 30 }, (_, i) => options.withRows && i === 29
          ? { day: utcDay(todayMs - DAY), state: 'measured', coverage: 'partial', streams: 1, measuredStreamMinutes: 60, chatMessages: 300, emoteUses: 45, detections: 2 }
          : { day: utcDay(todayMs - 30 * DAY + i * DAY), state: 'no_measurement', coverage: 'none',
            streams: 0, measuredStreamMinutes: 0, chatMessages: null, emoteUses: null, detections: null }) } }).catch(() => {})
    }
    if (url.pathname === '/v1/public/discovery/ranked') {
      ranked.push(login)
      const at = Date.parse(utcDay(todayMs - DAY) + 'T10:00:00Z')
      const items = options.withRows ? ['alpha', 'beta'].map((name, index) => ({ id: `dm_${(index + 1).toString(16).padStart(32, '0')}`,
        login: login || 'globalfixture', displayName: `${login || 'Global'} ${name}`, streamId: '910001', offsetSeconds: 60 + index * 60, at: at + index * 60_000,
        label: 'Measured chat spike', category: 'Games', categorySource: 'measured_segment', chatPerMin: 200 - index * 100, emotesPerMin: 45,
        source: 'stored_irc', revision: 1, rank: index + 1, score: 200 - index * 100, rankingVersion: 'volume-observed-irc-v1',
        scoreExplanation: 'Observed IRC chat/min', categoryMissing: false })) : []
      return route.fulfill({ json: { schemaVersion: 1, state: 'ready', scope: 'indexed_completed_public_irc_streams',
        from: url.searchParams.get('from'), to: url.searchParams.get('to'), login, category: null, categoryMissing: false, sort: 'volume', asOf,
        rankingVersion: 'volume-observed-irc-v1', items, nextCursor: null,
        facets: items.length ? [{ category: 'Games', categoryMissing: false, count: items.length, artwork: null }] : [],
        coverage: { state: items.length ? 'partial' : 'none', scope: 'time_and_creator_completed_broadcasts_only', indexedStreams: items.length ? 1 : 0, measuredMinutes: items.length ? 60 : 0 },
        eligibility: { scope: 'time_creator_category_before_pagination', totalDetections: items.length, rankedDetections: items.length, excludedDetections: 0 },
        freshness: 'ready', indexedRetentionStart: firstDay, indexedRetentionAttestedAt: asOf,
        certifiedThroughExclusive: today, certificateGeneration: 1, projectionUpdatedAt: null, dataThrough: null } }).catch(() => {})
    }
    return route.fulfill({ json: {} }).catch(() => {})
  })
  return { availability, ranked }
}

/** Scroll the page down until the field sits `top` px below the viewport top (or as far as the page allows). */
async function scrollFieldTo(page: Page, label: string, top: number) {
  const scrollY = await page.getByLabel(label).evaluate((field, offset) => {
    window.scrollTo(0, Math.max(0, window.scrollY + field.getBoundingClientRect().top - offset))
    return window.scrollY
  }, top)
  expect(scrollY).toBeGreaterThan(0)
  return scrollY
}

test('Explore creator login applies once after typing, replaces the history entry and keeps the reading position', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { ranked } = await installRankedCollections(page)
  await page.goto('/analytics/moments?view=explore')
  await expect(page.getByText(/Snapshot:/)).toBeVisible()
  const historyLength = await page.evaluate(() => history.length)
  const input = page.getByLabel('Exact creator login')
  const scrollY = await scrollFieldTo(page, 'Exact creator login', 120)
  await input.click()
  await input.pressSequentially('creator', { delay: 80 })
  await expect(page).toHaveURL(/creator=creator/)
  await expect.poll(() => ranked.filter(Boolean)).toEqual(['creator'])
  expect(await page.evaluate(() => history.length)).toBe(historyLength)
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY)
  await expect(input).toBeInViewport()
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('creator')
})

// History's list (search, creator chip, scope switch) became the Day river on 28 Nov;
// its v1 notice and creator pill are covered by discovery-calendar and moments-global-history.
