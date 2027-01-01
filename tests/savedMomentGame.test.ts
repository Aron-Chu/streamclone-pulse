import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReplayLookups } from '../src/background/bookmarkReplay.ts'
import { bindReplayLookups, channelHistory, handleDeviceBookmarks, handleMyMoments, savePanelBookmark, withKeptGames } from '../src/background/myMoments.ts'
import { emptyPersonalData, recordWatched, type PersonalData } from '../src/background/myMomentsStore.ts'
import { MESSAGE_SENDER_SCOPE, isSenderAuthorizedForMessage } from '../src/background/pulseBroadcastTargets.ts'
import { keptGame } from '../src/shared/keptGame.ts'
import type { PulseBookmark } from '../src/shared/messages.ts'
import type { ChannelHistoryItem, DeviceBookmark } from '../src/shared/myMoments.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import type { LibraryMoment } from '../src/ui/library/model.ts'

/**
 * G1 (Aron, 2 Dec): a new save, and a new History entry, keep the game the
 * panel showed at that second, on this device only. The panel's History of the
 * channel on screen (CHANNEL_HISTORY) reads this device's History of that
 * login only; every channel's History stays on the extension's own page.
 */
const f = vi.hoisted(() => ({ accountId: null as string | null, pages: vi.fn(), save: vi.fn(), remove: vi.fn(), data: new Map<string, PersonalData>() }))
vi.mock('../src/background/privateExtensionStorage.ts', () => import('./helpers/privateRecords.ts'))
vi.mock('../src/background/supporterAccountRuntime.ts', () => ({ bindAccountDataForget: () => undefined,
  supporterAccount: { isInstallationIdentity: async () => false, run: async () => f.accountId ? { state: 'linked', accountId: f.accountId } : { state: 'signed_out' } } }))
vi.mock('../src/background/api.ts', () => ({ fetchPulseBookmarks: f.pages, createPulseBookmark: f.save, deletePulseBookmark: f.remove }))
vi.mock('../src/background/myMomentsStore.ts', async original => ({ ...await original<object>(), personalTransaction: async (scope: string, update?: (value: PersonalData) => PersonalData) => {
  const value = f.data.get(scope) ?? emptyPersonalData()
  if (!update) return value
  const next = update(value); f.data.set(scope, next); return next
} }))
vi.mock('../src/background/momentPictures.ts', () => ({ handleMomentPicture: vi.fn(), wantPicture: vi.fn(async () => undefined) }))
const root = 'https://api.streampulse.stream'
const localScope = `${root}|local`
const accountScope = `${root}|account:one`
const extensionId = 'abcdefghijklmnopabcdefghijklmnop'
const CS2 = { name: 'Counter-Strike 2', categoryId: '32399' }
beforeEach(() => {
  f.accountId = null; f.data.clear(); f.pages.mockReset(); f.save.mockReset(); f.remove.mockReset()
  bindReplayLookups({ pastVods: vi.fn<ReplayLookups['pastVods']>().mockResolvedValue([]), liveArchive: vi.fn<ReplayLookups['liveArchive']>().mockResolvedValue(null) })
  vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn(async () => undefined) } })
})
afterEach(() => vi.unstubAllGlobals())

