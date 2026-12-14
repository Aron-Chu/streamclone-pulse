import { expect, test, type Page } from './helpers/portalMockedTest'

/**
 * Privacy and Terms as a legal reader (board site-pages-30nov, Legal reader ★A,
 * 30 Nov; replaces the 10-09 folds): every section open, a rail of every section
 * that marks the one being read, and a # link on each heading.
 */

async function guardNetwork(page: Page) {
  await page.route('**/v1/**', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' }))
}

for (const route of ['/privacy', '/terms']) {
  test(`${route}: every section is open, and the rail links to each one`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await guardNetwork(page)
    await page.goto(route)
    await expect(page.locator('h1').first()).toBeVisible()
    await expect(page.locator('main details')).toHaveCount(0)
    const rail = page.getByRole('navigation', { name: 'Sections' })
    await expect(rail).toBeVisible()
    const hrefs = await rail.getByRole('link').evaluateAll((links) => links.map((link) => link.getAttribute('href')))
    expect(hrefs.length).toBeGreaterThan(10)
    for (const href of hrefs) await expect(page.locator(href!)).toHaveCount(1)
    // The last section's text is on screen once scrolled to: nothing is folded away.
    const last = page.locator(hrefs.at(-1)!)
    await last.scrollIntoViewIfNeeded()
    await expect(last).toBeInViewport()
  })

  test(`${route}: the rail follows the reader, and a # link appears on hover and on keyboard focus`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await guardNetwork(page)
    await page.goto(route)
    const rail = page.getByRole('navigation', { name: 'Sections' })
    const link = rail.getByRole('link').nth(4)
    const href = (await link.getAttribute('href'))!
    await link.click()
    await expect.poll(() => new URL(page.url()).hash).toBe(href)
    await expect(link).toHaveAttribute('aria-current', 'location')
    // The rail sticks under the site header while the page scrolls.
    const box = await rail.boundingBox()
    expect(box!.y).toBeGreaterThanOrEqual(56)
    expect(box!.y).toBeLessThan(120)
    const heading = page.locator(href)
    // The link sits beside the heading, named, so it is not part of the heading's own name.
    const hash = page.locator(`${href} + a.legal-hash`)
    await expect(hash).toHaveCSS('opacity', '0')
    await heading.hover()
    await expect(hash).toHaveCSS('opacity', '1')
    await expect(hash).toHaveAttribute('href', href)
    await expect(hash).toHaveAccessibleName('Link to this section')
    await page.mouse.move(0, 0)
    await expect(hash).toHaveCSS('opacity', '0')
    // Tab reaches it, and it shows while it has focus.
    await hash.focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expect(hash).toBeFocused()
    await expect(hash).toHaveCSS('opacity', '1')
  })

  test(`${route}: on a phone the rail is a row of chips and the page does not scroll sideways`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await guardNetwork(page)
    await page.goto(route)
    const chips = page.getByRole('navigation', { name: 'Sections' }).locator(':scope > ol')
    await expect(chips).toHaveCSS('display', 'flex')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  })

  test(`${route}: on a phone a link to a section lands below the chip row, with its chip marked`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await guardNetwork(page)
    await page.goto(route)
    const rail = page.getByRole('navigation', { name: 'Sections' })
    const href = (await rail.getByRole('link').nth(4).getAttribute('href'))!
    await page.goto(`${route}${href}`)
    const heading = page.locator(href)
    await expect(heading).toBeInViewport()
    await expect.poll(async () => {
      const railBox = await rail.boundingBox()
      const headingBox = await heading.boundingBox()
      return headingBox!.y - (railBox!.y + railBox!.height)
    }).toBeGreaterThanOrEqual(0)
    await expect(rail.locator(`a[href="${href}"]`)).toHaveAttribute('aria-current', 'location')
  })
}

test('/terms#supporter lands on the Pulse Supporter heading with its text below it', async ({ page }) => {
  await guardNetwork(page)
  await page.goto('/terms#supporter')
  const heading = page.locator('h2#supporter')
  await expect(heading).toBeInViewport()
  await expect(page.getByTestId('terms-supporter-benefits')).toBeVisible()
})

test('privacy shows the effective date and opt-in watched-history disclosure', async ({ page }) => {
  await guardNetwork(page)
  await page.goto('/privacy')
  const policy = page.getByTestId('privacy-policy')
  await expect(policy).toContainText('Last updated: December 11, 2026')
  await expect(policy).toContainText('Chrome Web Store build (including in Brave) or the Edge Add-ons build')
  await expect(policy).toContainText('When you turn it on and the service supports sync, the extension sends eligible watched jumps to StreamPulse')
})

test('/privacy#feedback-form lands on the Feedback form heading', async ({ page }) => {
  await guardNetwork(page)
  await page.goto('/privacy#feedback-form')
  await expect(page.locator('h2#feedback-form')).toBeInViewport()
})
