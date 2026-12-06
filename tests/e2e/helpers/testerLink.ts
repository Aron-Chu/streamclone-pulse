import type { Locator, Page } from '@playwright/test'

/**
 * Invited testers start the device link under Developer, never on the
 * Supporter offer: it is not a purchase. Account & Supporter still shows the
 * pending code and the connection once it is approved.
 *
 * Opens Developer on the same settings page and clicks Connect tester account,
 * returning the tester field. A caller that waits for the website tab should
 * do so before going back with `backToSupporter`, since leaving Developer
 * before the code arrives would also leave the tab unopened.
 */
export async function startTesterLink(page: Page): Promise<Locator> {
  await page.evaluate(() => { location.hash = '#developer' })
  const tester = page.locator('[data-tester-account]')
  await tester.getByRole('button', { name: 'Connect tester account', exact: true }).click()
  return tester
}

/** Back to Account & Supporter on the same page, as a tester would after starting the link. */
export async function backToSupporter(page: Page): Promise<void> {
  await page.evaluate(() => { location.hash = '#supporter' })
}