const bookmark = { login: 'zackrawrr', streamId: '123456', offsetSeconds: 7375, label: 'Ace on B site', source: 'extension' }
function parsedSave(extra: Record<string, unknown> = {}) {
  const message = parseBackgroundRequest({ type: 'SAVE_BOOKMARK', bookmark, ...extra })
  if (message?.type !== 'SAVE_BOOKMARK') throw new Error('parser refused the save')
  return message
}
const hosted = (id: string): PulseBookmark => ({ id, login: 'zackrawrr', streamId: '123456', offsetSeconds: 7375, label: 'Ace on B site', notes: '',
  source: 'extension', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
const watched = (channel: string, offsetSeconds: number, jumpedAt: number, game?: typeof CS2): LibraryMoment => ({
  id: `${channel}:123456:${offsetSeconds}`, channel, title: 'Moment', vodId: null, streamId: '123456', offsetSeconds, availability: 'unresolved', note: '',
  jumpedAt, historyExpiresAt: Date.now() + 86_400_000, ...(game ? { game } : {}) })

describe('the kept game: only a name and a numeric category id', () => {
  it('keeps a clean game and refuses anything else', () => {
    expect(keptGame(CS2)).toEqual(CS2)
    expect(keptGame({ name: '  Minecraft ' })).toEqual({ name: 'Minecraft' })
    for (const bad of [null, 'Minecraft', { name: '' }, { name: 'x'.repeat(101) }, { name: 'a\u0007b' }, { name: 'Minecraft', categoryId: '27471a' },
      { name: 'Minecraft', categoryId: 27471 }, { name: 'Minecraft', art: 'https://evil.test/x.jpg' }]) {
      expect(keptGame(bad)).toBeUndefined()
    }
  })

  it('a save and a History record carry a game only in that shape', () => {
    expect(parsedSave({ game: CS2 }).game).toEqual(CS2)
    expect('game' in parsedSave()).toBe(false)
    for (const game of [{ name: 'CS2', boxArtUrl: 'https://evil.test' }, { name: 'a\nb' }, { name: 'CS2', categoryId: '../x' }, 'CS2']) {
      expect(parseBackgroundRequest({ type: 'SAVE_BOOKMARK', bookmark, game })).toBeNull()
    }
    const reference = { id: 'm', channel: 'zackrawrr', title: 'Moment', vodId: null, streamId: '123456', offsetSeconds: 7375, availability: 'unresolved' }
    expect(parseBackgroundRequest({ type: 'MOMENT_CAPTURE', action: 'record', epoch: 5, reference, watchedSeconds: 10, game: CS2 })).toMatchObject({ game: CS2 })
    expect(parseBackgroundRequest({ type: 'MOMENT_CAPTURE', action: 'record', epoch: 5, reference, watchedSeconds: 10, game: { name: 'CS2', x: 1 } })).toBeNull()
  })
})

describe('saves keep their game on this device', () => {
  it('a device save keeps the game on its row; one without keeps none', async () => {
    const { item } = await handleDeviceBookmarks(parsedSave({ game: CS2 }), {}) as { item: DeviceBookmark }
    expect(item.game).toEqual(CS2)
    expect(f.data.get(localScope)?.bookmarks[0]?.game).toEqual(CS2)
    const list = await handleDeviceBookmarks({ type: 'LIST_BOOKMARKS', login: 'zackrawrr', limit: 100 }, {}) as { items: DeviceBookmark[] }
    expect(list.items[0]?.game).toEqual(CS2)
    f.data.clear()
    const plain = await handleDeviceBookmarks(parsedSave(), {}) as { item: DeviceBookmark }
    expect('game' in plain.item).toBe(false)
  })

  it('an account save keeps its game beside the hosted id, never in the post, and the list gets it back', async () => {
    f.accountId = 'one'
    f.save.mockResolvedValue(hosted('h1'))
    await savePanelBookmark(parsedSave({ game: CS2 }), {})
    expect(JSON.stringify(f.save.mock.calls[0])).not.toContain('Counter-Strike')
    await vi.waitFor(() => expect(f.data.get(accountScope)?.saveGames?.h1).toEqual(CS2))
    const page = await withKeptGames({ items: [hosted('h1'), hosted('h2')] }, {})
    expect(page.items[0]?.game).toEqual(CS2)
    expect('game' in page.items[1]!).toBe(false)
  })

  it('an unsave drops the kept game with the save', async () => {
    f.accountId = 'one'
    f.data.set(accountScope, { ...emptyPersonalData(), saveGames: { h1: CS2 } })
    f.pages.mockResolvedValue({ items: [hosted('h1')] })
    f.remove.mockResolvedValue(undefined)
    await handleMyMoments({ type: 'MY_MOMENTS', action: 'mutate', scope: accountScope, command: { kind: 'unsave', id: 'h1' } }, {})
    expect(f.data.get(accountScope)?.saveGames).toEqual({})
  })
})

describe('History keeps the game it was watched in', () => {
  it('a watch keeps its game, and a later watch without one keeps the first', () => {
    const data = { ...emptyPersonalData(), preferences: { captureHistory: true, retentionDays: 30 as const }, epoch: 5 }
    const first = recordWatched(data, { ...watched('zackrawrr', 7375, 0), game: CS2 }, 5, 1_000)
    expect(first.history[0]?.game).toEqual(CS2)
    const again = recordWatched(first, watched('zackrawrr', 7375, 0), 5, 2_000)
    expect(again.history).toHaveLength(1)
    expect(again.history[0]).toMatchObject({ jumpedAt: 2_000, game: CS2 })
  })

  it('the record from the channel page keeps the game it carries', async () => {
    f.data.set(localScope, { ...emptyPersonalData(), preferences: { captureHistory: true, retentionDays: 30 }, epoch: 5 })
    const reference = { id: 'm', channel: 'zackrawrr', title: 'Moment', vodId: null, streamId: '123456', offsetSeconds: 7375, availability: 'unresolved' as const }
    const result = await handleMyMoments({ type: 'MOMENT_CAPTURE', action: 'record', epoch: 5, reference, watchedSeconds: 10, game: CS2 },
      { tab: { url: 'https://www.twitch.tv/zackrawrr' } } as chrome.runtime.MessageSender)
    expect(result).toEqual({ ok: true })
    expect(f.data.get(localScope)?.history[0]?.game).toEqual(CS2)
  })
})

describe('the panel\'s History of the channel on screen', () => {
  it('lists only that channel, newest first, with each entry\'s game', async () => {
    f.data.set(localScope, { ...emptyPersonalData(), history: [
      watched('zackrawrr', 100, 1_000), watched('shroud', 200, 3_000, CS2), watched('zackrawrr', 300, 2_000, CS2),
      { ...watched('zackrawrr', 400, 4_000), historyExpiresAt: Date.now() - 1 },
    ] })
    const { items } = await channelHistory('zackrawrr', {}) as { items: ChannelHistoryItem[] }
    expect(items.map(m => [m.channel, m.offsetSeconds, m.jumpedAt])).toEqual([['zackrawrr', 300, 2_000], ['zackrawrr', 100, 1_000]])
    expect(items[0]?.game).toEqual(CS2)
    expect('game' in items[1]!).toBe(false)
    // Nothing else of the entry (its note, its expiry) leaves the worker.
    expect(Object.keys(items[0]!).sort()).toEqual(['availability', 'channel', 'game', 'id', 'jumpedAt', 'offsetSeconds', 'streamId', 'title', 'vodId'])
  })

  it('lists nothing in a private window', async () => {
    f.data.set(localScope, { ...emptyPersonalData(), history: [watched('zackrawrr', 100, 1_000)] })
    expect(await channelHistory('zackrawrr', { tab: { incognito: true } } as chrome.runtime.MessageSender)).toEqual({ type: 'CHANNEL_HISTORY', items: [] })
  })

  it('names one channel and nothing else', () => {
    expect(parseBackgroundRequest({ type: 'CHANNEL_HISTORY', login: 'ZackRawrr' })).toEqual({ type: 'CHANNEL_HISTORY', login: 'zackrawrr' })
    expect(parseBackgroundRequest({ type: 'CHANNEL_HISTORY', login: 'zackrawrr', contextVodId: '2903344433' }))
      .toEqual({ type: 'CHANNEL_HISTORY', login: 'zackrawrr', contextVodId: '2903344433' })
    for (const bad of [{}, { login: '../x' }, { login: 'zackrawrr', all: true }, { login: 'zackrawrr', contextVodId: 'abc' }]) {
      expect(parseBackgroundRequest({ type: 'CHANNEL_HISTORY', ...bad })).toBeNull()
    }
  })

  it('is for extension pages and the panel on its own channel or VOD page only', () => {
    expect(MESSAGE_SENDER_SCOPE.CHANNEL_HISTORY).toBe('twitch-channel-or-vod')
    expect(MESSAGE_SENDER_SCOPE.MY_MOMENTS).toBe('extension-page')
    expect(isSenderAuthorizedForMessage('CHANNEL_HISTORY', undefined, { id: extensionId, url: `chrome-extension://${extensionId}/options/index.html` }, extensionId)).toBe(true)
    expect(isSenderAuthorizedForMessage('CHANNEL_HISTORY', 'xqc', { id: extensionId, frameId: 0, tab: { url: 'https://www.twitch.tv/xqc' } }, extensionId)).toBe(true)
    expect(isSenderAuthorizedForMessage('CHANNEL_HISTORY', 'xqc', { id: extensionId, frameId: 0, tab: { url: 'https://www.twitch.tv/videos/2903344433' } }, extensionId, '2903344433', 'xqc')).toBe(true)
    // On a VOD page, only the channel the server named for that VOD.
    expect(isSenderAuthorizedForMessage('CHANNEL_HISTORY', 'shroud', { id: extensionId, frameId: 0, tab: { url: 'https://www.twitch.tv/videos/2903344433' } }, extensionId, '2903344433', 'xqc')).toBe(false)
    expect(isSenderAuthorizedForMessage('CHANNEL_HISTORY', 'xqc', { id: extensionId, frameId: 0, tab: { url: 'https://www.twitch.tv/videos/2903344433' } }, extensionId, '2903344433')).toBe(false)
    // Another channel's page, a page with no channel, a VOD page naming another VOD, and a content script that names no channel are refused.
    expect(isSenderAuthorizedForMessage('CHANNEL_HISTORY', 'xqc', { id: extensionId, frameId: 0, tab: { url: 'https://www.twitch.tv/shroud' } }, extensionId)).toBe(false)
    expect(isSenderAuthorizedForMessage('CHANNEL_HISTORY', 'xqc', { id: extensionId, frameId: 0, tab: { url: 'https://www.twitch.tv/directory' } }, extensionId)).toBe(false)
    expect(isSenderAuthorizedForMessage('CHANNEL_HISTORY', 'xqc', { id: extensionId, frameId: 0, tab: { url: 'https://www.twitch.tv/videos/1111111111' } }, extensionId, '2903344433', 'xqc')).toBe(false)
    expect(isSenderAuthorizedForMessage('CHANNEL_HISTORY', undefined, { id: extensionId, frameId: 0, tab: { url: 'https://www.twitch.tv/xqc' } }, extensionId)).toBe(false)
  })
})
