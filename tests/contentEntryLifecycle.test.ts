// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://www.twitch.tv/fixturechan"}
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXTENSION_RECONNECT_MESSAGE } from '../src/shared/backgroundResponse.ts'
import type { OverlayMountOptions } from '../src/content/mount.tsx'

/**
 * Drives the real content entry (route sync, activation, broadcasts, live poll)
 * against a stubbed worker. The entry is a side-effect module with session
 * state, so it is imported once and the cases below run in order, each on its
 * own Twitch route.
 */
const mount = vi.hoisted(() => ({
  ensureUniqueOverlayHosts: vi.fn(),
  mountOverlay: vi.fn(),
  unmountOverlay: vi.fn(),
  updateOverlayContext: vi.fn(),
  updateOverlayLogin: vi.fn(),
  updateOverlayPayload: vi.fn(),
  updateOverlayVodState: vi.fn(),
}))
vi.mock('../src/content/mount.tsx', () => mount)

type WorkerReply = (message: { type: string; login?: string; vodId?: string }) => Promise<unknown>

const runtime: {
  id: string | undefined
  reply: WorkerReply
  listeners: Array<(message: unknown) => void>
} = {
  id: 'test-extension',
  reply: async () => ({ ok: true }),
  listeners: [],
}

function livePayload(login: string, streamId: string) {
  return {
    login,
    isLive: true,
    tracking: true,
    streamId,
    currentOffsetSeconds: 120,
    rollups: [],
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
  }
}

async function navigate(path: string): Promise<void> {
  // As on Twitch: its pushState runs in the page's own world, and the page swap is what the content script sees.
  history.pushState({}, '', path)
  document.body.append(document.createElement('div'))
  await vi.advanceTimersByTimeAsync(2_000)
}

function lastMountOptions(login: string): OverlayMountOptions | undefined {
  const calls = mount.mountOverlay.mock.calls.filter(call => call[0] === login)
  return calls.at(-1)?.[3] as OverlayMountOptions | undefined
}

function missingVodReply(vodId: string | undefined) {
  return {
    type: 'VOD_PULSE_UPDATE',
    vodId,
    vodPulse: {
      mode: 'vod',
      vodId,
      provisional: false,
      channelLogin: 'fixturechan',
      coverageStatus: 'missing',
      coverageMessage: 'No replay analytics have been indexed for this VOD yet.',
    },
  }
}

function broadcast(message: unknown): void {
  for (const listener of runtime.listeners) listener(message)
}

