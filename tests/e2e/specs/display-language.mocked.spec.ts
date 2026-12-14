import { test, expect } from '../helpers/testFixtures.ts'

test('a language change reaches open settings pages, survives reload, and leaves custom text and the trial alone', async ({ extension, prepare }) => {
  await prepare({ scenario: 'live-ready' })
  const { context, extensionId, serviceWorker } = extension
  const url = 'chrome-extension://' + extensionId + '/options/index.html#panel'
  const first = await context.newPage()
  const second = await context.newPage()
  await Promise.all([first.goto(url), second.goto(url)])
  const selector = '[data-sw-row="language"] select'
  const choice = first.locator(selector)
  await expect(choice).toHaveValue('auto')
  await expect(choice.locator('option')).toHaveText(['Browser default', 'English', 'Español', 'Português (Brasil)', '日本語', '繁體中文'])
  const title = first.locator('input.pulse-settings-title-input')
  await title.fill('Live')
  await title.press('Enter')
  await expect(second.locator('input.pulse-settings-title-input')).toHaveValue('Live')
  for (const [code, heading] of [['es', 'Panel'], ['pt-BR', 'Painel'], ['ja', 'パネル'], ['zh-TW', '面板'], ['en', 'Panel']]) {
    await choice.selectOption(code)
    for (const view of [first, second]) {
      await expect(view.locator('html')).toHaveAttribute('lang', code)
      await expect(view.getByRole('heading', { name: heading, exact: true })).toBeVisible()
      await expect(view.locator(selector)).toHaveValue(code)
      await expect(view.locator('input.pulse-settings-title-input')).toHaveValue('Live')
    }
  }
  await first.locator('[data-sw-section="supporter"]').click()
  const search = first.locator('.pulse-sw-find input')
  await search.fill('繁體中文')
  await search.press('Enter')
  await expect(choice).toBeFocused()
  await choice.selectOption('ja')
  await expect(second.locator('html')).toHaveAttribute('lang', 'ja')
  await second.reload()
  await expect(second.locator('html')).toHaveAttribute('lang', 'ja')
  await expect(second.locator(selector)).toHaveValue('ja')
  await second.locator(selector).selectOption('auto')
  await expect(choice).toHaveValue('auto')
  await expect(first.locator('html')).toHaveAttribute('lang', 'en')
  const trial = await serviceWorker.evaluate(async () => (await chrome.storage.local.get('supporterLooksTrialStartedAt')).supporterLooksTrialStartedAt)
  expect(trial).toBeUndefined()
})

test('failed language saves revert the selector and leave the current language readable', async ({ extension, prepare }) => {
  await prepare({ scenario: 'live-ready' })
  const settings = await extension.context.newPage()
  await settings.goto('chrome-extension://' + extension.extensionId + '/options/index.html#panel')
  const row = settings.locator('[data-sw-row="language"]')
  const choice = row.locator('select')
  await choice.selectOption('ja')
  await expect(settings.locator('html')).toHaveAttribute('lang', 'ja')
  await settings.evaluate(() => {
    const write = chrome.storage.sync.set.bind(chrome.storage.sync)
    Object.defineProperty(chrome.storage.sync, 'set', { configurable: true, value: async (items: Record<string, unknown>) => {
      if ('uiLanguage' in items) throw new Error('Simulated sync write failure')
      return write(items)
    } })
  })
  await choice.selectOption('es')
  await expect(row.getByRole('alert')).toBeVisible()
  await expect(choice).toHaveValue('ja')
  await expect(settings.locator('html')).toHaveAttribute('lang', 'ja')
  await settings.reload()
  await expect(choice).toHaveValue('ja')
  await expect(settings.locator('html')).toHaveAttribute('lang', 'ja')
})
