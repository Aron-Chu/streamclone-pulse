// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as react from 'react'
import { act } from 'react'
import * as jsx from 'react/jsx-runtime'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOSTED_CHUNK_FILES, injectHostedChunk, type ChunkScripting } from '../src/background/injectChunk.ts'
import { MESSAGE_SENDER_SCOPE } from '../src/background/pulseBroadcastTargets.ts'
import { sendBackgroundMessage } from '../src/content/bridge.ts'
import { getPrimaryVideo } from '../src/content/twitch.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { RECAP_SHARED_MODULES, RECAP_SHARED_PACKAGES, type RecapViews } from '../src/shared/recapContract.ts'
import { PulseOverviewChart } from '../src/ui/PulseOverviewChart.tsx'
import { PanelLeavesContext } from '../src/ui/panelLeaves.ts'
import type { PulsePayload } from '../src/shared/messages.ts'
import { contentScriptModules } from './helpers/contentGraph.ts'

// The worker injects every on-request script through one helper (src/background/injectChunk.ts).
const injectRecap = (scripting: ChunkScripting, sender: chrome.runtime.MessageSender) => injectHostedChunk(scripting, sender, 'RECAP_SCRIPT')
const RECAP_SCRIPT_FILE = HOSTED_CHUNK_FILES.RECAP_SCRIPT

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async () => ({ ok: false })),
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const tab = { id: 42 } as chrome.tabs.Tab
const contractKeys = [
  ...Object.values(RECAP_SHARED_PACKAGES),
  ...Object.values(RECAP_SHARED_MODULES).flatMap(exports => Object.values(exports)),
].sort()

/** A fresh copy of the loader, so each test starts with nothing asked for yet. */
async function freshLoader() {
  vi.resetModules()
  return import('../src/ui/lazyRecap.tsx')
}

function resetBridge() {
  vi.mocked(sendBackgroundMessage).mockReset()
  vi.mocked(sendBackgroundMessage).mockImplementation(async () => ({ ok: false }) as never)
}

afterEach(() => {
  delete globalThis.__pulseRecap
  delete globalThis.__pulseRecapHost
  resetBridge()
})

describe('Stream recap script', () => {
  it('injects the fixed script into the sender’s tab and frame, in the isolated world', async () => {
    const executeScript = vi.fn().mockResolvedValue([])
    expect(await injectRecap({ executeScript }, { id: 'ext', frameId: 3, tab })).toBe(true)
    expect(executeScript).toHaveBeenCalledWith({ target: { tabId: 42, frameIds: [3] }, world: 'ISOLATED', files: ['content/recap-best.js', 'content/recap.js'] })
    expect(RECAP_SCRIPT_FILE).toBe('content/recap.js')
  })

  it('injects nothing without a tab, and reports a failed injection instead of throwing', async () => {
    const executeScript = vi.fn().mockRejectedValue(new Error('Cannot access contents of the page'))
    expect(await injectRecap({ executeScript }, { id: 'ext' })).toBe(false)
    expect(executeScript).not.toHaveBeenCalled()
    expect(await injectRecap({ executeScript }, { id: 'ext', frameId: 0, tab })).toBe(false)
  })

  it('takes no file, tab or frame from the caller', () => {
    expect(parseBackgroundRequest({ type: 'RECAP_SCRIPT' })).toEqual({ type: 'RECAP_SCRIPT' })
    for (const extra of [{ files: ['evil.js'] }, { tabId: 1 }, { frameId: 3 }, { world: 'MAIN' }]) {
      expect(parseBackgroundRequest({ type: 'RECAP_SCRIPT', ...extra })).toBeNull()
    }
    expect(MESSAGE_SENDER_SCOPE.RECAP_SCRIPT).toBe('twitch-any')
  })
})

