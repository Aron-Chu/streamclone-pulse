import { expect, test } from '@playwright/test'

const api = process.env.CATEGORY_ARTWORK_BACKEND_URL

test('local category lookup returns covers the portal accepts and reuses the batch', async ({ page, baseURL }) => {
  test.skip(!api, 'Run through TestCategoryArtworkPortalIntegration')
  expect(new URL(api!).hostname).toBe('127.0.0.1')
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1')
  await page.context().grantPermissions(['local-network-access'], { origin: baseURL! })
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin === api || (url.origin === baseURL && !url.pathname.startsWith('/v1/'))) return route.continue()
    return route.abort()
  })
  await page.route(`${baseURL}/help`, async route => {
    const response = await route.fetch()
    const body = (await response.text()).replace("connect-src 'self'", `connect-src 'self' ${api}`)
    await route.fulfill({ response, body })
  })
  await page.goto('/help')
  const results = await page.evaluate(async origin => {
    const modulePath = '/src/lib/momentCategoryArtwork.ts'
    const { isExactCategoryBoxArt } = await import(modulePath)
    const lookup = async () => {
      const response = await fetch(`${origin}/v1/public/categories/artwork`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [{ name: 'Minecraft' }, { name: 'Just Chatting' }] }),
      })
      if (!response.ok) throw new Error(`Category lookup failed (${response.status})`)
      const { items } = await response.json()
      return items.map(({ status, categoryId, boxArtUrl }: Record<string, string>) => ({
        status, categoryId, accepted: isExactCategoryBoxArt(boxArtUrl, categoryId),
      }))
    }
    return [await lookup(), await lookup()]
  }, api!)
  const expected = [
    { status: 'resolved', categoryId: '27471', accepted: true },
    { status: 'resolved', categoryId: '509658', accepted: true },
  ]
  expect(results).toEqual([expected, expected])
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('ttv-boxart')
})
