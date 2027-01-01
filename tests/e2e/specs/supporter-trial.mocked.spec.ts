import { closeExtensionContext, launchExtensionContext, relaunchExtensionContext } from '../helpers/extensionContext.ts'
import { installMockApi } from '../helpers/mockApi.ts'
import { test, expect } from '../helpers/testFixtures.ts'
import { EARLY_ACCESS, EARLY_SKIP, TRIAL_LINE, USE_BUTTON } from '../helpers/earlyAccess.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

/** The page's one button while pressing it would turn free looks on. */
const STARTS = '[data-looks-trial="available"] [data-supporter-use]'

test('free looks need one press, stay local, survive a reload, never expire and never check out', async ({ extension, prepare }, info) => {
  test.skip(EARLY_ACCESS, EARLY_SKIP)
  const { page, context, serviceWorker, extensionId } = extension
  await prepare({ scenario: 'live-ready', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  const posts: string[] = []
  context.on('request', request => {
    if (request.method() !== 'GET' && /checkout|billing|cosmetics|stripe/.test(request.url())) posts.push(request.method())
  })
  await openTwitchChannel(page)
  const settings = await context.newPage()
  await settings.goto('chrome-extension://' + extensionId + '/options/index.html#supporter')
  const start = settings.locator(STARTS)
  const key = 'supporterLooksTrialStartedAt'
  const stored = () => serviceWorker.evaluate(async k => (await chrome.storage.local.get(k))[k], key)
  const appearance = () => settings.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_APPEARANCE' }))
  const perks = settings.locator('[data-supporter-perks]')
  const picture = (key: string) => settings.locator('label.pulse-wallpaper-pic', { has: settings.locator(`input[value="wallpaper-${key}"]`) })
  await expect(start).toBeVisible()
  await expect(start).toHaveText(USE_BUTTON)
  await expect(settings.locator('.pulse-supporter-use-line').filter({ hasText: TRIAL_LINE })).toBeVisible()
  await expect(perks).toHaveAttribute('data-supporter-perks', 'locked')
  expect(await stored()).toBeUndefined()
  expect((await appearance()).perks).toBeUndefined()
  // Trying a picture turns nothing on.
  await picture('aurora').click()
  await expect(settings.locator('.pulse-wallpaper-preview')).toHaveAttribute('data-supporter-wallpaper', 'aurora')
  expect(await stored()).toBeUndefined()
  await start.click()
  const active = settings.locator('[data-looks-trial="active"]')
  await expect(active).toContainText(TRIAL_LINE)
  const started = await stored()
  expect(Number.isSafeInteger(started)).toBe(true)
  await expect(perks).toHaveAttribute('data-supporter-perks', 'on')
  expect(await appearance()).toMatchObject({ early: true, perks: true })
  expect((await appearance()).tenure).toBeUndefined()
  // The one press also put the look being tried on Twitch.
  await expect(settings.getByRole('button', { name: 'On Twitch now', exact: true })).toBeVisible()
  expect((await appearance()).finish).toBeTruthy()
  const worn = () => serviceWorker.evaluate(async () => (await chrome.storage.sync.get('pulseWallpaper')).pulseWallpaper?.key)
  expect(await worn()).toBe('aurora')
  // A change after that goes on with the same button.
  await picture('planet').click()
  await settings.getByRole('button', { name: USE_BUTTON, exact: true }).click()
  await expect(settings.getByRole('button', { name: 'On Twitch now', exact: true })).toBeVisible()
  expect(await worn()).toBe('planet')
  await settings.reload()
  await expect(active).toBeVisible()
  await expect(start).toHaveCount(0)
  expect(await stored()).toBe(started)
  await settings.locator('.pulse-wallpaper-aside').screenshot({ path: info.outputPath('active.png') })
  // Someone whose old 14 days ran out keeps the look, with no ended line.
  await serviceWorker.evaluate(async k => chrome.storage.local.set({ [k]: Date.now() - 20 * 86_400_000 }), key)
  await settings.reload()
  await expect(active).toContainText(TRIAL_LINE)
  await expect(perks).toHaveAttribute('data-supporter-perks', 'on')
  await expect(settings.getByRole('button', { name: 'On Twitch now', exact: true })).toBeVisible()
  expect(await appearance()).toMatchObject({ early: true, perks: true })
  expect(posts).toEqual([])
})

test('a delayed trial read cannot turn a press already under way into a trial start', async ({ extension, prepare }) => {
  test.skip(EARLY_ACCESS, EARLY_SKIP)
  await prepare()
  const { page, extensionId, serviceWorker } = extension
  await page.addInitScript(() => {
    const local = chrome.storage.local
    const read = local.get.bind(local)
    const gate = new Promise<void>(resolve => { document.addEventListener('allow-look-read', () => resolve(), { once: true }) })
    local.get = ((...args: Parameters<typeof read>) => {
      if (args[0] === 'supporterLooksTrialStartedAt') {
        document.documentElement.dataset.trialRead = 'waiting'
        return gate.then(() => read(...args))
      }
      return read(...args)
    }) as typeof local.get
  })
  await page.goto('chrome-extension://' + extensionId + '/options/index.html#supporter')
  const use = page.locator('[data-supporter-use]')
  await expect(page.locator('html')).toHaveAttribute('data-trial-read', 'waiting', { timeout: 4500 })
  // Until the read answers the button is truly disabled: it takes no focus, no press and no key.
  await expect(use).toBeDisabled()
  await use.focus()
  await expect(use).not.toBeFocused()
  await use.click({ force: true })
  const picture = page.locator('input[value="wallpaper-swirl"]')
  await picture.focus()
  await page.evaluate(() => document.dispatchEvent(new Event('allow-look-read')))
  const start = page.locator(STARTS)
  await expect(start).toBeVisible()
  // Focus stays where it was, so a key pressed as the answer lands starts nothing.
  await expect(picture).toBeFocused({ timeout: 1000 })
  await page.keyboard.press('Enter')
  expect(await serviceWorker.evaluate(async () => (await chrome.storage.local.get('supporterLooksTrialStartedAt')).supporterLooksTrialStartedAt)).toBeUndefined()
  await expect(start).toBeEnabled()
})

test('two open Supporter pages share a single start and preserve it across a browser relaunch', async () => {
  test.skip(EARLY_ACCESS, EARLY_SKIP)
  let app = await launchExtensionContext()
  let api = await installMockApi(app.context, 'live-ready')
  const key = 'supporterLooksTrialStartedAt'
  const read = () => app.serviceWorker.evaluate(async k => (await chrome.storage.local.get(k))[k], key)
  const path = 'chrome-extension://' + app.extensionId + '/options/index.html#supporter'
  const active = '[data-looks-trial="active"]'
  try {
    const pages = [app.page, await app.context.newPage()]
    await Promise.all(pages.map(page => page.goto(path)))
    const starts = pages.map(page => page.locator(STARTS))
    for (const start of starts) await expect(start).toBeEnabled()
    expect(await read()).toBeUndefined()
    // Both surfaces may be open. A page that receives the other page's change
    // before its click will have already replaced the button.
    await Promise.all(pages.map(page => page.evaluate(() => {
      const button = [...document.querySelectorAll('button')].find(node => node.textContent === 'Use on Twitch')
      button?.click()
    })))
    for (const page of pages) await expect(page.locator(active)).toBeVisible()
    const at = await read()
    expect(Number.isSafeInteger(at)).toBe(true)
    await api.dispose()
    app = await relaunchExtensionContext(app)
    api = await installMockApi(app.context, 'live-ready')
    await app.page.goto(path)
    await expect(app.page.locator(active)).toBeVisible()
    expect(await read()).toBe(at)
    await expect(app.page.locator(STARTS)).toHaveCount(0)
    const appearance = await app.page.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_APPEARANCE' }))
    expect(appearance).toMatchObject({ early: true, perks: true })
    expect(appearance.tenure).toBeUndefined()
  } finally {
    await api.dispose()
    await closeExtensionContext(app)
  }
})

test('an unconfirmed local read cannot leave the trial enabled or silently start it', async ({ extension, prepare }) => {
  test.skip(EARLY_ACCESS, EARLY_SKIP)
  await prepare()
  const { page, extensionId, serviceWorker } = extension
  await page.goto('chrome-extension://' + extensionId + '/options/index.html#supporter')
  const start = page.locator(STARTS)
  await start.click()
  await expect(page.locator('[data-looks-trial="active"]')).toBeVisible()
  const key = 'supporterLooksTrialStartedAt'
  const stored = () => serviceWorker.evaluate(async k => (await chrome.storage.local.get(k))[k], key)
  const initial = await stored()
  await page.evaluate(k => {
    const local = chrome.storage.local
    const read = local.get.bind(local)
    local.get = ((...args: Parameters<typeof read>) => args[0] === k ? Promise.reject(new Error('unavailable')) : read(...args)) as typeof local.get
    window.dispatchEvent(new Event('focus'))
  }, key)
  await expect(page.locator('[data-looks-trial="error"]')).toContainText('Could not put your look on Twitch')
  await expect(page.locator('[data-supporter-perks]')).toHaveAttribute('data-supporter-perks', 'locked')
  await expect(start).toHaveCount(0)
  await page.reload()
  await expect(page.locator('[data-looks-trial="active"]')).toBeVisible()
  expect(await stored()).toBe(initial)
})

test('a failed trial write grants nothing and allows an explicit retry in the same browser', async ({ extension, prepare }) => {
  test.skip(EARLY_ACCESS, EARLY_SKIP)
  await prepare()
  const { page, extensionId, serviceWorker } = extension
  const key = 'supporterLooksTrialStartedAt'
  const read = () => serviceWorker.evaluate(async k => (await chrome.storage.local.get(k))[k], key)
  await page.goto('chrome-extension://' + extensionId + '/options/index.html#supporter')
  const start = page.locator(STARTS)
  await expect(start).toBeVisible()
  await page.evaluate(k => {
    const local = chrome.storage.local
    const write = local.set.bind(local)
    let first = true
    Object.defineProperty(local, 'set', { configurable: true, value: async (data: Record<string, unknown>) => {
      if (first && k in data) {
        first = false
        throw new Error('Simulated storage write failure')
      }
      return write(data)
    } })
  }, key)
  await start.click()
  await expect(page.locator('[data-looks-trial="error"]')).toContainText('Could not put your look on Twitch')
  await expect(page.locator('[data-supporter-perks]')).toHaveAttribute('data-supporter-perks', 'locked')
  expect(await read()).toBeUndefined()
  expect((await page.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_APPEARANCE' }))).perks).toBeUndefined()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(start).toBeVisible()
  expect(await read()).toBeUndefined()
  await start.click()
  await expect(page.locator('[data-looks-trial="active"]')).toBeVisible()
  expect(Number.isSafeInteger(await read())).toBe(true)
})

test('Turn off my look takes a free look off Twitch at once, keeps it in the preview, and one press puts it back', async ({ extension, prepare }, info) => {
  test.skip(EARLY_ACCESS, EARLY_SKIP)
  const { page, context, serviceWorker, extensionId } = extension
  await prepare({ scenario: 'live-ready', storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' } })
  await openTwitchChannel(page)
  const settings = await context.newPage()
  await settings.goto('chrome-extension://' + extensionId + '/options/index.html#supporter')
  const planet = settings.locator('input[value="wallpaper-planet"]')
  const off = settings.getByRole('button', { name: 'Turn off my look', exact: true })
  const worn = settings.getByRole('button', { name: 'On Twitch now', exact: true })
  const panelPicture = page.locator('#streamclone-pulse-root canvas.pulse-wallpaper, #streamclone-pulse-root .pulse-wallpaper canvas')
  await expect(settings.locator(STARTS)).toBeVisible()
  await expect(off).toHaveCount(0)
  await settings.locator('label.pulse-wallpaper-pic', { has: planet }).click()
  await settings.locator(STARTS).click()
  await expect(worn).toBeVisible()
  await settings.locator('.pulse-wallpaper-aside').screenshot({ path: info.outputPath('on.png') })
  const appearance = () => settings.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_APPEARANCE' }))
  expect(await appearance()).toMatchObject({ perks: true })
  await off.click()
  await expect(settings.locator('.pulse-supporter-save-status')).toHaveText('Your look is off Twitch. It stays here if you want it back.')
  await expect(off).toHaveCount(0)
  expect((await appearance()).perks).toBeUndefined()
  expect(await serviceWorker.evaluate(async () => (await chrome.storage.local.get('supporterLooksTrialStartedAt')).supporterLooksTrialStartedAt)).toBeUndefined()
  await expect(panelPicture).toHaveCount(0)
  await expect(planet).toBeChecked()
  await expect(settings.locator(STARTS)).toBeFocused()
  await settings.locator('.pulse-wallpaper-aside').screenshot({ path: info.outputPath('off.png') })
  await settings.locator(STARTS).click()
  await expect(worn).toBeVisible()
  expect(await appearance()).toMatchObject({ perks: true })
  await expect(planet).toBeChecked()
})