describe('Stream recap host', () => {
  it('hands over exactly what the contract lists, from the content script’s own modules', async () => {
    const { recapHost } = await import('../src/ui/lazyRecap.tsx')
    const host = recapHost()
    expect(Object.keys(host).sort()).toEqual(contractKeys)
    expect(host.react).toBe(react)
    expect(host.jsx).toBe(jsx)
    expect(host.send).toBe(sendBackgroundMessage)
    expect(host.getPrimaryVideo).toBe(getPrimaryVideo)
    expect(host.PanelLeavesContext).toBe(PanelLeavesContext)
    expect(host.PulseOverviewChart).toBe(PulseOverviewChart)
  })
})

describe('Stream recap loader', () => {
  const views = { StreamRecapSection: () => null, PastVodsSection: () => null } as unknown as RecapViews

  it('returns registered views without asking the worker', async () => {
    const { loadRecap } = await freshLoader()
    globalThis.__pulseRecap = views
    expect(await loadRecap()).toBe(views)
    expect(sendBackgroundMessage).not.toHaveBeenCalled()
  })

  it('hands the host over before it asks, and asks once however often it is called', async () => {
    const { loadRecap } = await freshLoader()
    vi.mocked(sendBackgroundMessage).mockImplementation(async () => {
      expect(globalThis.__pulseRecapHost).toBeDefined()
      globalThis.__pulseRecap = views
      return { type: 'RECAP_SCRIPT', ok: true }
    })
    const [first, second] = await Promise.all([loadRecap(), loadRecap()])
    expect(first).toBe(views)
    expect(second).toBe(views)
    expect(sendBackgroundMessage).toHaveBeenCalledTimes(1)
    expect(sendBackgroundMessage).toHaveBeenCalledWith({ type: 'RECAP_SCRIPT' })
  })

  it('reports a failed load as null and asks again next time', async () => {
    const { loadRecap } = await freshLoader()
    vi.mocked(sendBackgroundMessage).mockRejectedValueOnce(new Error('Extension context invalidated.'))
    expect(await loadRecap()).toBeNull()
    vi.mocked(sendBackgroundMessage).mockResolvedValueOnce({ type: 'RECAP_SCRIPT', ok: false })
    expect(await loadRecap()).toBeNull()
    expect(sendBackgroundMessage).toHaveBeenCalledTimes(2)
  })
})

