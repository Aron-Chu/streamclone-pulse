import { test, expect } from '../helpers/testFixtures.ts'
import { EARLY_ACCESS, EARLY_ACCESS_LINE } from '../helpers/earlyAccess.ts'

// Supporter is sold with Twitch sign-in only. Without it, the signed-out page
// says it isn't on sale and has no buy button, and a checkout request to the
// worker sends nothing: no installation account, restore, device link or
// membership read, and no Checkout.
test('without Twitch sign-in the page is not on sale and sends no account or billing request', async ({ extension, prepare }, info) => {
  await prepare()
  const calls: string[] = []
  await extension.context.route('https://api.streampulse.stream/v1/**', route => {
    const request = route.request(), path = new URL(request.url()).pathname
    if (!path.startsWith('/v1/account/') && !path.startsWith('/v1/billing/')) return route.fallback()
    calls.push(`${request.method()} ${path}`)
    return route.abort()
  })
  const settings = await extension.context.newPage()
  await settings.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
  // During early access every look is lent, still with nothing to buy.
  if (EARLY_ACCESS) await expect(settings.locator('.pulse-supporter-stage-status')).toHaveText(EARLY_ACCESS_LINE)
  else await expect(settings.locator('.pulse-supporter-lock-note')).toHaveText('Supporter looks. Click any to try it here.')
  await expect(settings.getByRole('button', { name: 'Become a Supporter', exact: true })).toHaveCount(0)
  await expect(settings.getByRole('button', { name: 'Connect this extension', exact: true })).toHaveCount(0)
  expect(calls).toEqual([])
  // The worker refuses a checkout request on its own, without the page's help.
  const answer = await settings.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_BILLING', action: 'checkout' }))
  expect(answer).toEqual({ type: 'SUPPORTER_BILLING', billing: { state: 'closed' } })
  await expect(settings.getByText(/Could not connect/)).toHaveCount(0)
  expect(calls).toEqual([])
  expect(extension.context.pages().some(page => /^https:\/\/(checkout|billing)\.stripe\.com\//.test(page.url()))).toBe(false)
  await settings.screenshot({ path: info.outputPath('connection-not-on-sale.png'), fullPage: true, animations: 'disabled' })
})
