import { test as base, expect } from '../helpers/testFixtures.ts'
import type { BrowserContext, CDPSession, Route, Worker } from '@playwright/test'
import { chromium } from '@playwright/test'
import { closeExtensionContext, extensionIdFromWorker, EXTENSION_DIST_DIR, waitForExtensionServiceWorker } from '../helpers/extensionContext.ts'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Spec-local launch override: application hosts are DNS-blocked before the
// first worker can execute. Route fulfill serves fixture responses locally.
// No shared launch helper or owner Chrome profile is changed.
const test = base.extend({
  extension: async ({}, use, info) => {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-worker-restart-e2e-'))
    const videoDir = info.outputPath('disposable-videos')
    fs.mkdirSync(videoDir, { recursive: true })
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium', headless: true,
      args: [`--disable-extensions-except=${EXTENSION_DIST_DIR}`, `--load-extension=${EXTENSION_DIST_DIR}`,
        '--disable-blink-features=AutomationControlled', '--host-resolver-rules=MAP * ~NOTFOUND'],
      viewport: { width: 1440, height: 900 }, recordVideo: { dir: videoDir, size: { width: 1440, height: 900 } },
    })
    const serviceWorker = await waitForExtensionServiceWorker(context)
    const launched = { context, page: context.pages()[0] ?? await context.newPage(), userDataDir,
      extensionId: extensionIdFromWorker(serviceWorker), serviceWorker, videoDir }
    try { await use(launched) }
    finally { await closeExtensionContext(launched, { retainVideoDir: true }) }
  },
})