describe('content entry lifecycle', () => {
  beforeAll(async () => {
    vi.useFakeTimers()
    const storage = { get: async () => ({}), set: async () => {}, remove: async () => {} }
    vi.stubGlobal('chrome', {
      runtime: {
        get id() { return runtime.id },
        sendMessage: (message: { type: string }) => runtime.reply(message),
        onMessage: {
          addListener: (listener: (message: unknown) => void) => runtime.listeners.push(listener),
          removeListener: () => {},
        },
        getURL: (path: string) => path,
      },
      storage: {
        sync: storage,
        local: storage,
        session: storage,
        onChanged: { addListener: () => {}, removeListener: () => {} },
      },
    })
    runtime.reply = async message => message.type === 'GET_PULSE'
      ? { type: 'PULSE_UPDATE', login: message.login, payload: null, error: 'pulse 500' }
      : { ok: true }
    await import('../src/content/entry.ts')
    await vi.advanceTimersByTimeAsync(2_000)
  })

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    runtime.id = 'test-extension'
  })

  afterAll(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('UX-1 / LIFE-1: passes the worker error into the first mount', async () => {
    await navigate('/firstchan')
    const options = lastMountOptions('firstchan')
    expect(mount.mountOverlay.mock.calls.filter(call => call[0] === 'firstchan')).toHaveLength(2)
    expect(mount.mountOverlay.mock.calls.at(-1)?.[1]).toBeNull()
    expect(options?.error).toBe('pulse 500')
  })

  it('UX-1 / LIFE-1: a rejected worker call is a failed load, not a pending one', async () => {
    runtime.reply = async message => {
      if (message.type === 'GET_PULSE') throw new Error('The message port closed before a response was received.')
      return { ok: true }
    }
    await navigate('/secondchan')
    expect(lastMountOptions('secondchan')?.error).toBe('request_failed')
  })

  it('retries a missing worker on the normal cadence while the extension context is alive', async () => {
    const liveCard = document.createElement('div')
    liveCard.setAttribute('data-a-target', 'stream-info-card-component')
    liveCard.textContent = 'LIVE'
    document.body.append(liveCard)
    const payload = livePayload('wakechan', 'stream-wake')
    let attempts = 0
    runtime.reply = async message => {
      if (message.type !== 'GET_PULSE') return { ok: true }
      if (++attempts === 1) throw new Error('Could not establish connection. Receiving end does not exist.')
      if (attempts === 2) throw new Error('The message port closed before a response was received.')
      const update = { type: 'PULSE_UPDATE', login: 'wakechan', streamId: payload.streamId, payload }
      broadcast(update)
      return update
    }
    try {
      await navigate('/wakechan')
      const options = lastMountOptions('wakechan')
      expect(options?.error).toBe('request_failed')
      await options?.onPulseRefresh?.()
      expect(mount.updateOverlayPayload).toHaveBeenLastCalledWith(null, 'request_failed', null, { authoritative: true })
      expect(attempts).toBe(2)
      await vi.advanceTimersByTimeAsync(40_000)
      expect(attempts).toBe(3)
      expect(mount.updateOverlayPayload).toHaveBeenLastCalledWith(payload, undefined, null)
      expect(options?.livePollStore?.getSnapshot().phase).toBe('scheduled')
    } finally {
      liveCard.remove()
    }
  })

  it('resumes if a brief offline marker lands on the poll but falls between live checks', async () => {
    const live = document.createElement('div')
    const offline = document.createElement('div')
    live.setAttribute('data-a-target', 'stream-info-card-component')
    live.textContent = 'LIVE'
    offline.setAttribute('data-a-target', 'channel-offline-header')
    document.body.append(live)
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5)
    let attempts = 0
    runtime.reply = async message => {
      if (message.type !== 'GET_PULSE') return { ok: true }
      attempts++
      return { type: 'PULSE_UPDATE', login: 'flickerchan', payload: livePayload('flickerchan', 'one') }
    }
    try {
      await navigate('/flickerchan')
      const store = lastMountOptions('flickerchan')!.livePollStore!
      const due = store.getSnapshot().nextScheduledAt!
      await vi.advanceTimersByTimeAsync(due - Date.now() - 1)
      document.body.append(offline)
      await vi.advanceTimersByTimeAsync(1)
      offline.remove()
      expect(store.getSnapshot().phase).toBe('idle')
      await vi.advanceTimersByTimeAsync(5_000)
      expect(store.getSnapshot().phase).toBe('scheduled')
      expect(attempts).toBe(1)
      await vi.advanceTimersByTimeAsync(30_000)
      expect(attempts).toBe(2)
    } finally {
      random.mockRestore()
      offline.remove()
      live.remove()
    }
  })

  it('LIFE-3: login-only soft-stale and error broadcasts reach the panel without replacing the chart', async () => {
    runtime.reply = async message => message.type === 'GET_PULSE'
      ? { type: 'PULSE_UPDATE', login: message.login, payload: livePayload('thirdchan', 'stream-3') }
      : { ok: true }
    await navigate('/thirdchan')
    mount.updateOverlayPayload.mockClear()

    broadcast({ type: 'PULSE_UPDATE', login: 'thirdchan', payload: null, softStaleRefresh: true })
    expect(mount.updateOverlayPayload).toHaveBeenLastCalledWith(null, undefined, undefined, { softStaleRefresh: true })

    broadcast({ type: 'PULSE_UPDATE', login: 'thirdchan', payload: null, error: 'pulse 503' })
    expect(mount.updateOverlayPayload).toHaveBeenLastCalledWith(null, 'pulse 503', undefined, { softStaleRefresh: undefined })

    // Payload-bearing broadcasts still need a stream identity, and other channels stay ignored.
    mount.updateOverlayPayload.mockClear()
    broadcast({ type: 'PULSE_UPDATE', login: 'thirdchan', payload: livePayload('thirdchan', 'stream-x') })
    broadcast({ type: 'PULSE_UPDATE', login: 'otherchan', payload: null, error: 'pulse 503' })
    expect(mount.updateOverlayPayload).not.toHaveBeenCalled()
  })

  it('UX-2: missing replay coverage stays out of the error lane', async () => {
    runtime.reply = async message => message.type === 'GET_PULSE_VOD'
      ? missingVodReply(message.vodId)
      : { ok: true }
    await navigate('/videos/2806037629')
    expect(mount.updateOverlayVodState).toHaveBeenCalledWith(expect.objectContaining({ loading: false }))
    // '' (not undefined) so the mount clears any earlier failure instead of keeping it.
    expect(mount.updateOverlayPayload).toHaveBeenLastCalledWith(null, '')
  })

  it('UX-2: a Retry that answers "missing" after a failed VOD load clears the outage', async () => {
    runtime.reply = async message => {
      if (message.type === 'GET_PULSE_VOD') throw new Error('The message port closed before a response was received.')
      return { ok: true }
    }
    await navigate('/videos/2806037631')
    // The rejected worker call is a failed load, not an unhandled rejection that keeps loading.
    expect(mount.updateOverlayVodState).toHaveBeenCalledWith(expect.objectContaining({ loading: false }))
    expect(mount.updateOverlayPayload).toHaveBeenLastCalledWith(null, 'request_failed')

    runtime.reply = async message => message.type === 'GET_PULSE_VOD'
      ? missingVodReply(message.vodId)
      : { ok: true }
    await lastMountOptions('__vod__:2806037631')?.onPulseRefresh?.()
    expect(mount.updateOverlayPayload).toHaveBeenLastCalledWith(null, '')
  })

  it('LIFE-2: an idle tab is flagged when the viewer returns and on the next 5 s tick', async () => {
    runtime.reply = async message => message.type === 'GET_PULSE'
      ? { type: 'PULSE_UPDATE', login: message.login, payload: { ...livePayload('idlechan', 'stream-idle'), isLive: false } }
      : { ok: true }
    await navigate('/idlechan')
    mount.updateOverlayPayload.mockClear()

    // No poll runs on an offline channel, so no bridge call would ever notice.
    runtime.id = undefined
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(mount.updateOverlayPayload).toHaveBeenCalledWith(null, EXTENSION_RECONNECT_MESSAGE)

    runtime.id = 'test-extension'
    await vi.advanceTimersByTimeAsync(5_000)
    mount.updateOverlayPayload.mockClear()
    runtime.id = undefined
    await vi.advanceTimersByTimeAsync(5_000)
    expect(mount.updateOverlayPayload).toHaveBeenCalledWith(null, EXTENSION_RECONNECT_MESSAGE)
  })

  it('RUN-1: shared clip navigation removes the channel/VOD panel and stops live refreshes', async () => {
    const liveCard = document.createElement('div')
    liveCard.setAttribute('data-a-target', 'stream-info-card-component')
    liveCard.textContent = 'LIVE'
    document.body.append(liveCard)
    const reply = vi.fn<WorkerReply>(async message => {
      if (message.type === 'GET_PULSE') {
        return { type: 'PULSE_UPDATE', login: message.login, payload: livePayload('clipchan', 'stream-clip') }
      }
      if (message.type === 'GET_PULSE_VOD') return missingVodReply(message.vodId)
      return { ok: true }
    })
    runtime.reply = reply

    try {
      await navigate('/clipchan')
      const options = lastMountOptions('clipchan')
      expect(options?.livePollStore?.getSnapshot().nextScheduledAt).not.toBeNull()
      mount.mountOverlay.mockClear()
      mount.updateOverlayPayload.mockClear()
      reply.mockClear()

      await navigate('/clipchan/clip/SomeClipSlug')
      expect(mount.unmountOverlay).toHaveBeenCalled()
      expect(mount.mountOverlay).not.toHaveBeenCalled()
      expect(options?.livePollStore?.getSnapshot().nextScheduledAt).toBeNull()
      await vi.advanceTimersByTimeAsync(40_000)
      expect(reply.mock.calls.some(([message]) => message.type === 'GET_PULSE')).toBe(false)
      broadcast({ type: 'PULSE_UPDATE', login: 'clipchan', payload: livePayload('clipchan', 'stream-clip') })
      expect(mount.updateOverlayPayload).not.toHaveBeenCalled()

      await navigate('/videos/2806037601')
      expect(lastMountOptions('__vod__:2806037601')).toBeDefined()
      mount.mountOverlay.mockClear()
      mount.unmountOverlay.mockClear()
      reply.mockClear()
      await navigate('/clipchan/clip/SecondClipSlug')
      expect(mount.unmountOverlay).toHaveBeenCalled()
      expect(mount.mountOverlay).not.toHaveBeenCalled()
      expect(reply.mock.calls.some(([message]) => message.type === 'GET_PULSE' || message.type === 'GET_PULSE_VOD')).toBe(false)

      await navigate('/clipchan')
      expect(mount.mountOverlay).toHaveBeenCalledWith('clipchan', expect.anything(), expect.objectContaining({ kind: 'channel' }), expect.anything())
    } finally {
      liveCard.remove()
    }
  })

  it('LIFE-2: an invalidated extension context stops the frozen live tab and asks for a reload', async () => {
    const liveCard = document.createElement('div')
    liveCard.setAttribute('data-a-target', 'stream-info-card-component')
    liveCard.textContent = 'LIVE'
    document.body.append(liveCard)
    runtime.reply = async message => message.type === 'GET_PULSE'
      ? { type: 'PULSE_UPDATE', login: message.login, payload: livePayload('livechan', 'stream-live') }
      : { ok: true }
    await navigate('/livechan')
    const options = lastMountOptions('livechan')
    expect(options?.error).toBeUndefined()
    expect(options?.livePollStore?.getSnapshot().nextScheduledAt).not.toBeNull()
    mount.updateOverlayPayload.mockClear()

    // The extension updates under the open tab: the next live poll hits a dead context.
    runtime.id = undefined
    await vi.advanceTimersByTimeAsync(40_000)
    expect(mount.updateOverlayPayload).toHaveBeenCalledWith(null, EXTENSION_RECONNECT_MESSAGE)
    // The poll is stopped instead of retrying a port that can never answer.
    expect(options?.livePollStore?.getSnapshot().nextScheduledAt).toBeNull()
    liveCard.remove()
  })

  it('LIFE-2: an orphaned VOD tab reports the reconnect state, not a missing replay', async () => {
    runtime.id = undefined
    await navigate('/videos/2806037630')
    expect(mount.updateOverlayPayload).toHaveBeenLastCalledWith(null, EXTENSION_RECONNECT_MESSAGE)
  })
})
