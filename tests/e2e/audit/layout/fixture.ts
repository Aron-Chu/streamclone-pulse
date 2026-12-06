import fs from 'node:fs'
import path from 'node:path'
import { test as base, expect, type Page } from '@playwright/test'
import { closeExtensionContext, launchExtensionContext, seedExtensionStorage, type ExtensionStorageSeed, type LaunchedExtension } from '../../helpers/extensionContext.ts'
import { installMockApi, type ApiScenario, type MockApiController } from '../../helpers/mockApi.ts'
import { installTwitchFixtures, type TwitchFixtureKind } from '../../helpers/mockTwitch.ts'

export const OUT = 'C:/Users/Aron/streampulse-sdlc/artifacts/extension-polish-audit-20261126/layout'
const BLOCKED_FILE = path.join(OUT, 'blocked-urls.json')
const blocked = new Set<string>(fs.existsSync(BLOCKED_FILE) ? JSON.parse(fs.readFileSync(BLOCKED_FILE, 'utf8')) : [])

export const test = base.extend<{
  extension: LaunchedExtension
  api: MockApiController
  prepare: (o?: { scenario?: ApiScenario; twitchKind?: TwitchFixtureKind; storage?: ExtensionStorageSeed }) => Promise<void>
}>({
  extension: async ({}, use) => {
    const launched = await launchExtensionContext({ viewport: { width: 1440, height: 900 } })
    // Catch-all first: routes registered later (the mocks) take priority.
    await launched.context.route('**/*', route => {
      const u = route.request().url()
      if (u.startsWith('chrome-extension://')) return route.continue()
      if (!u.startsWith('data:') && !u.startsWith('blob:')) blocked.add(u.split('?')[0])
      return route.abort()
    })
    await use(launched)
    fs.mkdirSync(OUT, { recursive: true })
    fs.writeFileSync(BLOCKED_FILE, JSON.stringify([...blocked].sort(), null, 1))
    await closeExtensionContext(launched, { retainVideoDir: false })
  },
  api: async ({ extension }, use) => {
    const api = await installMockApi(extension.context, 'live-ready')
    await use(api)
    await api.dispose()
  },
  prepare: async ({ extension, api }, use) => {
    await use(async options => {
      api.setScenario(options?.scenario ?? 'live-ready')
      await installTwitchFixtures(extension.context, { kind: options?.twitchKind ?? 'live', login: 'fixturechan', vodId: '2806037629' })
      await seedExtensionStorage(extension.serviceWorker, options?.storage)
    })
  },
})
export { expect }

export async function settle(page: Page, ms = 250) {
  await page.evaluate(() => Promise.all(document.getAnimations({ subtree: true } as GetAnimationsOptions).filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => undefined)))).catch(() => undefined)
  await page.waitForTimeout(ms)
}

export function outPath(name: string) {
  fs.mkdirSync(OUT, { recursive: true })
  return path.join(OUT, name)
}

/** Appends probe output to a JSON-lines log for later reading. */
export function logProbe(label: string, data: unknown) {
  fs.mkdirSync(OUT, { recursive: true })
  fs.appendFileSync(path.join(OUT, 'probe-log.jsonl'), JSON.stringify({ label, data }) + '\n')
}