// All credentials and IDs in this file are synthetic, disposable-profile fixtures.
const API = 'https://api.streampulse.stream'
type Call = { at: number; method: string; path: string; body: unknown }
type Version = { versionId: string; registrationId: string; scriptURL: string; runningStatus: string }
type Registration = { registrationId: string; scopeURL: string }
type Trace = { startedAt: number; calls: Call[]; lifecycle: unknown[] }
type WorkerExecution = { evaluate<T>(fn: () => T | Promise<T>): Promise<T> }
function call(route: Route, trace: Trace, bearer: string | null): Call {
  const request = route.request()
  expect(request.headers().cookie).toBeUndefined()
  expect(request.headers().authorization ?? null).toBe(bearer ? `Bearer ${bearer}` : null)
  const entry: Call = { at: Date.now(), method: request.method(), path: new URL(request.url()).pathname,
    body: request.postData() ? request.postDataJSON() : null }
  trace.calls.push(entry)
  return entry
}
async function targetRuntime(cdp: CDPSession, targetId: string, trace: Trace) {
  let sessionId = '', counter = 0
  const contexts = new Map<number, { id: number; uniqueId: string; auxData?: { isDefault?: boolean } }>()
  const pending = new Map<number, { resolve: (value: any) => void; reject: (reason: Error) => void; timer: ReturnType<typeof setTimeout> }>()
  const receive = (event: { sessionId: string; message: string }) => {
    if (event.sessionId !== sessionId) return
    const message = JSON.parse(event.message)
    if (message.id) {
      const request = pending.get(message.id)
      if (request) {
        pending.delete(message.id); clearTimeout(request.timer)
        if (message.error) request.reject(new Error(message.error.message))
        else request.resolve(message.result)
      }
    } else if (message.method === 'Runtime.executionContextCreated') {
      const context = message.params.context
      contexts.set(context.id, context)
      trace.lifecycle.push({ at: Date.now(), event: 'execution-context-created', targetId, sessionId,
        id: context.id, uniqueId: context.uniqueId })
    } else if (message.method === 'Runtime.executionContextDestroyed') {
      contexts.delete(message.params.executionContextId)
      trace.lifecycle.push({ at: Date.now(), event: 'execution-context-destroyed', targetId,
        executionContextId: message.params.executionContextId, uniqueId: message.params.executionContextUniqueId })
    } else if (message.method === 'Runtime.executionContextsCleared') {
      contexts.clear()
      trace.lifecycle.push({ at: Date.now(), event: 'execution-contexts-cleared', targetId, sessionId })
    }
  }
  cdp.on('Target.receivedMessageFromTarget', receive)
  sessionId = (await cdp.send('Target.attachToTarget', { targetId, flatten: false })).sessionId
  const send = async (method: string, params: Record<string, unknown> = {}) => {
    const id = ++counter
    const result = new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Disposable worker CDP timeout: ${method}`)) }, 15_000)
      pending.set(id, { resolve, reject, timer })
    })
    try {
      await cdp.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method, params }) })
    } catch (error) {
      const request = pending.get(id)
      if (request) { clearTimeout(request.timer); pending.delete(id) }
      throw error
    }
    return result
  }
  await send('Runtime.enable')
  await expect.poll(() => [...contexts.values()].find(context => context.auxData?.isDefault !== false)).toBeTruthy()
  const executionContext = [...contexts.values()].find(context => context.auxData?.isDefault !== false)!
  expect(executionContext.uniqueId).toBeTruthy()
  const worker: WorkerExecution = { async evaluate<T>(fn: () => T | Promise<T>): Promise<T> {
    const result = await send('Runtime.evaluate', { expression: `(${fn.toString()})()`,
      contextId: executionContext.id, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
    return result.result.value as T
  } }
  const detach = async () => {
    cdp.off('Target.receivedMessageFromTarget', receive)
    await cdp.send('Target.detachFromTarget', { sessionId }).catch(() => undefined)
  }
  const evaluateInUniqueContext = (uniqueContextId: string) => send('Runtime.evaluate', {
    expression: 'true', uniqueContextId, returnByValue: true })
  return { worker, executionContext, detach, evaluateInUniqueContext }
}
async function restart(context: BrowserContext, page: import('@playwright/test').Page, old: Worker, trace: Trace): Promise<{ worker: WorkerExecution; cdp: CDPSession }> {
  const cdp = await context.newCDPSession(page)
  const versions = new Map<string, Version>(), registrations = new Map<string, Registration>()
  cdp.on('ServiceWorker.workerVersionUpdated', event => {
    for (const version of event.versions as Version[]) {
      versions.set(version.versionId, version)
      if (version.scriptURL === old.url()) trace.lifecycle.push({ at: Date.now(), event: 'version', ...version })
    }
  })
  cdp.on('ServiceWorker.workerRegistrationUpdated', event => {
    for (const registration of event.registrations as Registration[]) registrations.set(registration.registrationId, registration)
  })
  await cdp.send('ServiceWorker.enable')
  await expect.poll(() => [...versions.values()].find(value => value.scriptURL === old.url() && value.runningStatus === 'running')).toBeTruthy()
  const version = [...versions.values()].find(value => value.scriptURL === old.url() && value.runningStatus === 'running')!
  const targets = await cdp.send('Target.getTargets')
  const oldTarget = targets.targetInfos.find((target: { type: string; url: string }) => target.type === 'service_worker' && target.url === old.url())
  expect(oldTarget).toBeTruthy()
  if (!oldTarget) throw new Error('Packaged worker target is missing')
  const marker = await old.evaluate(() => {
    const root = globalThis as unknown as { __restartExecutionMarker?: string }
    root.__restartExecutionMarker = crypto.randomUUID()
    return root.__restartExecutionMarker
  })
  const oldRuntime = await targetRuntime(cdp, oldTarget.targetId, trace)
  let closedAt = 0
  old.once('close', () => { closedAt = Date.now() })
  trace.lifecycle.push({ at: Date.now(), event: 'stop-command', targetId: oldTarget.targetId, versionId: version.versionId, marker })
  await cdp.send('ServiceWorker.stopWorker', { versionId: version.versionId })
  await expect.poll(() => versions.get(version.versionId)?.runningStatus).toBe('stopped')
  // Chromium can retain a stopped extension debugger target. Explicitly remove
  // that disposable target too; never infer a restart from the Playwright handle.
  const stoppedTargets = (await cdp.send('Target.getTargets')).targetInfos
  if (stoppedTargets.some((target: { targetId: string }) => target.targetId === oldTarget.targetId)) {
    const result = await cdp.send('Target.closeTarget', { targetId: oldTarget.targetId })
    expect(result.success).toBe(true)
    trace.lifecycle.push({ at: Date.now(), event: 'stopped-debugger-target-closed', targetId: oldTarget.targetId })
  }
  await expect.poll(async () => (await cdp.send('Target.getTargets')).targetInfos.some((target: { targetId: string }) => target.targetId === oldTarget.targetId)).toBe(false)
  trace.lifecycle.push({ at: Date.now(), event: 'old-worker-stopped-and-target-removed', playwrightCloseNotifiedAt: closedAt || null })
  await oldRuntime.detach()
  const scopeURL = registrations.get(version.registrationId)?.scopeURL
  expect(scopeURL).toBe(`chrome-extension://${new URL(old.url()).hostname}/`)
  if (!scopeURL) throw new Error('Packaged worker registration scope is missing')
  await cdp.send('ServiceWorker.startWorker', { scopeURL })
  await expect.poll(() => versions.get(version.versionId)?.runningStatus).toBe('running')
  const current = (await cdp.send('Target.getTargets')).targetInfos.find((target: { type: string; url: string }) => target.type === 'service_worker' && target.url === old.url())
  if (!current) throw new Error('New packaged worker target is missing')
  // Chromium reuses extension worker target IDs across stop/start. A changed
  // Runtime uniqueId and absent old global prove distinct execution instead.
  const fresh = await targetRuntime(cdp, current.targetId, trace)
  expect(fresh.executionContext.uniqueId).not.toBe(oldRuntime.executionContext.uniqueId)
  let refusal = ''
  try { await fresh.evaluateInUniqueContext(oldRuntime.executionContext.uniqueId) } catch (error) { refusal = String(error) }
  expect(refusal).toMatch(/Cannot find context|uniqueContextId.*not found|Cannot find execution context/)
  trace.lifecycle.push({ at: Date.now(), event: 'old-execution-evaluation-refused-after-restart',
    oldExecutionId: oldRuntime.executionContext.uniqueId, reason: refusal })
  const execution = await fresh.worker.evaluate(() => {
    const root = globalThis as unknown as { __restartExecutionMarker?: string }
    const inherited = root.__restartExecutionMarker ?? null
    root.__restartExecutionMarker = crypto.randomUUID()
    return { inherited, marker: root.__restartExecutionMarker }
  })
  expect(execution.inherited).toBeNull()
  expect(execution.marker).not.toBe(marker)
  expect(current?.targetId).toBeTruthy()
  trace.lifecycle.push({ at: Date.now(), event: 'new-worker-execution-started', targetId: current.targetId,
    targetIdReused: current.targetId === oldTarget.targetId, oldExecutionId: oldRuntime.executionContext.uniqueId,
    newExecutionId: fresh.executionContext.uniqueId, ...execution })
  return { worker: fresh.worker, cdp }
}
test('a cold worker migrates the legacy device, rotates it privately and revokes it', async ({ extension }) => {
  const trace: Trace = { startedAt: Date.now(), calls: [], lifecycle: [] }
  const { page, context, serviceWorker } = extension
  const key = `deviceCredential:${API}`
  const legacy = { token: `spdev_${'a'.repeat(64)}`, principalId: 'c'.repeat(64), deviceId: `dev_${'b'.repeat(32)}`,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(), principalKind: 'device' }
  const rotated = { ...legacy, token: `spdev_${'d'.repeat(64)}` }
  let active = legacy
  await context.route(`${API}/v1/extension/me`, async route => {
    call(route, trace, active.token)
    await route.fulfill({ json: { principalId: active.principalId, deviceId: active.deviceId, principalKind: 'device',
      watchlistCount: 0, caps: { maxActiveChannels: 1, maxChannelsPerPrincipal: 1, maxDevicesPerPrincipal: 1,
        deviceEnrollmentRatePerHour: 1, watchRatePerMin: 1, backfillRatePerHour: 1 } } })
  })
  await context.route(`${API}/v1/extension/auth/device/rotate`, async route => {
    call(route, trace, legacy.token)
    active = rotated
    await route.fulfill({ json: rotated })
  })
  await context.route(`${API}/v1/extension/auth/device`, async route => {
    expect(route.request().method()).toBe('DELETE')
    call(route, trace, rotated.token)
    await route.fulfill({ status: 204 })
  })
  // A passive extension document gives us a trusted sender without starting
  // a settings screen that would make incidental status requests.
  await page.goto(`chrome-extension://${extension.extensionId}/manifest.json`)
  const status = (type: string) => page.evaluate(t => chrome.runtime.sendMessage({ type: t }), type)
  expect((await status('GET_DEVICE_AUTH_STATUS')).status.connected).toBe(false)
  // Recreate the previous release's storage state in the disposable profile.
  await serviceWorker.evaluate(async ({ key, legacy }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('pulse-account-private-v1', 1)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      const tx = db.transaction('account', 'readwrite')
      tx.objectStore('account').delete(key)
      await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error) })
    } finally { db.close() }
    await chrome.storage.local.set({ [key]: legacy, fixturePreference: true })
  }, { key, legacy })
  const fresh = await restart(context, page, serviceWorker, trace)
  try {
    const shared = () => page.evaluate(() => chrome.storage.local.get(null))
    await expect.poll(async () => key in await shared()).toBe(false)
    expect((await status('GET_DEVICE_AUTH_STATUS')).status.state).toBe('connected')
    expect((await status('ROTATE_DEVICE')).status.state).toBe('connected')
    const afterRotation = await shared()
    expect(afterRotation).toMatchObject({ fixturePreference: true, pulseDeviceCredentialRevision: expect.any(String) })
    expect(JSON.stringify(afterRotation)).not.toContain('spdev_')
    // Check visibility from the overlay's actual isolated world on a local fixture.
    const fixtureUrl = 'https://www.twitch.tv/fixturechan'
    await context.route(fixtureUrl, route => route.fulfill({ contentType: 'text/html', body: '<title>Storage fixture</title>' }))
    const twitch = await context.newPage()
    await twitch.goto(fixtureUrl)
    const visibility = await page.evaluate(async url => {
      const [tab] = await chrome.tabs.query({ url })
      if (tab?.id === undefined) throw new Error('Fixture tab missing')
      const [isolated] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'ISOLATED',
        func: async () => ({
          seesPrivateStore: (await indexedDB.databases()).some(db => db.name === 'pulse-account-private-v1'),
          sharedPreference: (await chrome.storage.local.get('fixturePreference')).fixturePreference,
        }) })
      return { trusted: (await indexedDB.databases()).some(db => db.name === 'pulse-account-private-v1'),
        isolated: isolated.result }
    }, fixtureUrl)
    expect(visibility).toEqual({ trusted: true, isolated: { seesPrivateStore: false, sharedPreference: true } })
    await twitch.close()
    expect((await status('REVOKE_DEVICE')).status.error).toBe('device_revoked')
    expect((await status('GET_DEVICE_AUTH_STATUS')).status.state).toBe('not_connected')
    const afterRevocation = await shared()
    expect(afterRevocation.pulseDeviceCredentialRevision).not.toBe(afterRotation.pulseDeviceCredentialRevision)
    expect(JSON.stringify(afterRevocation)).not.toContain('spdev_')
  } finally { await fresh.cdp.detach() }
})
