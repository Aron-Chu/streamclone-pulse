// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { HOSTED_CHUNK_FILES, injectHostedChunk } from '../src/background/injectChunk.ts'
import { MESSAGE_SENDER_SCOPE } from '../src/background/pulseBroadcastTargets.ts'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import { ISLANDS_SHARED_MODULES } from '../src/shared/islandsContract.ts'
import type { PulsePayload } from '../src/shared/messages.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { PanelIslands } from '../src/ui/PanelIslands.tsx'
import { contentScriptModules } from './helpers/contentGraph.ts'

vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: vi.fn(async () => ({ ok: true })) }))

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const payload = { login: 'demo', isLive: true, tracking: true, currentOffsetSeconds: 0, rollups: [], lanes: { composite: [], chat: [], seventv: [] }, recap: null } as PulsePayload

describe('the islands script (content/islands.js)', () => {
  it('injects the fixed script into the sender’s tab and frame, in the isolated world', async () => {
    const executeScript = vi.fn().mockResolvedValue([])
    expect(await injectHostedChunk({ executeScript }, { id: 'ext', frameId: 0, tab: { id: 4 } as chrome.tabs.Tab }, 'ISLANDS_SCRIPT')).toBe(true)
    expect(executeScript).toHaveBeenCalledWith({ target: { tabId: 4, frameIds: [0] }, world: 'ISOLATED', files: ['content/islands.js'] })
    expect(HOSTED_CHUNK_FILES.ISLANDS_SCRIPT).toBe('content/islands.js')
  })

  it('takes no file, tab or frame from the caller, and only Twitch pages ask', () => {
    expect(parseBackgroundRequest({ type: 'ISLANDS_SCRIPT' })).toEqual({ type: 'ISLANDS_SCRIPT' })
    expect(parseBackgroundRequest({ type: 'ISLANDS_SCRIPT', files: ['evil.js'] })).toBeNull()
    expect(MESSAGE_SENDER_SCOPE.ISLANDS_SCRIPT).toBe('twitch-any')
  })

  it('stays out of the content script, which reaches it only through the injected script', () => {
    const graph = contentScriptModules()
    expect(graph).toContain('src/ui/PanelIslands.tsx')
    expect(graph.filter(file => file.startsWith('src/ui/islands/Islands') || file === 'src/content/islands.ts')).toEqual([])
    // The "× usual" chip's arithmetic is the one piece of the model twitch.js carries.
    expect(graph).toContain('src/ui/islands/islandsModel.ts')
  })

  it('shares by path only modules that exist', () => {
    for (const file of Object.keys(ISLANDS_SHARED_MODULES)) expect(existsSync(resolve(root, file)), file).toBe(true)
  })

  it('asks for the script only once an extra is on the panel', async () => {
    const host = document.createElement('div')
    const reactRoot = createRoot(host)
    const send = vi.mocked(sendBackgroundMessage)
    await act(async () => reactRoot.render(<PanelIslands shown={[]} payload={payload} backendUrl="" />))
    expect(send.mock.calls.filter(([message]) => message.type === 'ISLANDS_SCRIPT')).toHaveLength(0)
    expect(host.innerHTML).toBe('')
    // The worker's injection registers the view; the host object is handed over before the ask.
    send.mockImplementation(async message => {
      if (message.type === 'ISLANDS_SCRIPT') {
        expect(globalThis.__pulseIslandsHost).toMatchObject({ send: sendBackgroundMessage })
        globalThis.__pulseIslands = vi.fn(({ shown }: { shown: readonly string[] }) => <p>{shown.join()}</p>) as never
      }
      return { ok: true } as never
    })
    await act(async () => reactRoot.render(<PanelIslands shown={['usual']} payload={payload} backendUrl="" />))
    for (let i = 0; i < 3; i += 1) await act(async () => { await Promise.resolve() })
    expect(send.mock.calls.filter(([message]) => message.type === 'ISLANDS_SCRIPT')).toHaveLength(1)
    expect(host.textContent).toBe('usual')
    act(() => reactRoot.unmount())
    delete (globalThis as { __pulseIslands?: unknown }).__pulseIslands
  })

  it('in a build, islands.js takes React and the live stats from twitch.js', () => {
    const contentBundle = resolve(root, 'dist/content/twitch.js')
    const chunkPath = resolve(root, 'dist/content/islands.js')
    if (!existsSync(contentBundle) || !existsSync(chunkPath)) return
    const chunk = readFileSync(chunkPath, 'utf8')
    expect(chunk).toContain('__pulseIslandsHost')
    expect(chunk).toContain('Stream calendar')
    expect(chunk.includes('react.transitional.element')).toBe(false)
    expect(chunk.includes('viewerLatest')).toBe(false)
    expect(readFileSync(contentBundle, 'utf8')).toContain('ISLANDS_SCRIPT')
    expect(readFileSync(contentBundle, 'utf8').includes('Will it last?')).toBe(false)
  })
})
