// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadHubLive, type HubSnapshotDeps } from '../src/background/hubSnapshot.ts'
import { HOSTED_CHUNK_FILES, injectHostedChunk } from '../src/background/injectChunk.ts'
import { isSenderAuthorizedForMessage, MESSAGE_SENDER_SCOPE } from '../src/background/pulseBroadcastTargets.ts'
import { clearStreamerFeeds, fetchPublicFeed, latestMoment, loadYourStreamers, STREAMER_FEED_MS, STREAMER_FEEDS, type YourStreamersDeps } from '../src/background/yourStreamers.ts'
import { hubLiveChannels, type HubChannel, type HubLive } from '../src/shared/hubSnapshot.ts'
import type { PulsePayload } from '../src/shared/messages.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { STREAMERS_SHARED_MODULES } from '../src/shared/streamersContract.ts'
import { TOP_SLOT_SHARED_MODULES, type AcrossTab } from '../src/shared/topSlotContract.ts'
import { normalizeYourStreamers, YOUR_STREAMERS_KEY, YOUR_STREAMERS_MAX, type StreamerRow } from '../src/shared/yourStreamers.ts'
import { Streamers } from '../src/ui/topSlot/Streamers.tsx'
import { contentScriptModules } from './helpers/contentGraph.ts'

const bridge = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: bridge.send }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MIN = 60_000
const onTab = vi.fn()

const live = (login: string, viewers: number, name = login): HubLive => ({ login, displayName: name, category: 'Just Chatting', viewers })

describe('content/streamers.js', () => {
  it('injects the fixed script into the sender’s tab and frame, and takes nothing from the caller', async () => {
    const executeScript = vi.fn().mockResolvedValue([])
    expect(HOSTED_CHUNK_FILES.STREAMERS_SCRIPT).toBe('content/streamers.js')
    expect(await injectHostedChunk({ executeScript }, { id: 'ext', frameId: 0, tab: { id: 3 } as chrome.tabs.Tab }, 'STREAMERS_SCRIPT')).toBe(true)
    expect(executeScript).toHaveBeenCalledWith({ target: { tabId: 3, frameIds: [0] }, world: 'ISOLATED', files: ['content/streamers.js'] })
    expect(parseBackgroundRequest({ type: 'STREAMERS_SCRIPT' })).toEqual({ type: 'STREAMERS_SCRIPT' })
    expect(parseBackgroundRequest({ type: 'STREAMERS_SCRIPT', files: ['evil.js'] })).toBeNull()
    expect(MESSAGE_SENDER_SCOPE.STREAMERS_SCRIPT).toBe('twitch-any')
  })

  it('takes one channel from the tab at most, never a list', () => {
    expect(parseBackgroundRequest({ type: 'YOUR_STREAMERS' })).toEqual({ type: 'YOUR_STREAMERS' })
    expect(parseBackgroundRequest({ type: 'YOUR_STREAMERS', login: 'Caedrel' })).toEqual({ type: 'YOUR_STREAMERS', login: 'caedrel' })
    expect(parseBackgroundRequest({ type: 'YOUR_STREAMERS', login: 'no spaces' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'YOUR_STREAMERS', login: 'caedrel', list: ['tarik'] })).toBeNull()
    expect(parseBackgroundRequest({ type: 'YOUR_STREAMERS', list: ['tarik'] })).toBeNull()
    expect(MESSAGE_SENDER_SCOPE.YOUR_STREAMERS).toBe('twitch-any')
  })

  it('answers a Twitch tab’s top frame or an extension page, nothing else', () => {
    const id = 'test-extension'
    for (const type of ['YOUR_STREAMERS', 'STREAMERS_SCRIPT']) {
      expect(isSenderAuthorizedForMessage(type, undefined, { id, frameId: 0, tab: { url: 'https://www.twitch.tv/caedrel' } }, id)).toBe(true)
      expect(isSenderAuthorizedForMessage(type, undefined, { id, url: `chrome-extension://${id}/popup/index.html` }, id)).toBe(true)
      for (const sender of [
        { id, frameId: 3, tab: { url: 'https://www.twitch.tv/caedrel' } },
        { id, frameId: 0, tab: { url: 'https://example.com/caedrel' } },
        { id: 'other-extension', frameId: 0, tab: { url: 'https://www.twitch.tv/caedrel' } },
      ]) expect(isSenderAuthorizedForMessage(type, undefined, sender, id)).toBe(false)
    }
  })

  it('stays out of the content script and top-slot.js, and takes only what the top’s host hands over', () => {
    const graph = contentScriptModules()
    expect(graph.filter(file => file.endsWith('Streamers.tsx') || file.endsWith('content/streamers.ts'))).toEqual([])
    const topSlot = readFileSync(resolve(root, 'src/ui/topSlot/TopSlot.tsx'), 'utf8')
    expect(topSlot).not.toMatch(/from '\.\/Streamers\.tsx'/)
    for (const [file, names] of Object.entries(STREAMERS_SHARED_MODULES)) {
      expect(TOP_SLOT_SHARED_MODULES).toHaveProperty([file])
      expect((TOP_SLOT_SHARED_MODULES as Record<string, Record<string, string>>)[file]).toMatchObject(names)
    }
  })

  const chunkPath = resolve(root, 'dist/content/streamers.js')
  const topPath = resolve(root, 'dist/content/top-slot.js')
  it.skipIf(!existsSync(chunkPath) || !existsSync(topPath))('in a build, streamers.js takes React from the top and twitch.js does not carry it', () => {
    const chunk = readFileSync(chunkPath, 'utf8')
    expect(chunk).toContain('__pulseTopSlotHost')
    expect(chunk).toContain('pulse-st-card')
    expect(chunk.includes('react.transitional.element')).toBe(false)
    expect(readFileSync(topPath, 'utf8')).not.toContain('pulse-st-card')
    expect(readFileSync(resolve(root, 'dist/content/twitch.js'), 'utf8')).not.toContain('pulse-st-card')
  })
})

