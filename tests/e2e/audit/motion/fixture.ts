import fs from 'node:fs'
import path from 'node:path'
import { test as base, expect } from '@playwright/test'
import { closeExtensionContext, launchExtensionContext, seedExtensionStorage, type ExtensionStorageSeed, type LaunchedExtension } from '../../helpers/extensionContext.ts'
import { installMockApi, type ApiScenario, type MockApiController } from '../../helpers/mockApi.ts'
import { installTwitchFixtures, type TwitchFixtureKind } from '../../helpers/mockTwitch.ts'

export const OUT = 'C:/Users/Aron/streampulse-sdlc/artifacts/extension-polish-audit-20261126/motion'
export const BLOCKED: string[] = []

export const test = base.extend<{
  extension: LaunchedExtension
  api: MockApiController
  prepare: (o?: { scenario?: ApiScenario; twitchKind?: TwitchFixtureKind; storage?: ExtensionStorageSeed }) => Promise<void>
}>({
  extension: async ({}, use) => {
    const launched = await launchExtensionContext()
    // Catch-all first: routes registered later (the mocks) take priority.
    await launched.context.route('**/*', route => {
      const u = route.request().url()
      // The extension's own packaged files (shadow.css) are local, not network.
      if (u.startsWith('chrome-extension://')) return route.continue()
      if (!u.startsWith('data:') && !u.startsWith('blob:')) BLOCKED.push(u)
      return route.abort()
    })
    await use(launched)
    fs.mkdirSync(OUT, { recursive: true })
    fs.writeFileSync(path.join(OUT, 'blocked-urls.json'), JSON.stringify([...new Set(BLOCKED)], null, 1))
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