describe('the panel while content/recap.js loads', () => {
  let node: HTMLDivElement
  let view: Root
  const payload = { login: 'fixturechan', isLive: false, tracking: true, rollups: [], lanes: { composite: [], chat: [], seventv: [] }, recap: null } as unknown as PulsePayload
  const recapProps = { payload, backendUrl: 'https://api.streampulse.stream', isLive: false, onJump: () => ({ ok: true }) as never, onAnalytics: () => {} }
  const vodProps = { login: 'fixturechan', backendUrl: 'https://api.streampulse.stream', channelOffline: true }
  const stubViews = {
    StreamRecapSection: () => <p>the recap</p>,
    PastVodsSection: () => <p>the past streams</p>,
  } as unknown as RecapViews

  beforeEach(() => {
    node = document.createElement('div')
    document.body.append(node)
    view = createRoot(node)
  })

  afterEach(() => {
    act(() => view.unmount())
    node.remove()
  })

  async function render(element: react.ReactElement) {
    await act(async () => { view.render(element) })
    await act(async () => {})
  }

  it('shows the recap’s loading card until the script is in, then the recap', async () => {
    const { LazyStreamRecap } = await freshLoader()
    let finish!: () => void
    vi.mocked(sendBackgroundMessage).mockImplementation(() => new Promise(done => {
      finish = () => {
        globalThis.__pulseRecap = stubViews
        done({ type: 'RECAP_SCRIPT', ok: true } as never)
      }
    }))
    await render(<LazyStreamRecap {...recapProps} uiState="ready" />)
    expect(node.querySelector('[aria-label="Loading stream recap"]')).not.toBeNull()
    expect(node.textContent).toContain('Stream recap')
    await act(async () => finish())
    expect(node.textContent).toBe('the recap')
  })

  it('shows the unavailable card with Retry when the script can’t load, and Retry asks again', async () => {
    const { LazyStreamRecap } = await freshLoader()
    await render(<LazyStreamRecap {...recapProps} uiState="ready" />)
    expect(node.textContent).toContain('Stream recap is unavailable right now.')
    vi.mocked(sendBackgroundMessage).mockImplementation(async () => {
      globalThis.__pulseRecap = stubViews
      return { type: 'RECAP_SCRIPT', ok: true } as never
    })
    await act(async () => node.querySelector<HTMLButtonElement>('.pulse-sr-retry')!.click())
    await act(async () => {})
    expect(node.textContent).toBe('the recap')
  })

  it('draws loading, error and empty without the script, and nothing while live', async () => {
    const { LazyStreamRecap } = await freshLoader()
    await render(<LazyStreamRecap {...recapProps} uiState="empty" />)
    expect(node.textContent).toContain('No recap yet.')
    await render(<LazyStreamRecap {...recapProps} uiState="error" pollError="pulse_timeout" />)
    expect(node.querySelector('.pulse-sr-state')).not.toBeNull()
    await render(<LazyStreamRecap {...recapProps} uiState="loading" />)
    expect(node.querySelector('[aria-label="Loading stream recap"]')).not.toBeNull()
    vi.mocked(sendBackgroundMessage).mockClear()
    await render(<LazyStreamRecap {...recapProps} isLive uiState="ready" />)
    expect(node.innerHTML).toBe('')
  })

  it('shows Past streams loading until the script is in, and its failed-load state when it can’t load', async () => {
    const { LazyPastVods } = await freshLoader()
    await render(<LazyPastVods {...vodProps} />)
    expect(node.querySelector('[data-past-vods-state="error"]')).not.toBeNull()
    expect(node.textContent).toContain("Couldn't load stream history")
    expect(node.querySelector('a.pulse-pv-empty-action')?.getAttribute('href')).toBeTruthy()
    vi.mocked(sendBackgroundMessage).mockImplementation(async () => {
      globalThis.__pulseRecap = stubViews
      return { type: 'RECAP_SCRIPT', ok: true } as never
    })
    await act(async () => node.querySelector<HTMLButtonElement>('button.pulse-pv-empty-action')!.click())
    await act(async () => {})
    expect(node.textContent).toBe('the past streams')
  })

  it('shows Past streams’ loading card while the script is on its way', async () => {
    const { LazyPastVods } = await freshLoader()
    vi.mocked(sendBackgroundMessage).mockImplementation(() => new Promise(() => {}))
    await render(<LazyPastVods {...vodProps} />)
    expect(node.querySelector('.pulse-pv-loading')).not.toBeNull()
    expect(node.textContent).toContain('Past streams')
    expect(node.textContent).toContain('Recent broadcasts')
  })
})

/** Runtime imports of a source file, resolved to repo files (relative paths and the two in-repo packages). */
function runtimeImports(file: string): string[] {
  const source = readFileSync(file, 'utf8')
  const found: string[] = []
  const statement = /(?:^|\n)\s*(?:import|export)\s+(type\s+)?([^'";]*?)\s*from\s*['"]([^'"]+)['"]/g
  for (const [, typeOnly, clause, path] of source.matchAll(statement)) {
    if (typeOnly) continue
    const names = /^\{([^}]*)\}$/.exec(clause.trim())?.[1].split(',').map(part => part.trim()).filter(Boolean)
    if (names && names.length && names.every(name => name.startsWith('type '))) continue
    if (path === '@streampulse/pulse-core') found.push(resolve(root, 'packages/pulse-core/src/index.ts'))
    else if (path === '@streampulse/pulse-charts') found.push(resolve(root, 'packages/pulse-charts/src/extension.ts'))
    else if (path.startsWith('.')) found.push(resolve(dirname(file), path))
  }
  return found
    .map(target => [target, `${target}.ts`, `${target}.tsx`, resolve(target, 'index.ts')].find(c => existsSync(c) && /\.tsx?$/.test(c)))
    .filter((hit): hit is string => !!hit)
}

