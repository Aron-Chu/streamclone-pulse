import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type BrowserContext, type Page, type Worker } from '@playwright/test'
import type { DefaultChartWindow, DensityPreference, ThemePreference } from '../../../src/shared/storage.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
export const EXTENSION_DIST_DIR = path.resolve(root, process.env.PULSE_EXTENSION_DIST_DIR || 'dist')
export const EXTENSION_MANIFEST_PATH = path.join(EXTENSION_DIST_DIR, 'manifest.json')

export interface ExtensionStorageSeed {
  backendUrl?: string
  overlayMode?: 'collapsed' | 'mini' | 'expanded'
  overlayPlacement?: 'bottom' | 'right' | 'sidebar' | 'hidden'
  sidebarTab?: 'chat' | 'pulse'
  autoUpdateEnabled?: boolean
  pollIntervalMs?: number
  /** Bound to the shipped union so a new accent cannot be unreachable here. */
  themePreference?: ThemePreference
  densityPreference?: DensityPreference
  chatClosedPulseDockEnabled?: boolean
  defaultChartWindow?: DefaultChartWindow
  /**
   * Legacy v1 migration flag (sticky → Full). Prefer v2 for new seeds.
   */
  defaultChartWindowMigratedToFullV1?: boolean
  /** When true, skips the one-time pre-v3→Full migration for this fixture. */
  defaultChartWindowMigratedToRecentV2?: boolean
  defaultChartWindowMigratedToFullV3?: boolean
  /** Defaults to true: specs see the panel as a returning reader does. */
  firstRunLineDismissed?: boolean
}

export interface LaunchedExtension {
  context: BrowserContext
  page: Page
  userDataDir: string
  extensionId: string
  serviceWorker: Worker
  /** Directory containing Playwright recordVideo output for this context. */
  videoDir: string
}

function assertDistPresent(): void {
  if (!fs.existsSync(EXTENSION_MANIFEST_PATH)) {
    throw new Error('Extension dist/ missing — run `npm run build` before extension e2e.')
  }
}

export async function launchExtensionContext(
  options?: {
    headless?: boolean
    userDataDir?: string
    viewport?: { width: number; height: number }
    deviceScaleFactor?: number
  },
): Promise<LaunchedExtension> {
  assertDistPresent()

  const userDataDir = options?.userDataDir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'sp-ext-e2e-'))
  const videoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-ext-video-'))
  const headless = options?.headless ?? process.env.PULSE_EXTENSION_HEADLESS === '1'
  const viewport = options?.viewport ?? { width: 1440, height: 900 }
  const deviceScaleFactor = options?.deviceScaleFactor ?? 1
  const browserChannel = process.env.PULSE_EXTENSION_BROWSER_CHANNEL?.trim() || undefined
  const browserExecutablePath = process.env.PULSE_EXTENSION_BROWSER_EXECUTABLE_PATH?.trim() || undefined

  const loadViaCdp = loadsExtensionViaCdp(browserChannel, browserExecutablePath)

  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: browserExecutablePath ? undefined : browserChannel,
    executablePath: browserExecutablePath,
    headless,
    // Playwright adds --disable-extensions by default; the command-line path
    // overrides it with --disable-extensions-except, the CDP path must drop it.
    ignoreDefaultArgs: loadViaCdp ? ['--disable-extensions'] : undefined,
    args: [
      ...(loadViaCdp
        ? ['--enable-unsafe-extension-debugging']
        : [`--disable-extensions-except=${EXTENSION_DIST_DIR}`, `--load-extension=${EXTENSION_DIST_DIR}`]),
      '--disable-blink-features=AutomationControlled',
      // A fixture run reaches no host at all: what a spec does not route has no
      // address. That covers a tab the extension opens with chrome.tabs.create
      // (it starts navigating before Playwright can route it), every purchase
      // and Customer Portal page, and Twitch's and the emote hosts' pictures,
      // so a run gives one answer with or without a network.
      '--host-resolver-rules=MAP * ~NOTFOUND',
    ],
    viewport,
    deviceScaleFactor,
    // Config use.video does not apply to manually launched persistent contexts.
    recordVideo: { dir: videoDir, size: viewport },
  })

  await showSeeThroughLook(context)
  if (loadViaCdp) await loadUnpackedExtensionViaCdp(context)

  const serviceWorker = await waitForExtensionServiceWorker(context)
  const extensionId = extensionIdFromWorker(serviceWorker)
  const page = context.pages()[0] ?? (await context.newPage())

  return { context, page, userDataDir, extensionId, serviceWorker, videoDir }
}

/**
 * With Windows' transparency switched off, Chrome asks pages for their solid
 * look, so a run on such a PC never sees the see-through one that GitHub's
 * runner and most viewers get. Every page asks for the see-through look here; a
 * spec that wants the solid one sets the feature again on its own CDP session.
 */
async function showSeeThroughLook(context: BrowserContext): Promise<void> {
  const show = async (page: Page) => {
    const session = await context.newCDPSession(page)
    await session.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'no-preference' }] })
  }
  // A page can close before the session opens.
  context.on('page', page => void show(page).catch(() => undefined))
  await Promise.all(context.pages().map(show))
}

