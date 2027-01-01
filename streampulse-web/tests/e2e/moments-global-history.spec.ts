import { test, expect } from '@playwright/test'

function availability(asOf: string, measured: (day: string) => boolean, login = '') {
  const serverToday = asOf.slice(0, 10)
  const start = Date.parse(serverToday) - 30 * 86400000
  const certifiedFrom = new Date(start).toISOString().slice(0, 10)
  return { schemaVersion: 1, state: 'ready', scope: 'indexed_completed_public_streams', login,
    asOf, serverToday, certifiedFrom, certifiedThroughExclusive: serverToday, verifiedAt: asOf, certificateGeneration: 1,
    days: Array.from({ length: 30 }, (_, i) => { const day = new Date(start + i * 86400000).toISOString().slice(0, 10); const found = measured(day); return {
      day, state: found ? 'measured' : 'no_measurement', coverage: found ? 'partial' : 'none', streams: found ? 1 : 0,
      measuredStreamMinutes: found ? 60 : 0, chatMessages: found ? 100 : null, emoteUses: found ? 50 : null, detections: found ? i % 10 : null,
    } }) }
}

// History is the Day river now (Aron's pick A, 28 Nov). A server whose archive answers the old
// (v1) shape can't list days: the river says so and ranks nothing from it.
for (const width of [390, 1440]) test(`a History address on a server that can't list days yet at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  const today = new Date().toISOString().slice(0, 10)
  const recentStart = new Date(Date.parse(today) - 30 * 86400000).toISOString().slice(0, 10)
  const asOf = new Date().toISOString()
  const ranked: URL[] = []
  const legacy: URL[] = []
  await page.route('**/v1/**', route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/discovery/ranked/availability'))
      return route.fulfill({ json: availability(asOf, day => day >= recentStart && day < today, url.searchParams.get('login') || '') })
    if (url.pathname.endsWith('/discovery')) { legacy.push(url); return route.fulfill({ status: 503, json: { error: 'legacy_calendar_forbidden_in_history' } }) }
    if (url.pathname.endsWith('/discovery/ranked')) { ranked.push(url); return route.fulfill({ status: 503, json: { error: 'ranked_not_expected' } }) }
    return route.fulfill({ json: {} })
  })
  // A creator without scope=creator is not a creator scope: the whole site's river opens.
  await page.goto('/analytics/moments?view=history&creator=xqc')
  await expect(page.locator('.mr-rr [role="status"]')).toHaveText('The big moments from past days aren’t here yet. These streams are ready to read.')
  await expect(page.getByRole('button', { name: /^Show every channel, not only/ })).toHaveCount(0)
  await expect(page.getByRole('tab')).toHaveCount(0)
  await page.waitForTimeout(200)
  expect(ranked).toHaveLength(0)
  expect(legacy).toHaveLength(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
