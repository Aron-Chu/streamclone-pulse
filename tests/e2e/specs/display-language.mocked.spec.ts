import type { Locator } from '@playwright/test'
import { test, expect } from '../helpers/testFixtures.ts'

const NAMES: Record<string, string> = { en: 'English', es: 'Español', 'pt-BR': 'Português (Brasil)', ja: '日本語', 'zh-TW': '繁體中文' }
/** Opens the panel's own menu and picks a language by its name (its first line is the browser's default). */
async function pick(choice: Locator, code: string) {
  await choice.click()
  const options = choice.page().getByRole('option')
  await (code === 'auto' ? options.first() : options.filter({ hasText: NAMES[code] })).click()
}

test('a language change reaches open settings pages, survives reload, and leaves custom text and the trial alone', async ({ extension, prepare }) => {
  await prepare({ scenario: 'live-ready' })
  const { context, extensionId, serviceWorker } = extension
  const url = 'chrome-extension://' + extensionId + '/options/index.html#panel'
  const first = await context.newPage()
  const second = await context.newPage()
  await Promise.all([first.goto(url), second.goto(url)])
  const selector = '[data-sw-row="language"] [role="combobox"]'
  const choice = first.locator(selector)
  await expect(choice).toHaveText('Browser default')
  await choice.click()
  await expect(first.getByRole('option')).toHaveText(['Browser default', 'English', 'Español', 'Português (Brasil)', '日本語', '繁體中文'])
  // A letter moves to the choice that starts with it; Escape closes the list and keeps the choice.
  await choice.press('p')
  await expect(first.getByRole('option', { name: 'Português (Brasil)' })).toHaveAttribute('data-active', 'true')
  await choice.press('Escape')
  await expect(first.getByRole('option')).toHaveCount(0)
  await expect(choice).toHaveText('Browser default')
  const title = first.locator('input.pulse-settings-title-input')
  await title.fill('Live')
  await title.press('Enter')
  await expect(second.locator('input.pulse-settings-title-input')).toHaveValue('Live')
  const locales = [
    { code: 'es', heading: 'Panel', footer: ['Ajustes de la extensión StreamPulse', 'Soporte', 'Privacidad', 'Condiciones'] },
    { code: 'pt-BR', heading: 'Painel', footer: ['Configurações da extensão StreamPulse', 'Suporte', 'Privacidade', 'Termos'] },
    { code: 'ja', heading: 'パネル', footer: ['StreamPulse 拡張機能の設定', 'サポート', 'プライバシー', '利用規約'] },
    { code: 'zh-TW', heading: '面板', footer: ['StreamPulse 擴充功能設定', '支援', '隱私權', '使用條款'] },
    { code: 'en', heading: 'Panel', footer: ['StreamPulse extension settings', 'Support', 'Privacy', 'Terms'] },
  ]
  for (const { code, heading, footer } of locales) {
    await pick(choice, code)
    for (const view of [first, second]) {
      await expect(view.locator('html')).toHaveAttribute('lang', code)
      await expect(view.getByRole('heading', { name: heading, exact: true })).toBeVisible()
      await expect(view.locator('.pulse-host-footer > *')).toHaveText(footer)
      await expect(view.locator(selector)).toHaveText(NAMES[code])
      await expect(view.locator('input.pulse-settings-title-input')).toHaveValue('Live')
    }
  }
  await first.locator('[data-sw-section="supporter"]').click()
  const search = first.locator('.pulse-sw-find input')
  await search.fill('繁體中文')
  await search.press('Enter')
  await expect(choice).toBeFocused()
  await pick(choice, 'ja')
  await expect(second.locator('html')).toHaveAttribute('lang', 'ja')
  await second.reload()
  await expect(second.locator('html')).toHaveAttribute('lang', 'ja')
  await expect(second.locator(selector)).toHaveText(NAMES.ja)
  await pick(second.locator(selector), 'auto')
  await expect(choice).toHaveText('Browser default')
  await expect(first.locator('html')).toHaveAttribute('lang', 'en')
  const trial = await serviceWorker.evaluate(async () => (await chrome.storage.local.get('supporterLooksTrialStartedAt')).supporterLooksTrialStartedAt)
  expect(trial).toBeUndefined()
})

test('failed language saves revert the selector and leave the current language readable', async ({ extension, prepare }) => {
  await prepare({ scenario: 'live-ready' })
  const settings = await extension.context.newPage()
  await settings.goto('chrome-extension://' + extension.extensionId + '/options/index.html#panel')
  const row = settings.locator('[data-sw-row="language"]')
  const choice = row.getByRole('combobox')
  await pick(choice, 'ja')
  await expect(settings.locator('html')).toHaveAttribute('lang', 'ja')
  await settings.evaluate(() => {
    const write = chrome.storage.sync.set.bind(chrome.storage.sync)
    Object.defineProperty(chrome.storage.sync, 'set', { configurable: true, value: async (items: Record<string, unknown>) => {
      if ('uiLanguage' in items) throw new Error('Simulated sync write failure')
      return write(items)
    } })
  })
  await pick(choice, 'es')
  await expect(row.getByRole('alert')).toBeVisible()
  await expect(choice).toHaveText(NAMES.ja)
  await expect(settings.locator('html')).toHaveAttribute('lang', 'ja')
  await settings.reload()
  await expect(choice).toHaveText(NAMES.ja)
  await expect(settings.locator('html')).toHaveAttribute('lang', 'ja')
})
