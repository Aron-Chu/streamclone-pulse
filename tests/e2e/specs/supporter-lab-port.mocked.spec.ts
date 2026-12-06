import type { Page } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'
import { waitForPulseRoot } from '../helpers/assertions.ts'
import { linkDevice, serveMembership, supporterBody } from '../helpers/supporterMembership.ts'

/**
 * The design lab's Supporter ads are gone, packaged. The Settings window carries no
 * Supporter stage and no chat preview, and Full settings has no animated emote
 * pile. Supporter is up front (first tab, page button) but never a price or a buy
 * button: while sales are closed (every fixture here, in a build without Twitch
 * sign-in) it only says so. Neither surface shows an emote image from a CDN, and the
 * chat script the old card injected is no longer packaged.
 */
// Supporter is up front now (a first tab, a header row, a page button), so those are not lab ads; the stage, the pile and the chat card still are.
const LAB = '.pulse-supporter-stage, .pulse-supporter-pile, .spk-cl'
const CDN_EMOTES = 'img[src*="static-cdn.jtvnw.net/emoticons"], img[src*="cdn.7tv.app"]'

async function openQuickSettingsAt305(page: Page) {
  await openTwitchChannel(page)
  await waitForPulseRoot(page)
  // A ~300 px Twitch rail, where the old card sat.
  await page.addStyleTag({ content: '.channel-root__right-column { min-width: 305px !important; width: 305px !important; }' })
  const root = page.locator('#streamclone-pulse-root')
  await root.getByRole('button', { name: 'Open settings', exact: true }).click()
  await expect(root.getByRole('dialog', { name: 'StreamPulse settings' })).toBeVisible()
  return root
}

async function asSupporter(extension: { serviceWorker: Parameters<typeof linkDevice>[0]; context: Parameters<typeof serveMembership>[0] }) {
  // A choice an older build saved for the dropped signature perk: left in place, never shown.
  await extension.serviceWorker.evaluate(() => chrome.storage.sync.set({ supporterSignatureEmote: 'wideReacting' }))
  await linkDevice(extension.serviceWorker)
  // 13 support periods: the Year-one crest.
  await serveMembership(extension.context, () => supporterBody('active', 13, { enabled: true, finish: 'etched' }))
}

for (const who of ['non-Supporter', 'Supporter'] as const) {
  test(`quick settings at 305 px: shows Supporter without an ad stage or emote pile for a ${who}`, async ({ extension, prepare }) => {
    await prepare({ storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
    if (who === 'Supporter') await asSupporter(extension)
    const root = await openQuickSettingsAt305(extension.page)
    // Supporter is the first tab and the page button is there; neither is a price or a buy button.
    const quick = root.getByRole('dialog', { name: 'StreamPulse settings' })
    // The tab reads Your look for a member.
    await expect(quick.getByRole('tab').first()).toHaveText(who === 'Supporter' ? 'Your look' : 'Supporter')
    await expect(quick.locator('[data-settings-host-cta="supporter"]')).toBeVisible()
    expect(await quick.innerText()).not.toMatch(/4\.99|Become a Supporter|Subscribe/)
    await expect(root.locator(LAB)).toHaveCount(0)
    // The ad's emote pile is gone from Quick settings. Since Q1 the menu opens over the panel, which stays
    // in place with its own emote pictures (the 7TV emote panel, Most reacted rows), so the check is the menu's.
    await expect(quick.locator(CDN_EMOTES)).toHaveCount(0)
    expect(await root.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    if (who === 'Supporter') expect(await extension.serviceWorker.evaluate(() => chrome.storage.sync.get('supporterSignatureEmote'))).toEqual({ supporterSignatureEmote: 'wideReacting' })
  })

  test(`full settings: Supporter shows no ad stage or price on the Panel tab for a ${who} while sales are closed`, async ({ extension, prepare }) => {
    await prepare()
    if (who === 'Supporter') await asSupporter(extension)
    const page = extension.page
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(`chrome-extension://${extension.extensionId}/options/index.html#supporter`)
    // Once the card has read the membership, back to the Panel tab: still no ad stage.
    await expect(page.locator('.pulse-journey')).toHaveAttribute('data-journey-state', who === 'Supporter' ? 'active' : 'signed-out')
    await expect(page.locator('.pulse-supporter-signature-choices')).toHaveCount(0)
    await page.getByRole('tab', { name: 'Panel', exact: true }).click()
    await expect(page).toHaveURL(/#pulse$/)
    await expect(page.locator('.pulse-host-footer')).toBeVisible()
    await expect(page.locator(LAB)).toHaveCount(0)
    await expect(page.locator(CDN_EMOTES)).toHaveCount(0)
    // The old card's injected chat script is no longer in the package.
    expect(await page.evaluate(async () => fetch(chrome.runtime.getURL('content/supporter-card.js')).then(response => response.ok, () => false))).toBe(false)
    if (who === 'Supporter') expect(await extension.serviceWorker.evaluate(() => chrome.storage.sync.get('supporterSignatureEmote'))).toEqual({ supporterSignatureEmote: 'wideReacting' })
  })
}
