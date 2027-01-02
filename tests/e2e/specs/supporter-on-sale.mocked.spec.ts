import { test, expect } from '../helpers/testFixtures.ts'
import { linkDevice, serveMembership, supporterBody } from '../helpers/supporterMembership.ts'
import { NOT_ON_SALE_LINE, TRYING_LINE, USE_BUTTON } from '../helpers/earlyAccess.ts'

/**
 * The Supporter offer while sales are open, in the packaged build.
 *
 * Sales need Twitch sign-in, and the build stage comes from
 * PULSE_EXTENSION_TWITCH_SIGNIN at build time, so each test runs only against
 * the build it describes:
 *   - Twitch sign-in off (the default): a Twitch
 *     account whose membership says sales are open still reads Not on sale,
 *     and Supporter shows no price and no buy button.
 *   - `tester` or `public`: signed out, the card reads Not on sale (a signed-out browser
 *     has no way to learn that sales are open yet) and the first row offers
 *     Continue with Twitch; signed in with Twitch, the card is on sale with the
 *     price, the one button and the terms, and Full settings shows the row.
 * Every read is a fixture; nothing reaches the hosted API or Stripe.
 */
const STAGE = process.env.PULSE_EXTENSION_TWITCH_SIGNIN === 'tester' || process.env.PULSE_EXTENSION_TWITCH_SIGNIN === 'public'
  ? process.env.PULSE_EXTENSION_TWITCH_SIGNIN : 'off'
const API = 'https://api.streampulse.stream'

// Built once: a server answers the same membership the same way. A body rebuilt per read would move
// accessUntil every time, which the worker reports as a change, and open pages would read again.
const ON_SALE = { ...supporterBody('none', 0), accountKind: 'twitch' }
const twitchOnSale = () => ON_SALE