/**
 * Branded Google Chrome (137+) ignores --load-extension, so a run on that
 * channel would never see the extension. Microsoft Edge 155 still honours the
 * switch (checked 2026-10-10), but takes the same path so both branded channels
 * load the same way if Edge follows Chrome. They load the unpacked
 * build through the CDP Extensions domain instead, which the browser exposes
 * only with --enable-unsafe-extension-debugging over Playwright's debugging
 * pipe. Chromium, Chrome for Testing and Brave (executable path) keep the
 * command-line switch.
 */
export function loadsExtensionViaCdp(channel: string | undefined, executablePath: string | undefined): boolean {
  return !executablePath && !!channel && /^(chrome|msedge)(-|$)/.test(channel)
}

export async function loadUnpackedExtensionViaCdp(context: BrowserContext): Promise<void> {
  const browser = context.browser()
  if (!browser) throw new Error('Persistent context has no browser handle for the CDP extension load')
  const session = await browser.newBrowserCDPSession()
  try {
    // Forward slashes: the browser rejects some backslash Windows paths here.
    await session.send('Extensions.loadUnpacked', { path: EXTENSION_DIST_DIR.split(path.sep).join('/') })
  } finally {
    await session.detach().catch(() => undefined)
  }
}

export async function waitForExtensionServiceWorker(
  context: BrowserContext,
  timeoutMs = 30_000,
): Promise<Worker> {
  const existing = context.serviceWorkers().find(sw => sw.url().startsWith('chrome-extension://'))
  if (existing) return existing

  return context.waitForEvent('serviceworker', {
    predicate: sw => sw.url().startsWith('chrome-extension://'),
    timeout: timeoutMs,
  })
}

export function extensionIdFromWorker(worker: Worker): string {
  const match = worker.url().match(/^chrome-extension:\/\/([^/]+)/)
  if (!match) throw new Error(`Could not parse extension id from ${worker.url()}`)
  return match[1]
}

export async function seedExtensionStorage(
  serviceWorker: Worker,
  seed: ExtensionStorageSeed = {},
): Promise<void> {
  const payload: Record<string, unknown> = {
    backendUrl: seed.backendUrl ?? 'https://api.streampulse.stream',
    localBackendOptIn: false,
    overlayMode: seed.overlayMode ?? 'expanded',
    overlayPlacement: seed.overlayPlacement ?? 'sidebar',
    sidebarTab: seed.sidebarTab ?? 'pulse',
    autoUpdateEnabled: seed.autoUpdateEnabled ?? true,
    pollIntervalMs: seed.pollIntervalMs ?? 60_000,
    themePreference: seed.themePreference ?? 'white',
    densityPreference: seed.densityPreference ?? 'comfortable',
    chatClosedPulseDockEnabled: seed.chatClosedPulseDockEnabled ?? false,
    defaultChartWindow: seed.defaultChartWindow ?? 'full',
    keepLocalCache: true,
    firstRunLineDismissed: seed.firstRunLineDismissed ?? true,
  }

  if (seed.defaultChartWindowMigratedToFullV1 === true) {
    payload.defaultChartWindowMigratedToFullV1 = true
  }
  if (seed.defaultChartWindowMigratedToRecentV2 === true) {
    payload.defaultChartWindowMigratedToRecentV2 = true
    payload.defaultChartWindowMigratedToFullV1 = true
    payload.defaultChartWindowMigratedToFullV3 = true
  }
  if (seed.defaultChartWindowMigratedToFullV3 === true) {
    payload.defaultChartWindowMigratedToFullV3 = true
  }

  await serviceWorker.evaluate(async storage => {
    await chrome.storage.sync.set(storage)
  }, payload)
}

export async function readExtensionStorage(
  serviceWorker: Worker,
  keys?: string[],
): Promise<Record<string, unknown>> {
  return serviceWorker.evaluate(async keyList => {
    if (!keyList?.length) return chrome.storage.sync.get(null)
    return chrome.storage.sync.get(keyList)
  }, keys)
}

/**
 * Simulate browser restart: close the persistent context and reopen the same
 * user-data dir so chrome.storage.sync and the unpacked extension reload.
 * Timing budget: up to 30s for the new service worker after relaunch.
 */
export async function relaunchExtensionContext(
  previous: LaunchedExtension,
): Promise<LaunchedExtension> {
  const { userDataDir, videoDir } = previous
  await previous.context.close().catch(() => undefined)
  fs.rmSync(videoDir, { recursive: true, force: true })
  return launchExtensionContext({ userDataDir })
}

export async function closeExtensionContext(
  launched: LaunchedExtension,
  options?: { retainUserDataDir?: boolean; retainVideoDir?: boolean },
): Promise<void> {
  await launched.context.close().catch(() => undefined)
  const removeQuietly = (dir: string) => {
    try {
      fs.rmSync(dir, { recursive: true, force: true })
    } catch (err) {
      // Windows often locks Chromium profile/video dirs briefly after close.
      const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : ''
      if (code !== 'EPERM' && code !== 'EBUSY') throw err
    }
  }
  if (!options?.retainUserDataDir) {
    removeQuietly(launched.userDataDir)
  }
  if (!options?.retainVideoDir) {
    removeQuietly(launched.videoDir)
  }
}