/** Lazily built formatters: a second copy only builds its own once. */
const HARMLESS_STATE = new Set(['packages/pulse-core/src/momentWords.ts'])

describe('content/recap.js keeps one copy of everything with state', () => {
  it('bundles only modules that hold no state; components, contexts, caches and the bridge come from the host', () => {
    const shared = new Set(Object.keys(RECAP_SHARED_MODULES))
    const seen = new Set<string>()
    const queue = [resolve(root, 'src/content/recap.ts')]
    while (queue.length) {
      const file = queue.pop()!
      const rel = file.slice(root.length + 1).replaceAll('\\', '/')
      if (seen.has(rel) || shared.has(rel)) continue
      seen.add(rel)
      queue.push(...runtimeImports(file))
    }
    const stateful = [...seen].filter(rel => {
      if (HARMLESS_STATE.has(rel)) return false
      const source = readFileSync(resolve(root, rel), 'utf8')
      return /createContext\(|^(?:export\s+)?(?:let|var)\s|^(?:export\s+)?const\s+\w+\s*(?::[^=]+)?=\s*new\s+(?:Map|WeakMap|WeakSet)\b|^\S.*addEventListener\(/m.test(source)
    })
    expect(stateful).toEqual([])
    expect(seen).toContain('src/ui/StreamRecapSection.tsx')
    expect(seen).toContain('src/ui/PastVodsSection.tsx')
  })

  it('the content script reaches the recap only through the injected script', () => {
    const graph = contentScriptModules()
    expect(graph).toContain('src/ui/lazyRecap.tsx')
    // GamesPlayedStrip is no longer recap-only: the live panel's Games played
    // tiles use it too. It holds no module state, so recap.js keeping its own
    // copy is harmless (the test above still checks that).
    expect(graph).toContain('src/ui/StreamActivityChartHeader.tsx')
    expect(RECAP_SHARED_MODULES['src/ui/StreamActivityChartHeader.tsx'].ChartLineSwitches).toBe('ChartLineSwitches')
    const moved = ['src/ui/StreamRecapSection.tsx', 'src/ui/RecapTimelineChart.tsx', 'src/ui/PastVodsSection.tsx', 'src/ui/recapChartPrep.ts', 'src/hooks/useVodPlayhead.ts', 'src/content/recap.ts']
    expect(graph.filter(file => moved.includes(file))).toEqual([])
  })

  it('in a build, recap.js carries the views and takes React and shared state from twitch.js', () => {
    const contentBundle = resolve(root, 'dist/content/twitch.js')
    // Unit tests run before `npm run build` in CI; with no build there is nothing to inspect.
    if (!existsSync(contentBundle)) return
    const recapBundle = resolve(root, 'dist/content/recap.js')
    expect(existsSync(recapBundle), 'dist/content/recap.js is missing from a build that has twitch.js').toBe(true)
    const content = readFileSync(contentBundle, 'utf8')
    const recap = readFileSync(recapBundle, 'utf8')
    for (const marker of ['Peak viewers', 'Open all stream history']) {
      expect(content.includes(marker), `twitch.js must not contain ${marker}`).toBe(false)
      expect(recap.includes(marker), `recap.js must contain ${marker}`).toBe(true)
    }
    expect(content).toContain('RECAP_SCRIPT')
    expect(content).toContain('__pulseRecapHost')
    expect(recap).toContain('__pulseRecap')
    for (const copy of ['react.transitional.element', '__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE', 'Receiving end does not exist']) {
      expect(recap.includes(copy), `recap.js must not bundle ${copy}`).toBe(false)
    }
    // recap-best.js, fetched beside it, reads the same host.
    const both = recap + readFileSync(resolve(root, 'dist/content/recap-best.js'), 'utf8')
    const reads = [...new Set([...both.matchAll(/__pulseRecapHost\.(\w+)/g)].map(match => match[1]))].sort()
    expect(reads).toEqual(contractKeys)
    expect(recap).not.toMatch(/\bimport\s*\(|\bfrom\s*['"]|chunks\//)
  })
})