test.describe('Supporter on sale', () => {
  test('a build without Twitch sign-in never puts Supporter on sale, even when the server would', async ({ extension, prepare }, info) => {
    test.skip(STAGE !== 'off', 'describes the Twitch-off build')
    await prepare({ scenario: 'live-ready' })
    await linkDevice(extension.serviceWorker)
    await serveMembership(extension.context, twitchOnSale)
    const page = extension.page
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
    const journey = page.locator('.pulse-journey')
    await expect(journey).toHaveAttribute('data-journey-state', 'checkout-closed')
    await expect(journey).toHaveAttribute('data-offer-state', 'not-on-sale')
    // The journey stays hidden for its state.
    // A (1 Dec): the banner is always there; with nothing on sale it says so once, and no member card.
    await expect(page.locator('[data-supporter-card="offer"] .pulse-supporter-stage-status')).toHaveText(NOT_ON_SALE_LINE)
    await expect(page.locator('[data-supporter-card="member"]')).toHaveCount(0)
    await expect(page.locator('[data-offer-price], [data-offer-terms]')).toHaveCount(0)
    // Nothing to use on Twitch and nothing to buy, so no filled button.
    await expect(page.locator('.pulse-journey-primary')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Become a Supporter|Rejoin/ })).toHaveCount(0)
    // A try-on, with no choice kept for when Supporter starts.
    const studio = page.locator('.pulse-supporter-studio')
    await expect(studio.locator('.pulse-supporter-use-line').first()).toHaveText(TRYING_LINE)
    // A picture brings its matching title colour: Ringed planet's is Gold.
    await studio.locator('label.pulse-wallpaper-pic', { has: page.locator('input[value="wallpaper-planet"]') }).click()
    await expect(studio).toHaveAttribute('data-preview-finish', 'etched')
    await expect(studio.getByRole('button', { name: 'Use this look when Supporter starts', exact: true })).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('on-sale-off-build.png'), fullPage: true, animations: 'disabled' })
    await page.getByRole('tab', { name: 'Panel', exact: true }).click()
    await expect(page.locator('.pulse-host')).toHaveAttribute('data-host-active-section', 'pulse')
    // Supporter is up front on the Panel tab too, but not on sale: no price, no buy button.
    await expect(page.getByRole('button', { name: /Become a Supporter|Rejoin/ })).toHaveCount(0)
    await expect(page.locator('.pulse-host')).not.toContainText(/US\$|3\.99/)
  })

  test('signed out reads not on sale with Twitch sign-in on the Account page; signed in with Twitch it is on sale', async ({ extension, prepare }, info) => {
    test.skip(STAGE === 'off', 'needs a PULSE_EXTENSION_TWITCH_SIGNIN=tester or public build')
    await prepare({ scenario: 'live-ready' })
    // Silent sign-in may try once while signed out; it gets nowhere here.
    await extension.context.route(`${API}/v1/account/auth/twitch/**`, route => route.fulfill({ status: 500, json: {} }))
    await extension.context.route(`${API}/v1/billing/supporter`, route => route.request().headers().authorization
      ? route.fulfill({ json: twitchOnSale() })
      : route.fulfill({ status: 401, json: { error: 'sign_in_required' } }))
    const page = extension.page

    // Signed out: nothing tells this browser that sales are open, so there is no card (B, 30 Nov).
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
    const journey = page.locator('.pulse-journey')
    await expect(journey).toHaveAttribute('data-journey-state', 'signed-out')
    await expect(journey).toHaveAttribute('data-offer-state', 'not-on-sale')
    await expect(page.locator('[data-offer-price], [data-offer-terms]')).toHaveCount(0)
    await expect(journey.locator('.pulse-journey-primary')).toHaveCount(0)
    await expect(page.locator('[data-looks-trial="available"] .pulse-journey-primary')).toHaveText(USE_BUTTON)
    await expect(page.getByRole('button', { name: 'Become a Supporter', exact: true })).toHaveCount(0)
    const signIn = page.locator('[data-row="sign-in"]')
    await expect(signIn).toHaveCount(0)
    await page.getByRole('tab', { name: 'Account', exact: true }).click()
    await expect(signIn).toBeVisible()
    await expect(signIn).toBeInViewport({ ratio: 1 })
    await expect(signIn.getByRole('button', { name: 'Continue with Twitch', exact: true })).toBeVisible()
    await page.screenshot({ path: info.outputPath('on-sale-tester-signed-out.png'), fullPage: true, animations: 'disabled' })

    // Signed in with Twitch, and the server says sales are open: on sale.
    await linkDevice(extension.serviceWorker)
    await page.reload()
    await expect(page.locator('[data-row="signed-in"]')).toBeInViewport()
    await expect(page.locator('[data-row="sign-in"]')).toHaveCount(0)
    await page.getByRole('tab', { name: 'Supporter', exact: true }).click()
    await expect(journey).toHaveAttribute('data-journey-state', 'offer')
    await expect(journey).toHaveAttribute('data-offer-state', 'on-sale-signed-in')
    await expect(page.locator('[data-offer-price]')).toHaveText('US$3.99 a month')
    await expect(journey.locator('.pulse-journey-primary')).toHaveText(['Become a Supporter'])
    const terms = page.locator('[data-offer-terms]')
    await expect(terms).toContainText(/^Signed in/)
    await expect(terms).toContainText('Pay on Stripe.')
    await expect(terms).toContainText('you keep it to the end of the paid month')
    await expect(page.locator('[data-row="sign-in"]')).toHaveCount(0)
    // On sale, Your look offers its choice for when Supporter starts (not clicked: nothing is saved here).
    const studio = page.locator('.pulse-supporter-studio')
    await expect(studio).toContainText('Preview is free. Choose a look now and it applies when your Supporter membership starts.')
    await studio.locator('label.pulse-wallpaper-pic', { has: page.locator('input[value="wallpaper-planet"]') }).click()
    await expect(studio.getByRole('button', { name: 'Use this look when Supporter starts', exact: true })).toBeVisible()
    await page.screenshot({ path: info.outputPath('on-sale-tester-signed-in.png'), fullPage: true, animations: 'disabled' })

    // Full settings carries the one quiet row while sales are open to this account.
    await page.getByRole('tab', { name: 'Panel', exact: true }).click()
    const row = page.locator('[data-settings-host-banner="supporter"]')
    await expect(row).toBeVisible()
    await expect(row).toContainText('US$3.99 a month')
    await row.click()
    await expect(page).toHaveURL(/#supporter$/)
  })
})
