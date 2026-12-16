import { closeExtensionContext, launchExtensionContext, relaunchExtensionContext } from '../helpers/extensionContext.ts'
import { installMockApi } from '../helpers/mockApi.ts'
import { test, expect } from '../helpers/testFixtures.ts'
import { EARLY_ACCESS, EARLY_SKIP } from '../helpers/earlyAccess.ts'
import { openTwitchChannel } from '../helpers/mockTwitch.ts'

test('the fourteen-day trial is explicit, local, survives a reload, expires and never checks out', async ({ extension, prepare }, info) => {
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
  const start = settings.getByRole('button', { name: 'Start 14-day trial', exact: true })
  const key = 'supporterLooksTrialStartedAt'
  const stored = () => serviceWorker.evaluate(async k => (await chrome.storage.local.get(k))[k], key)
  const appearance = () => settings.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_APPEARANCE' }))
  const perks = settings.locator('[data-supporter-perks]')
  await expect(start).toBeVisible()
  await expect(perks).toHaveAttribute('data-supporter-perks', 'locked')
  expect(await stored()).toBeUndefined()
  expect((await appearance()).perks).toBeUndefined()
  await settings.getByRole('button', { name: 'Try the looks', exact: true }).click()
  expect(await stored()).toBeUndefined()
  await start.click()
  const active = settings.locator('[data-looks-trial="active"]')
  await expect(active).toContainText('No renewal')
  const started = await stored()
  expect(Number.isSafeInteger(started)).toBe(true)
  expect(Date.parse((await active.locator('time').getAttribute('datetime'))!)).toBe(started + 14 * 86400000)
  await expect(perks).toHaveAttribute('data-supporter-perks', 'on')
  expect(await appearance()).toMatchObject({ early: true, perks: true })
  expect((await appearance()).tenure).toBeUndefined()
  await settings.locator('label.pulse-supporter-look-tile').filter({ has: settings.locator('input[value="look-Signal"]') }).click()
  await settings.getByRole('button', { name: 'Equip look', exact: true }).click()
  await expect(settings.getByText(/^Equipped:/).first()).toBeVisible()
  expect((await appearance()).finish).toBeTruthy()
  await settings.reload()
  await expect(active).toBeVisible()
  await expect(start).toHaveCount(0)
  expect(await stored()).toBe(started)
  await settings.locator('.pulse-supporter-card').screenshot({ path: info.outputPath('active.png') })
  // Shorten this disposable fixture's remaining time, then let the open page expire on its own.
  await serviceWorker.evaluate(async k => chrome.storage.local.set({ [k]: Date.now() - 1_209_600_000 + 2000 }), key)
  await expect(settings.locator('[data-looks-trial="ended"]')).toBeVisible({ timeout: 6000 })
  await expect(perks).toHaveAttribute('data-supporter-perks', 'locked')
  expect((await appearance()).perks).toBeUndefined()
  await settings.reload()
  await expect(settings.locator('[data-looks-trial="ended"]')).toBeVisible()
  await expect(start).toHaveCount(0)
  expect(posts).toEqual([])
})

test('a delayed trial read cannot turn a focused preview into Start trial', async ({ extension, prepare }) => {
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
  const preview = page.getByRole('button', { name: 'Try the looks', exact: true })
  await expect(page.locator('html')).toHaveAttribute('data-trial-read', 'waiting', { timeout: 4500 })
  await preview.focus()
  await expect(preview).toBeFocused()
  await page.evaluate(() => document.dispatchEvent(new Event('allow-look-read')))
  const start = page.getByRole('button', { name: 'Start 14-day trial', exact: true })
  await expect(start).toBeVisible()
  await expect(preview).toBeFocused({ timeout: 1000 })
  await page.keyboard.press('Enter')
  await expect(page.getByRole('radio', { name: /^Gold leaf\b/ })).toBeFocused()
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
  const active = '[data-looks-trial="active"] time'
  try {
    const pages = [app.page, await app.context.newPage()]
    await Promise.all(pages.map(page => page.goto(path)))
    const starts = pages.map(page => page.getByRole('button', { name: 'Start 14-day trial', exact: true }))
    for (const start of starts) await expect(start).toBeEnabled()
    expect(await read()).toBeUndefined()
    // Both surfaces may be open. A page that receives the other page's change
    // before its click will have already replaced the button.
    await Promise.all(pages.map(page => page.evaluate(() => {
      const button = [...document.querySelectorAll('button')].find(node => node.textContent === 'Start 14-day trial')
      button?.click()
    })))
    for (const page of pages) await expect(page.locator(active)).toBeVisible()
    const at = await read()
    expect(Number.isSafeInteger(at)).toBe(true)
    const end = new Date(at + 1_209_600_000).toISOString()
    for (const page of pages) await expect(page.locator(active)).toHaveAttribute('datetime', end)
    await api.dispose()
    app = await relaunchExtensionContext(app)
    api = await installMockApi(app.context, 'live-ready')
    await app.page.goto(path)
    await expect(app.page.locator(active)).toHaveAttribute('datetime', end)
    expect(await read()).toBe(at)
    await expect(app.page.getByRole('button', { name: 'Start 14-day trial', exact: true })).toHaveCount(0)
    const appearance = await app.page.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_APPEARANCE' }))
    expect(appearance).toMatchObject({ early: true, perks: true })
    expect(appearance.tenure).toBeUndefined()
    await app.serviceWorker.evaluate(async k => chrome.storage.local.set({ [k]: Date.now() - 1_209_600_000 }), key)
    await expect(app.page.locator('[data-looks-trial="ended"]')).toBeVisible()
    await app.page.reload()
    await expect(app.page.locator('[data-looks-trial="ended"]')).toBeVisible()
    expect((await app.page.evaluate(() => chrome.runtime.sendMessage({ type: 'SUPPORTER_APPEARANCE' }))).perks).toBeUndefined()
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
  const start = page.getByRole('button', { name: 'Start 14-day trial', exact: true })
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
  await expect(page.locator('[data-looks-trial="error"]')).toContainText('Could not confirm')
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
  const start = page.getByRole('button', { name: 'Start 14-day trial', exact: true })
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
  await expect(page.locator('[data-looks-trial="error"]')).toContainText('Could not confirm')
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