describe('the list', () => {
  it('keeps valid logins once, in the order added, at most 50', () => {
    expect(normalizeYourStreamers(['Caedrel', 'tarik', 'caedrel', 'no spaces', 7, null])).toEqual(['caedrel', 'tarik'])
    expect(normalizeYourStreamers('caedrel')).toEqual([])
    const many = Array.from({ length: YOUR_STREAMERS_MAX + 3 }, (_, i) => `streamer${i}`)
    expect(normalizeYourStreamers(many)).toEqual(many.slice(3))
  })
})

describe('who is live', () => {
  afterEach(() => clearStreamerFeeds())

  const feed = (offsets: number[], extra: Record<string, unknown> = {}) => ({
    isLive: true, startedAt: '2026-12-02T10:00:00Z', vodId: '2001',
    peaks: offsets.map(offsetSeconds => ({ offsetSeconds, reasons: ['chat_spike'] })), ...extra,
  })

  const deps = (list: string[], channels: HubLive[], extra: Partial<YourStreamersDeps> = {}): YourStreamersDeps => {
    let kept: Awaited<ReturnType<YourStreamersDeps['read']>> = {}
    return {
      now: () => Date.parse('2026-12-02T11:00:00Z'),
      list: async () => list,
      live: async () => channels,
      feed: vi.fn(async () => feed([600, 1_800])),
      read: async () => structuredClone(kept),
      write: async value => { kept = structuredClone(value) },
      ...extra,
    }
  }

  it('lists the live ones busiest first and reads the busiest five feeds only', async () => {
    const list = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'gone']
    const channels = [live('a', 10), live('b', 70), live('c', 30), live('d', 60), live('e', 20), live('f', 50), live('g', 40), live('stranger', 999)]
    const d = deps(list, channels)
    const { live: rows } = await loadYourStreamers(undefined, d)
    expect(rows.map(row => row.login)).toEqual(['b', 'd', 'f', 'g', 'c', 'e', 'a'])
    expect(d.feed).toHaveBeenCalledTimes(STREAMER_FEEDS)
    expect(vi.mocked(d.feed).mock.calls.map(([login]) => login)).toEqual(['b', 'd', 'f', 'g', 'c'])
    expect(rows.filter(row => row.moment)).toHaveLength(STREAMER_FEEDS)
  })

  it('reads each feed at most once in two minutes, and says the watched channel’s display name', async () => {
    let now = Date.parse('2026-12-02T11:00:00Z')
    const d = deps(['caedrel'], [live('caedrel', 41_200, 'Caedrel')], { now: () => now })
    expect(await loadYourStreamers('caedrel', d)).toMatchObject({ here: 'Caedrel' })
    now += STREAMER_FEED_MS - 1
    await loadYourStreamers('caedrel', d)
    expect(d.feed).toHaveBeenCalledTimes(1)
    now += 1
    await loadYourStreamers(undefined, d)
    expect(d.feed).toHaveBeenCalledTimes(2)
    expect(await loadYourStreamers('nothere', d)).not.toHaveProperty('here')
  })

  it('keeps the two-minute limit when Chrome restarts the worker', async () => {
    let now = Date.parse('2026-12-02T11:00:00Z')
    const d = deps(['caedrel'], [live('caedrel', 41_200)], { now: () => now })
    const first = (await loadYourStreamers(undefined, d)).live[0].moment
    clearStreamerFeeds()
    now += STREAMER_FEED_MS - 1
    expect((await loadYourStreamers(undefined, d)).live[0].moment).toEqual(first)
    expect(d.feed).toHaveBeenCalledTimes(1)
    clearStreamerFeeds()
    now += 1
    await loadYourStreamers(undefined, d)
    expect(d.feed).toHaveBeenCalledTimes(2)
  })

  it('shows a streamer with no readable feed without a moment', async () => {
    const d = deps(['caedrel'], [live('caedrel', 5)], { feed: vi.fn(async () => { throw new Error('pulse 503') }) })
    expect((await loadYourStreamers(undefined, d)).live).toEqual([{ login: 'caedrel', name: 'caedrel', category: 'Just Chatting', viewers: 5 }])
  })

  it('takes the moment from StreamPulse only: the newest real peak, its replay only with a VOD', () => {
    expect(latestMoment(feed([600, 1_800]))).toEqual({ label: 'Chat spike', at: Date.parse('2026-12-02T10:30:00Z'), href: 'https://www.twitch.tv/videos/2001?t=1800s' })
    expect(latestMoment(feed([600], { vodId: null }))).toEqual({ label: 'Chat spike', at: Date.parse('2026-12-02T10:10:00Z') })
    expect(latestMoment({ ...feed([600, 1_800]), peaks: [{ offsetSeconds: 600, reasons: ['chat_spike'] }, { offsetSeconds: 1_800, reasons: ['chat_spike'], streamEdge: 'goodbye' }] })?.at).toBe(Date.parse('2026-12-02T10:10:00Z'))
    expect(latestMoment(feed([]))).toBeNull()
    expect(latestMoment(feed([600], { isLive: false }))).toBeNull()
    expect(latestMoment(feed([600], { vodId: '../evil' }))?.href).toBeUndefined()
  })

  it('asks for one public feed with no credential', async () => {
    const fetch = vi.fn(async () => new Response('{"isLive":true}', { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    try {
      expect(await fetchPublicFeed('caedrel', 'https://api.example.test')).toEqual({ isLive: true })
      const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
      expect(url).toBe('https://api.example.test/v1/extension/pulse/channels/caedrel')
      expect(init.credentials).toBe('omit')
      expect(new Headers(init.headers).has('Authorization')).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('reads every live channel from the hub, and never says who is live from an older copy', async () => {
    expect(hubLiveChannels({ liveChannels: [
      { login: 'Caedrel', displayName: 'Caedrel', category: 'League of Legends', viewers: 41_200, coverageState: 'stats_only' },
      { login: 'bad login', viewers: 3 },
      { login: 'quiet', viewers: null },
    ] })).toEqual([{ login: 'caedrel', displayName: 'Caedrel', category: 'League of Legends', viewers: 41_200 }])
    const raw = { generatedAt: '2026-12-02T11:00:00Z', poolSize: 1, liveChannels: [{ login: 'caedrel', viewers: 9, chatPerMin: 3, coverageState: 'synced' }] }
    let now = 1_000_000
    let stored: Parameters<HubSnapshotDeps['write']>[0] | null = null
    const hub: HubSnapshotDeps = {
      now: () => now,
      root: async () => 'https://api.example.test',
      fetchHub: vi.fn(async () => raw),
      read: async () => stored,
      write: async value => { stored = value },
    }
    expect(await loadHubLive(hub)).toEqual([{ login: 'caedrel', displayName: 'caedrel', category: null, viewers: 9 }])
    now += MIN
    hub.fetchHub = vi.fn(async () => { throw new Error('hub 503') })
    await expect(loadHubLive(hub)).rejects.toThrow('hub_stale')
  })
})

describe('Your streamers on the top', () => {
  let host: HTMLDivElement
  let view: Root
  let store: Record<string, unknown>
  let listeners: Array<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void>

  const stubChrome = (list: string[]): void => {
    store = { [YOUR_STREAMERS_KEY]: list }
    listeners = []
    vi.stubGlobal('chrome', {
      storage: {
        sync: {
          get: vi.fn(async (key: string) => ({ [key]: store[key] })),
          set: vi.fn(async (items: Record<string, unknown>) => {
            const changes = Object.fromEntries(Object.entries(items).map(([key, newValue]) => [key, { oldValue: store[key], newValue }]))
            Object.assign(store, items)
            for (const listener of listeners) listener(changes, 'sync')
          }),
        },
        onChanged: {
          addListener: (listener: (typeof listeners)[number]) => listeners.push(listener),
          removeListener: (listener: (typeof listeners)[number]) => { listeners = listeners.filter(item => item !== listener) },
        },
      },
    })
  }

  const flush = async (): Promise<void> => {
    for (let i = 0; i < 4; i++) await act(async () => { await Promise.resolve() })
  }

  const draw = async (props: { chat?: string; editing?: boolean; tab?: AcrossTab; payload?: PulsePayload } = {}): Promise<void> => {
    host = document.createElement('div')
    document.body.append(host)
    view = createRoot(host)
    await act(async () => {
      view.render(<div className="pulse-top"><Streamers chat={props.chat} tab={props.tab ?? 'following'} onTab={onTab} payload={props.payload} editing={!!props.editing} box={face => <div className="pulse-top-box">{face}</div>} /></div>)
    })
    await flush()
  }

  /** The tab's rows, and the figure on its right: for Following a button that opens the card, once who is live is known. */
  const panel = () => host.querySelector<HTMLElement>('.pulse-ac-p')!
  const right = () => host.querySelector<HTMLElement>('.pulse-ac-r')!
  const rightButton = () => host.querySelector<HTMLButtonElement>('.pulse-ac-r button')!
  const add = () => host.querySelector<HTMLButtonElement>('.pulse-ac-add')!
  const card = () => host.querySelector<HTMLElement>('.pulse-st-card')
  const click = async (el: Element): Promise<void> => {
    await act(async () => { (el as HTMLElement).click() })
    await flush()
  }

  afterEach(() => {
    act(() => view?.unmount())
    host?.remove()
    bridge.send.mockReset()
    vi.unstubAllGlobals()
  })

  it('starts empty, then adds the channel being watched by its display name', async () => {
    stubChrome([])
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: [], here: 'Caedrel' })
    await draw({ chat: 'caedrel' })
    expect(panel().textContent).toBe('No streamers yet · Add ›')
    expect(add().getAttribute('aria-label')).toBe('No streamers yet. Add one')
    expect(bridge.send).not.toHaveBeenCalled()
    await click(add())
    expect(card()!.querySelector('.pulse-st-empty')!.textContent).toContain('No streamers yet')
    expect(bridge.send).toHaveBeenCalledWith({ type: 'YOUR_STREAMERS', login: 'caedrel' })
    const addHere = card()!.querySelector<HTMLButtonElement>('.pulse-st-add')!
    expect(addHere.textContent).toBe('＋ Add Caedrel')
    await click(addHere)
    expect(store[YOUR_STREAMERS_KEY]).toEqual(['caedrel'])
    expect(panel().textContent).toBe('None of your streamers are live')
    // Only ever the watched channel, never the list.
    for (const [request] of bridge.send.mock.calls) expect(Object.keys(request).every(key => key === 'type' || key === 'login')).toBe(true)
  })

  it('names the channel now being watched on its Add line, after a channel switch', async () => {
    stubChrome([])
    const names: Record<string, string> = { caedrel: 'Caedrel', tarik: 'Tarik' }
    bridge.send.mockImplementation(async ({ login }: { login: string }) => ({ type: 'YOUR_STREAMERS', live: [], here: names[login] }))
    await draw({ chat: 'caedrel' })
    await click(add())
    expect(card()!.querySelector('.pulse-st-add')!.textContent).toBe('＋ Add Caedrel')
    await act(async () => {
      view.render(<div className="pulse-top"><Streamers chat="tarik" tab="following" onTab={onTab} editing={false} box={inner => <div className="pulse-top-box">{inner}</div>} /></div>)
    })
    await flush()
    expect(bridge.send).toHaveBeenLastCalledWith({ type: 'YOUR_STREAMERS', login: 'tarik' })
    const addHere = card()!.querySelector<HTMLButtonElement>('.pulse-st-add')!
    expect(addHere.textContent).toBe('＋ Add Tarik')
    await click(addHere)
    expect(store[YOUR_STREAMERS_KEY]).toEqual(['tarik'])
  })

  it('says who is live with the latest moment, opens rows, and removes one', async () => {
    stubChrome(['caedrel', 'tarik', 'away'])
    const now = Date.now()
    const rows: StreamerRow[] = [
      { login: 'caedrel', name: 'Caedrel', category: 'League of Legends', viewers: 41_200, moment: { label: 'Chat spike', at: now - 4 * MIN - 5_000, href: 'https://www.twitch.tv/videos/2001?t=1800s' } },
      { login: 'tarik', name: 'tarik', category: 'VALORANT', viewers: 18_000 },
    ]
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: rows, here: 'Caedrel' })
    await draw({ chat: 'caedrel' })
    expect(rightButton().getAttribute('aria-label')).toBe('Your streamers: 2 live. Open the list')
    expect(right().textContent).toBe('2 live')
    expect(panel().querySelectorAll('.pulse-st-f')).toHaveLength(2)
    expect([...panel().querySelectorAll('.pulse-ac-row')].map(row => row.querySelector('.pulse-ac-s')!.textContent)).toEqual(['League of Legends · chat spike 4m ago', 'VALORANT'])
    expect([...panel().querySelectorAll('.pulse-ac-v')].map(el => el.textContent)).toEqual(['41.2Kviewers', '18Kviewers'])
    await click(rightButton())
    expect(rightButton().getAttribute('aria-expanded')).toBe('true')
    expect(card()!.querySelector('.pulse-st-h')!.textContent).toBe('Your streamers· 2 of 3 live')
    const [first, second] = card()!.querySelectorAll('.pulse-st-row')
    expect(first.querySelector('a.pulse-st-nm')!.getAttribute('href')).toBe('https://www.twitch.tv/caedrel')
    expect(first.querySelector('.pulse-st-v')!.textContent).toBe('41,200')
    const chip = first.querySelector('a.pulse-st-chip')!
    expect(chip.textContent).toBe('Chat spike · 4m')
    expect(chip.getAttribute('href')).toBe('https://www.twitch.tv/videos/2001?t=1800s')
    expect(second.querySelector('.pulse-st-chip')).toBeNull()
    expect(card()!.querySelector('.pulse-st-foot')!.textContent).toBe('1 not live right now · Remove Caedrel')
    // The row goes at once, before the worker answers again.
    bridge.send.mockReturnValue(new Promise(() => undefined))
    await click(second.querySelector('.pulse-st-rm')!)
    expect(store[YOUR_STREAMERS_KEY]).toEqual(['caedrel', 'away'])
    expect(card()!.querySelectorAll('.pulse-st-row')).toHaveLength(1)
    expect(card()!.querySelector('.pulse-st-h')!.textContent).toBe('Your streamers· 1 of 2 live')
    expect(right().textContent).toBe('1 live')
    await act(async () => { card()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(card()).toBeNull()
    expect(document.activeElement).toBe(rightButton())
  })

  it('says so when who is live cannot be checked', async () => {
    stubChrome(['caedrel'])
    bridge.send.mockRejectedValue(new Error('gone'))
    await draw()
    expect(panel().textContent).toBe('Can\'t check who\'s live right now')
  })

  it('asks only while its face or its open card is on screen', async () => {
    type Watch = { cb: IntersectionObserverCallback; els: Element[] }
    const watches: Watch[] = []
    vi.stubGlobal('IntersectionObserver', class {
      els: Element[] = []
      constructor(public cb: IntersectionObserverCallback) { watches.push(this as unknown as Watch) }
      observe(el: Element) { this.els.push(el) }
      disconnect() {}
    })
    const show = async (visible: Record<string, boolean>): Promise<void> => {
      const watch = watches.at(-1)!
      const entries = watch.els.map(target => ({ target, isIntersecting: visible[target.classList.contains('pulse-st-card') ? 'card' : 'face'] }))
      await act(async () => { watch.cb(entries as unknown as IntersectionObserverEntry[], watch as unknown as IntersectionObserver) })
      await flush()
    }
    stubChrome(['tarik'])
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: [], here: 'Caedrel' })
    await draw({ chat: 'caedrel' })
    await show({ face: false })
    expect(bridge.send).not.toHaveBeenCalled()
    await show({ face: true })
    expect(bridge.send).toHaveBeenCalledTimes(1)
    await click(rightButton())
    expect(watches.at(-1)!.els).toHaveLength(2)
    // Scrolled so only the card shows: adding the channel still asks again.
    await show({ face: false, card: true })
    await click(card()!.querySelector('.pulse-st-add')!)
    expect(bridge.send).toHaveBeenCalledTimes(2)
    await show({ face: false, card: false })
    await act(async () => { listeners.forEach(listener => listener({ [YOUR_STREAMERS_KEY]: { newValue: ['tarik'] } }, 'sync')) })
    await flush()
    expect(bridge.send).toHaveBeenCalledTimes(2)
  })

  it('asks again each minute while the tab is in front, and when the tab comes back', async () => {
    vi.useFakeTimers()
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    try {
      stubChrome(['caedrel'])
      bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: [] })
      await draw()
      expect(bridge.send).toHaveBeenCalledTimes(1)
      await act(async () => { vi.advanceTimersByTime(MIN) })
      await flush()
      expect(bridge.send).toHaveBeenCalledTimes(2)
      hidden.mockReturnValue(true)
      await act(async () => { vi.advanceTimersByTime(3 * MIN) })
      await flush()
      expect(bridge.send).toHaveBeenCalledTimes(2)
      hidden.mockReturnValue(false)
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
      await flush()
      expect(bridge.send).toHaveBeenCalledTimes(3)
    } finally {
      hidden.mockRestore()
      vi.useRealTimers()
    }
  })

  it('asks nothing while the tab is behind, and shows no card in edit mode', async () => {
    stubChrome(['caedrel'])
    bridge.send.mockResolvedValue({ type: 'YOUR_STREAMERS', live: [] })
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    try {
      await draw({ editing: true })
      expect(bridge.send).not.toHaveBeenCalled()
      expect(host.querySelector('.pulse-ac button, .pulse-ac a, [role="tab"]')).toBeNull()
      expect(card()).toBeNull()
    } finally {
      hidden.mockRestore()
    }
  })

  describe('Across Twitch (★T1)', () => {
    const gta = { category: 'Grand Theft Auto V' } as PulsePayload
    const hubLive = (login: string, viewers: number, category = 'Grand Theft Auto V'): HubLive => ({ login, displayName: login[0].toUpperCase() + login.slice(1), category, viewers })
    const busy = (login: string, chatPerMin: number, category: string | null = 'Just Chatting'): HubChannel =>
      ({ login, displayName: login[0].toUpperCase() + login.slice(1), category, avatarUrl: null, viewers: 1_000, chatPerMin })
    const snapshot = (channels: HubChannel[], extra: Record<string, unknown> = {}) =>
      ({ type: 'HUB_SNAPSHOT', snapshot: { generatedAt: '2026-12-08T10:00:00Z', liveChannels: channels.length, viewers: null, emotesPerMin: null, topEmotes: [], channels, ...extra } })
    const tabs = () => [...host.querySelectorAll<HTMLElement>('[role="tab"]')]
    const kinds = () => bridge.send.mock.calls.map(([request]) => (request as { type: string }).type)
    const key = async (el: Element, name: string): Promise<void> => {
      await act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) })
      await flush()
    }
    const rows = () => [...panel().querySelectorAll('.pulse-ac-row')]

    it('is a tablist of Following, This game and Busiest, with the tab on show selected and the others a key away', async () => {
      stubChrome([])
      bridge.send.mockResolvedValue({ type: 'GAME_LIVE', live: [] })
      for (const [tab, i] of [['following', 0], ['game', 1], ['busiest', 2]] as const) {
        await draw({ tab, payload: gta })
        const list = host.querySelector('[role="tablist"]')!
        expect(list.getAttribute('aria-label')).toBe('Across Twitch')
        expect(tabs().map(el => el.textContent)).toEqual(['Following', 'This game', 'Busiest'])
        expect(tabs().map(el => el.getAttribute('aria-selected'))).toEqual(['false', 'false', 'false'].map((_, n) => String(n === i)))
        expect(tabs().map(el => el.tabIndex)).toEqual([0, 1, 2].map(n => (n === i ? 0 : -1)))
        const shown = host.querySelector('[role="tabpanel"]')!
        expect(shown.getAttribute('aria-labelledby')).toBe(tabs()[i].id)
        expect(tabs()[i].getAttribute('aria-controls')).toBe(shown.id)
        act(() => view.unmount())
        host.remove()
      }
    })

    it('switches tab by a click or by ArrowRight and ArrowLeft, wrapping round, and keeps focus on the tabs', async () => {
      stubChrome([])
      bridge.send.mockResolvedValue({ type: 'GAME_LIVE', live: [] })
      const picked = vi.fn()
      const Harness = () => {
        const [tab, setTab] = useState<AcrossTab>('following')
        return <Streamers tab={tab} onTab={next => { picked(next); setTab(next) }} editing={false} payload={gta} box={inner => <div className="pulse-top-box">{inner}</div>} />
      }
      host = document.createElement('div')
      document.body.append(host)
      view = createRoot(host)
      await act(async () => { view.render(<div className="pulse-top"><Harness /></div>) })
      await flush()
      const selected = () => host.querySelector('[role="tab"][aria-selected="true"]')!.textContent
      await key(tabs()[0], 'ArrowRight')
      expect(picked).toHaveBeenLastCalledWith('game')
      expect(selected()).toBe('This game')
      expect(document.activeElement).toBe(tabs()[1])
      await key(tabs()[1], 'ArrowRight')
      expect(picked).toHaveBeenLastCalledWith('busiest')
      await key(tabs()[2], 'ArrowRight')
      expect(picked).toHaveBeenLastCalledWith('following')
      await key(tabs()[0], 'ArrowLeft')
      expect(picked).toHaveBeenLastCalledWith('busiest')
      expect(document.activeElement).toBe(tabs()[2])
      await key(tabs()[2], 'ArrowLeft')
      expect(picked).toHaveBeenLastCalledWith('game')
      // Other keys do nothing; a click picks that tab.
      await key(tabs()[1], 'ArrowDown')
      expect(picked).toHaveBeenCalledTimes(5)
      await click(tabs()[2])
      expect(picked).toHaveBeenLastCalledWith('busiest')
      expect(selected()).toBe('Busiest')
    })

    it('asks the worker only for the tab on show: Following YOUR_STREAMERS, This game GAME_LIVE, Busiest HUB_SNAPSHOT', async () => {
      vi.useFakeTimers()
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
      try {
        stubChrome(['tarik'])
        bridge.send.mockImplementation(async ({ type }: { type: string }) => type === 'HUB_SNAPSHOT' ? snapshot([]) : { type, live: [] })
        const show = async (tab: 'following' | 'game' | 'busiest'): Promise<void> => {
          await act(async () => {
            view.render(<div className="pulse-top"><Streamers chat="caedrel" tab={tab} onTab={onTab} editing={false} payload={gta} box={inner => <div className="pulse-top-box">{inner}</div>} /></div>)
          })
          await flush()
        }
        await draw({ chat: 'caedrel', payload: gta })
        expect(kinds()).toEqual(['YOUR_STREAMERS'])
        bridge.send.mockClear()
        await show('game')
        expect(bridge.send.mock.calls).toEqual([[{ type: 'GAME_LIVE', category: 'Grand Theft Auto V', login: 'caedrel' }]])
        await act(async () => { vi.advanceTimersByTime(MIN) })
        await flush()
        expect(new Set(kinds())).toEqual(new Set(['GAME_LIVE']))
        expect(kinds()).toHaveLength(2)
        bridge.send.mockClear()
        await show('busiest')
        expect(bridge.send.mock.calls).toEqual([[{ type: 'HUB_SNAPSHOT' }]])
        await act(async () => { vi.advanceTimersByTime(2 * MIN) })
        await flush()
        expect(new Set(kinds())).toEqual(new Set(['HUB_SNAPSHOT']))
        // A tab that is not on show is not mounted, so it stops asking.
        bridge.send.mockClear()
        await show('following')
        await act(async () => { vi.advanceTimersByTime(MIN) })
        await flush()
        expect(new Set(kinds())).toEqual(new Set(['YOUR_STREAMERS']))
      } finally {
        hidden.mockRestore()
        vi.useRealTimers()
      }
    })

    it('lists the top three others in the same game, busiest first, with the figure compact from 10,000', async () => {
      stubChrome([])
      bridge.send.mockResolvedValue({ type: 'GAME_LIVE', live: [hubLive('one', 18_400), hubLive('two', 10_000), hubLive('three', 9_999), hubLive('four', 600), hubLive('five', 500)] })
      await draw({ tab: 'game', chat: 'Caedrel', payload: gta })
      expect(bridge.send).toHaveBeenCalledWith({ type: 'GAME_LIVE', category: 'Grand Theft Auto V', login: 'caedrel' })
      expect(right().textContent).toBe('5 live')
      expect(rows()).toHaveLength(3)
      expect(rows().map(row => row.textContent)).toEqual([
        'OOneGrand Theft Auto V18.4Kviewers', 'TTwoGrand Theft Auto V10Kviewers', 'TThreeGrand Theft Auto V9,999viewers',
      ])
      const link = rows()[0].querySelector('a')!
      expect([link.getAttribute('href'), link.getAttribute('target'), link.getAttribute('rel'), link.getAttribute('aria-label')])
        .toEqual(['https://www.twitch.tv/one', '_blank', 'noopener noreferrer', 'One (new tab)'])
      // The right label is only a figure here: no card to open.
      expect(host.querySelector('.pulse-ac-r button')).toBeNull()
      expect(host.querySelector('.pulse-st-card')).toBeNull()
    })

    it('says so when there is no game, no one else plays it, or it cannot be checked', async () => {
      stubChrome([])
      await draw({ tab: 'game', payload: {} as PulsePayload })
      expect(panel().textContent).toBe('No game yet')
      expect(bridge.send).not.toHaveBeenCalled()
      act(() => view.unmount())
      host.remove()
      bridge.send.mockResolvedValue({ type: 'GAME_LIVE', live: [] })
      await draw({ tab: 'game', payload: gta })
      expect(panel().textContent).toBe('No other channel in the top 250 is playing it right now')
      expect(right().textContent).toBe('0 live')
      act(() => view.unmount())
      host.remove()
      bridge.send.mockRejectedValue(new Error('down'))
      await draw({ tab: 'game', payload: gta })
      expect(panel().textContent).toBe('Can\'t check right now')
      expect(host.querySelector('.pulse-ac-r')).toBeNull()
    })

    it('lists the three busiest chats by chat a minute, and says how old a copy of the hub is only when it carries its age', async () => {
      stubChrome([])
      const channels = [busy('one', 18_400), busy('two', 900, null), busy('three', 40), busy('four', 30)]
      bridge.send.mockResolvedValue(snapshot(channels, { asOf: Date.now() - 4 * MIN - 5_000 }))
      await draw({ tab: 'busiest' })
      expect(rows().map(row => row.textContent)).toEqual(['OOneJust Chatting18.4Kchat /min', 'TTwo900chat /min', 'TThreeJust Chatting40chat /min'])
      expect(right().textContent).toBe('4m ago')
      expect(host.querySelector('.pulse-ac-r button')).toBeNull()
      act(() => view.unmount())
      host.remove()
      bridge.send.mockResolvedValue(snapshot(channels))
      await draw({ tab: 'busiest' })
      expect(rows()).toHaveLength(3)
      expect(host.querySelector('.pulse-ac-r')).toBeNull()
    })

    it('says so when the hub has no chats to show or cannot be reached', async () => {
      stubChrome([])
      bridge.send.mockResolvedValue(snapshot([]))
      await draw({ tab: 'busiest' })
      expect(panel().textContent).toBe('No chats to show right now')
      for (const answer of [{ type: 'HUB_SNAPSHOT', snapshot: null }, new Error('down')]) {
        act(() => view.unmount())
        host.remove()
        if (answer instanceof Error) bridge.send.mockRejectedValue(answer)
        else bridge.send.mockResolvedValue(answer)
        await draw({ tab: 'busiest' })
        expect(panel().textContent).toBe('Can\'t check right now')
      }
    })

    it('in edit mode draws the tabs and names as plain text: no links, buttons or tab roles, so a tap reaches the top', async () => {
      stubChrome(['tarik'])
      bridge.send.mockImplementation(async ({ type }: { type: string }) => type === 'HUB_SNAPSHOT'
        ? snapshot([busy('one', 900)])
        : type === 'GAME_LIVE' ? { type, live: [hubLive('one', 900)] } : { type, live: [{ login: 'tarik', name: 'tarik', category: 'VALORANT', viewers: 18_000, moment: { label: 'Chat spike', at: Date.now(), href: 'https://www.twitch.tv/videos/1' } }] })
      for (const tab of ['following', 'game', 'busiest'] as const) {
        await draw({ tab, editing: true, payload: gta })
        expect(rows()).toHaveLength(1)
        expect(host.querySelector('.pulse-ac a, .pulse-ac button, [role="tab"], [role="tablist"], [role="tabpanel"]')).toBeNull()
        expect([...host.querySelectorAll('.pulse-ac-tab')].map(el => [el.tagName, el.textContent])).toEqual([['SPAN', 'Following'], ['SPAN', 'This game'], ['SPAN', 'Busiest']])
        expect(host.querySelector('.pulse-ac-tab[data-on]')!.textContent).toBe({ following: 'Following', game: 'This game', busiest: 'Busiest' }[tab])
        expect(rows()[0].querySelector('.pulse-ac-nm')!.tagName).toBe('SPAN')
        expect(host.querySelector('.pulse-st-card')).toBeNull()
        act(() => view.unmount())
        host.remove()
      }
    })
  })
})
