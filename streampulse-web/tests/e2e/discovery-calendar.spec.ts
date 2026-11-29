import { expect, test, type Page } from '@playwright/test'

const DAY = 86_400_000
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

interface HistoryFixtureOptions {
  measured?: boolean
  detections?: number
  unavailable?: boolean
}

async function installRecentHistory(page: Page, options: HistoryFixtureOptions = {}) {
  const today = utcDay(Date.now())
  const todayMs = Date.parse(today)
  const firstDay = utcDay(todayMs - 30 * DAY)
  const eventDay = utcDay(todayMs - DAY)
  const asOf = new Date().toISOString()
  const measured = options.measured !== false
  const detections = measured ? options.detections ?? 2 : 0
  const requests: URL[] = []

  await page.route('**/v1/**', route => {
    const url = new URL(route.request().url())
    if (url.pathname === '/v1/public/discovery/ranked/availability') {
      if (options.unavailable) return route.fulfill({ status: 503, json: { error: 'discovery_unavailable' } })
      return route.fulfill({ json: { schemaVersion: 1, state: 'ready', scope: 'indexed_completed_public_irc_streams',
        login: url.searchParams.get('login') || '', asOf, serverToday: today,
        certifiedFrom: firstDay, certifiedThroughExclusive: today, verifiedAt: asOf, certificateGeneration: 1,
        days: Array.from({ length: 30 }, (_, i) => {
          const day = utcDay(todayMs - 30 * DAY + i * DAY)
          const isMeasured = measured && day === eventDay
          return { day, state: isMeasured ? 'measured' : 'no_measurement', coverage: isMeasured ? 'partial' : 'none',
            streams: isMeasured ? 1 : 0, measuredStreamMinutes: isMeasured ? 60 : 0,
            chatMessages: isMeasured ? 300 : null, emoteUses: isMeasured ? 45 : null,
            detections: isMeasured ? detections : null }
        }) } })
    }
    if (url.pathname === '/v1/public/discovery' || url.pathname === '/v1/public/discovery/activity')
      return route.fulfill({ status: 503, json: { error: 'legacy_calendar_forbidden_in_history' } })
    if (url.pathname === '/v1/public/discovery/ranked') {
      requests.push(url)
      if (options.unavailable) return route.fulfill({ status: 503, json: { error: 'discovery_unavailable' } })
      const from = url.searchParams.get('from')!
      const to = url.searchParams.get('to')!
      const login = url.searchParams.get('login') || ''
      const category = url.searchParams.get('category')
      const inRange = from <= eventDay && eventDay < to
      const count = inRange && category !== 'Other' ? detections : 0
      const items = Array.from({ length: count }, (_, i) => ({
        id: `dm_${(i + 1).toString(16).padStart(32, '0')}`,
        login: login || 'fixturealpha', displayName: login || 'Fixture Alpha', streamId: '910001',
        offsetSeconds: (i + 1) * 60, at: Date.parse(eventDay + 'T10:00:00Z') + i * DAY / 1440,
        label: 'Measured chat spike', category: 'Games', categorySource: 'measured_segment',
        chatPerMin: 200 - i * 100, emotesPerMin: 45, source: 'stored_irc', revision: 1,
        rank: i + 1, score: 200 - i * 100, rankingVersion: 'volume-observed-irc-v1',
        scoreExplanation: 'Observed IRC chat/min', categoryMissing: false,
      }))
      return route.fulfill({ json: {
        schemaVersion: 1, state: 'ready', scope: 'indexed_completed_public_irc_streams',
        from, to, login, category, categoryMissing: false, sort: 'volume', asOf,
        rankingVersion: 'volume-observed-irc-v1', items, nextCursor: null,
        facets: [
          { category: 'Games', categoryMissing: false, count, artwork: null },
          ...(category === 'Other' ? [{ category: 'Other', categoryMissing: false, count: 0, artwork: null }] : []),
        ],
        coverage: { state: measured && inRange ? 'partial' : 'none', scope: 'time_and_creator_completed_broadcasts_only',
          indexedStreams: measured && inRange ? 1 : 0, measuredMinutes: measured && inRange ? 60 : 0 },
        eligibility: { scope: 'time_creator_category_before_pagination', totalDetections: count,
          rankedDetections: count, excludedDetections: 0 },
        freshness: 'ready', indexedRetentionStart: firstDay, indexedRetentionAttestedAt: asOf,
        certifiedThroughExclusive: today, certificateGeneration: 1, projectionUpdatedAt: null, dataThrough: null,
      } })
    }
    return route.fulfill({ json: {} })
  })
  return { today, firstDay, eventDay, requests }
}

// History is the Day river now (Aron's pick A, 28 Nov): these old History addresses open it, and a
// server that can't list days says so instead of drawing a quiet archive.

test('a History outage says the dates could not be checked, offers a retry, and fetches no moments', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 })
  const { requests } = await installRecentHistory(page, { unavailable: true })
  await page.goto('/analytics/moments?view=history')
  await expect(page.getByRole('heading', { name: 'The archive’s dates couldn’t be checked.' })).toBeVisible()
  const notice = page.locator('.mr-notice')
  await expect(notice.getByRole('button', { name: 'Try again' })).toBeVisible()
  await expect(notice.getByRole('link', { name: 'Browse Latest moments' })).toHaveAttribute('href', '/analytics/moments?view=recent')
  // No day is drawn as a quiet one, and nothing is ranked from a range nobody checked.
  await expect(page.locator('[data-mark]:not([data-mark="live"])')).toHaveCount(0)
  expect(requests).toHaveLength(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('an old creator bookmark keeps its creator on a server that cannot list days yet', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { firstDay, requests } = await installRecentHistory(page)
  await page.goto(`/analytics/moments?view=recent&collection=history&creator=fixturealpha&month=${firstDay.slice(0, 7)}&calendar=year`)
  await expect(page.getByRole('heading', { name: 'This server’s archive can’t list days yet.' })).toBeVisible()
  await expect(page).toHaveURL(/[?&]creator=fixturealpha/)
  await expect(page).toHaveURL(/[?&]scope=creator/)
  await expect(page.getByRole('button', { name: 'Show every channel, not only fixturealpha' })).toBeVisible()
  await expect(page.getByRole('tab')).toHaveCount(0)
  expect(requests).toHaveLength(0)
})
