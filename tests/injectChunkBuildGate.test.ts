import { afterEach, describe, expect, it, vi } from 'vitest'
import { BUILD_CHANGED_NOTE, injectChunk, packagedBuildMatches, readPackagedBuildId } from '../src/background/injectChunk.ts'
import { onContextInvalidated, sendBackgroundMessage } from '../src/content/bridge.ts'
import { buildChange } from '../src/shared/backgroundResponse.ts'
import { askForHostedChunk } from '../src/ui/hostedChunk.ts'

/**
 * Chrome keeps a loaded unpacked extension's worker and content/twitch.js until
 * it is reloaded, but each on-request script is read from disk when injected.
 * A build copied over the folder without a reload once paired a new
 * content/recap.js with the old content/twitch.js, and React error #130 replaced
 * the whole panel (3 Dec 2026). The worker now refuses to inject across builds.
 */
const sender = { id: 'ext', frameId: 0, tab: { id: 42 } as chrome.tabs.Tab }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('packagedBuildMatches', () => {
  it('is true when the folder holds the running build', async () => {
    expect(await packagedBuildMatches('dev-a-dirty-1', async () => 'dev-a-dirty-1')).toBe(true)
  })

  it('is false, with a console line saying what to reload, when the folder holds another build', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await packagedBuildMatches('dev-a-dirty-1', async () => 'dev-b-dirty-2')).toBe(false)
    expect(error).toHaveBeenCalledOnce()
    expect(String(error.mock.calls[0][0])).toMatch(/dev-b-dirty-2.*dev-a-dirty-1.*Reload StreamPulse at chrome:\/\/extensions/)
  })

  it('is true when either build is unknown, so a store package (no extension-target.json) never refuses', async () => {
    const read = vi.fn(async () => 'dev-b-dirty-2')
    expect(await packagedBuildMatches(null, read)).toBe(true)
    expect(read).not.toHaveBeenCalled()
    expect(await packagedBuildMatches('dev-a-dirty-1', async () => null)).toBe(true)
  })
})

describe('readPackagedBuildId', () => {
  const stubRuntime = () => vi.stubGlobal('chrome', { runtime: { getURL: (path: string) => `chrome-extension://ext/${path}` } })

  it('reads buildId from extension-target.json without the HTTP cache', async () => {
    stubRuntime()
    const fetch = vi.fn(async () => new Response(JSON.stringify({ buildId: 'dev-a-dirty-1', target: 'chrome' })))
    vi.stubGlobal('fetch', fetch)
    expect(await readPackagedBuildId()).toBe('dev-a-dirty-1')
    expect(fetch).toHaveBeenCalledExactlyOnceWith('chrome-extension://ext/extension-target.json', { cache: 'no-store' })
  })

  it('is null when the file is missing, unreadable or has no build', async () => {
    stubRuntime()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })))
    expect(await readPackagedBuildId()).toBeNull()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    expect(await readPackagedBuildId()).toBeNull()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not json')))
    expect(await readPackagedBuildId()).toBeNull()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ buildId: '' }))))
    expect(await readPackagedBuildId()).toBeNull()
  })

  it('reads nothing in a store install (its manifest has an update_url), which leaves the file out', async () => {
    vi.stubGlobal('chrome', { runtime: {
      getURL: (path: string) => `chrome-extension://ext/${path}`,
      getManifest: () => ({ version: '0.3.0', update_url: 'https://clients2.google.com/service/update2/crx' }),
    } })
    const fetch = vi.fn(async () => new Response(JSON.stringify({ buildId: 'dev-a-dirty-1' })))
    vi.stubGlobal('fetch', fetch)
    expect(await readPackagedBuildId()).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('injectChunk across builds', () => {
  it('injects when the builds match', async () => {
    const executeScript = vi.fn().mockResolvedValue([{ result: undefined }])
    expect(await injectChunk({ executeScript }, sender, 'content/recap.js', async () => true)).toBe(true)
    expect(executeScript).toHaveBeenCalledOnce()
  })

  it("injects nothing and reports 'stale' when the folder holds another build", async () => {
    const executeScript = vi.fn().mockResolvedValue([{ result: undefined }])
    expect(await injectChunk({ executeScript }, sender, 'content/recap.js', async () => false)).toBe('stale')
    expect(executeScript).not.toHaveBeenCalled()
  })

  it('does not read the folder for a sender without a tab', async () => {
    const buildMatches = vi.fn(async () => true)
    const executeScript = vi.fn()
    expect(await injectChunk({ executeScript }, { id: 'ext' }, 'content/recap.js', buildMatches)).toBe(false)
    expect(buildMatches).not.toHaveBeenCalled()
  })
})

describe('the panel after a refusal across builds', () => {
  const reply = (answer: object) => vi.stubGlobal('chrome', { runtime: { id: 'ext', sendMessage: vi.fn(async () => answer) } })
  afterEach(() => { delete buildChange.note })

  it("keeps the worker's refusal local to the chunk and continues live requests", async () => {
    const listener = vi.fn()
    onContextInvalidated(listener)
    reply({ type: 'RECAP_SCRIPT', ok: false, buildNote: BUILD_CHANGED_NOTE })
    await askForHostedChunk('RECAP_SCRIPT')
    reply({ type: 'PULSE', ok: true })
    expect(await sendBackgroundMessage({ type: 'GET_PULSE', login: 'fixturechan', watch: false })).toMatchObject({ ok: true })
    expect(listener).not.toHaveBeenCalled()
    expect(buildChange.note).toBe('Reload StreamPulse in your extensions page, then this tab.')
  })

  it('stays put after a plain failed injection', async () => {
    const listener = vi.fn()
    onContextInvalidated(listener)
    reply({ type: 'RECAP_SCRIPT', ok: false })
    await askForHostedChunk('RECAP_SCRIPT')
    expect(listener).not.toHaveBeenCalled()
    expect(buildChange.note).toBeUndefined()
  })
})
