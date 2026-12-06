// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { LibraryMoment } from '../src/ui/library/model.ts'
import { MY_MOMENTS_CHANGED, type MyMomentsSnapshot } from '../src/shared/myMoments.ts'
import type { SavedPicture } from '../src/shared/momentPictureStore.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const rows = vi.hoisted(() => new Map<string, SavedPicture>())
vi.mock('../src/shared/momentPictureStore.ts', async importOriginal => {
  const real = await importOriginal<typeof import('../src/shared/momentPictureStore.ts')>()
  return { ...real, momentPictures: new real.MomentPictureStore({
    all: async () => [...rows.values()],
    get: async key => rows.get(key),
    put: async picture => { rows.set(picture.key, picture) },
    remove: async keys => { for (const key of keys) rows.delete(key) },
  }) }
})
const { MyMomentsPage } = await import('../src/options/MyMomentsPage.tsx')

/**
 * A picture the worker stores after the row is listed shows on the open page
 * once the worker says so, without a reload. With no frame kept, the row shows
 * chat's top emote from the minute the page already read.
 */
const scope = 'test|account:one'
const identity = 'xqc:123456:100'
const key = `${scope}\n${identity}`
const moment: LibraryMoment = { id: 'first', channel: 'xqc', title: 'Old replay', vodId: '2806037629', streamId: '123456', offsetSeconds: 100, availability: 'available', note: '', savedAt: Date.UTC(2026, 9, 18) }
const picture: SavedPicture = { key, scope, identity, image: new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }), offset: 102, savedAt: 1_000, bytes: 3 }
const snapshot: MyMomentsSnapshot = {
  scope, production: true, bookmarksState: 'ready', bookmarksAvailable: true, localNotes: {}, deviceBookmarks: [],
  moments: [moment], collections: [], preferences: { captureHistory: true, retentionDays: 30 }, membership: 'free',
  storage: { usedBytes: 0, limitBytes: 25 * 1048576, persistence: 'unknown' }, sync: { kind: 'local' },
}
const emoteUrl = 'https://cdn.7tv.app/emote/01ABC/2x.webp'

let listeners: Array<(message: unknown, sender: chrome.runtime.MessageSender) => void>
beforeEach(() => {
  rows.clear()
  listeners = []
  let n = 0
  Object.assign(URL, { createObjectURL: () => `blob:${location.origin}/${++n}`, revokeObjectURL: () => undefined })
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'test-extension',
      onMessage: { addListener: (fn: typeof listeners[number]) => listeners.push(fn), removeListener: (fn: typeof listeners[number]) => { listeners = listeners.filter(l => l !== fn) } },
      sendMessage: vi.fn(async (message: { type: string }) => {
        if (message.type === 'MY_MOMENTS') return { type: 'MY_MOMENTS', snapshot: structuredClone(snapshot) }
        if (message.type === 'MOMENT_MINUTE') return { type: 'MOMENT_MINUTE', context: {
          provenance: 'snapshot', capturedAt: 1, coverage: 'complete', windowLabel: '', samples: [], selectedMessages: 40, selectedEmotes: 12,
          topEmotes: [{ name: 'catJAM', count: 9, provider: '7TV', staticImageUrl: emoteUrl }] } }
        return undefined
      }),
    },
    storage: {
      sync: { get: vi.fn(async () => ({ backendUrl: 'https://api.streampulse.stream', momentPicturesEnabled: true })), set: vi.fn(async () => undefined) },
      local: { get: vi.fn(async () => ({})), set: vi.fn(async () => undefined) },
      onChanged: { addListener: () => undefined, removeListener: () => undefined },
    },
  })
})
afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren() })

it('shows the top emote until the picture arrives, then the picture without a reload', async () => {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)) }) }
  try {
    await act(async () => root.render(createElement(MyMomentsPage)))
    await settle()
    expect(host.querySelector('.pl-moment img[src^="blob:"]')).toBeNull()
    // With the minute read, its top emote is a chip under the title, not a second copy in the picture slot (F2).
    expect(host.querySelector('.pl-moment .pl-emotes img')?.getAttribute('src')).toBe(emoteUrl)
    expect(host.querySelector('.pl-moment img.pl-media-emote')).toBeNull()
    rows.set(key, picture)
    // A Twitch tab saying so is not the worker.
    await act(async () => { for (const heard of [...listeners]) heard({ type: MY_MOMENTS_CHANGED }, { tab: { id: 3 } as chrome.tabs.Tab }) })
    await settle()
    expect(host.querySelector('.pl-moment img[src^="blob:"]')).toBeNull()
    await act(async () => { for (const heard of [...listeners]) heard({ type: MY_MOMENTS_CHANGED }, {}) })
    await settle()
    expect(host.querySelector('.pl-moment img[src^="blob:"]')).not.toBeNull()
    expect(host.querySelector('.pl-moment img.pl-media-emote')).toBeNull()
  } finally { await act(async () => root.unmount()) }
})
