import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keptPictures } from '../src/background/myMoments.ts'
import { momentIdentity } from '../src/background/myMomentsStore.ts'
import { MESSAGE_SENDER_SCOPE, isSenderAuthorizedForMessage } from '../src/background/pulseBroadcastTargets.ts'
import { pictureKey, type SavedPicture } from '../src/shared/momentPictureStore.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'

/**
 * ★E (Aron, 4 Dec): the panel's My Moments rows show the frame this device
 * kept with each moment (KEPT_PICTURES). The worker answers for the channel
 * the panel names only, from the current scope (signed in, also this device's
 * own saves), and with nothing while Moment pictures is off, in a private
 * window or while the account is held.
 */
const f = vi.hoisted(() => ({ account: { state: 'signed_out' } as Record<string, unknown>, enabled: true, pictures: new Map<string, unknown>() }))
vi.mock('../src/background/privateExtensionStorage.ts', () => import('./helpers/privateRecords.ts'))
vi.mock('../src/background/supporterAccountRuntime.ts', () => ({ bindAccountDataForget: () => undefined,
  supporterAccount: { isInstallationIdentity: async () => false, localAccountId: async () => null, run: async () => f.account } }))
vi.mock('../src/background/api.ts', () => ({ fetchPulseBookmarks: vi.fn(), createPulseBookmark: vi.fn(), deletePulseBookmark: vi.fn() }))
vi.mock('../src/background/momentPictures.ts', () => ({ handleMomentPicture: vi.fn(), wantPicture: vi.fn(async () => undefined) }))
vi.mock('../src/shared/storage.ts', async original => ({ ...await original<object>(), getMomentPicturesEnabled: async () => f.enabled }))
vi.mock('../src/shared/momentPictureStore.ts', async original => {
  const real = await original<typeof import('../src/shared/momentPictureStore.ts')>()
  const rows = f.pictures as Map<string, SavedPicture>
  return { ...real, momentPictures: new real.MomentPictureStore({
    all: async () => [...rows.values()],
    get: async key => rows.get(key),
    put: async picture => { rows.set(picture.key, picture) },
    remove: async keys => { for (const key of keys) rows.delete(key) },
  }) }
})

const root = 'https://api.streampulse.stream'
const localScope = `${root}|local`
const accountScope = `${root}|account:one`
const extensionId = 'abcdefghijklmnopabcdefghijklmnop'
const page = (url: string) => ({ id: extensionId, frameId: 0, tab: { url } })

type Spot = { channel: string; streamId?: string; vodId?: string; offsetSeconds: number }
/** Keeps a picture for `spot` in `scope`, as attach() would, and returns the data URL the worker should answer with. */
function keep(scope: string, spot: Spot, bytes: Uint8Array, offset = spot.offsetSeconds) {
  const identity = momentIdentity({ channel: spot.channel, vodId: spot.vodId ?? null, streamId: spot.streamId, offsetSeconds: spot.offsetSeconds })
  const key = pictureKey(scope, identity)
  f.pictures.set(key, { key, scope, identity, image: new Blob([bytes], { type: 'image/jpeg' }), offset, savedAt: 1, bytes: bytes.length } satisfies SavedPicture)
  return `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`
}
const jpeg = (...rest: number[]) => new Uint8Array([0xff, 0xd8, 0xff, ...rest])
const ask = (spot: Spot) => ({ ...(spot.streamId ? { streamId: spot.streamId } : {}), ...(spot.vodId ? { vodId: spot.vodId } : {}), offsetSeconds: spot.offsetSeconds })

const live = { channel: 'zackrawrr', streamId: '123456', offsetSeconds: 7375 }
const replay = { channel: 'zackrawrr', vodId: '2903344433', offsetSeconds: 120 }
const elsewhere = { channel: 'zackrawrr', vodId: '2903344433', offsetSeconds: 60 }

beforeEach(() => {
  f.account = { state: 'signed_out' }; f.enabled = true; f.pictures.clear()
  vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn(async () => undefined) } })
})
afterEach(() => vi.unstubAllGlobals())

describe('the panel\'s kept pictures', () => {
  it('answers in the order asked, for the named channel and this scope only', async () => {
    const one = keep(localScope, live, jpeg(1), 7374)
    const two = keep(localScope, replay, jpeg(2))
    keep(localScope, { ...live, channel: 'shroud' }, jpeg(3))
    keep(`${root}|account:two`, elsewhere, jpeg(4))
    const answer = await keptPictures('zackrawrr', [ask(live), ask({ ...live, offsetSeconds: 5 }), ask(elsewhere), ask(replay)], {})
    expect(answer).toEqual({ type: 'KEPT_PICTURES', pictures: [{ image: one, offset: 7374 }, null, null, { image: two, offset: 120 }] })
    // The same stream second on another channel is that channel's picture, never this one's.
    expect(await keptPictures('shroud', [ask(live)], {})).toEqual({ type: 'KEPT_PICTURES', pictures: [{ image: keep(localScope, { ...live, channel: 'shroud' }, jpeg(3)), offset: 7375 }] })
  })

  it('signed in: the account\'s pictures, then this device\'s own saves, never another account\'s', async () => {
    f.account = { state: 'linked', accountId: 'one' }
    const own = keep(accountScope, live, jpeg(1))
    keep(localScope, live, jpeg(9))
    const device = keep(localScope, replay, jpeg(2))
    keep(`${root}|account:two`, elsewhere, jpeg(3))
    expect(await keptPictures('zackrawrr', [ask(live), ask(replay), ask(elsewhere)], {}))
      .toEqual({ type: 'KEPT_PICTURES', pictures: [{ image: own, offset: 7375 }, { image: device, offset: 120 }, null] })
  })

  it('sends a large frame whole', async () => {
    const big = new Uint8Array(70_001).map((_, i) => (i * 31) % 256)
    const image = keep(localScope, live, big)
    expect(await keptPictures('zackrawrr', [ask(live)], {})).toEqual({ type: 'KEPT_PICTURES', pictures: [{ image, offset: 7375 }] })
  })

  it('answers with nothing while Moment pictures is off, in a private window, or while the account is held', async () => {
    keep(localScope, live, jpeg(1))
    const none = { type: 'KEPT_PICTURES', pictures: [null, null] }
    f.enabled = false
    expect(await keptPictures('zackrawrr', [ask(live), ask(replay)], {})).toEqual(none)
    f.enabled = true
    expect(await keptPictures('zackrawrr', [ask(live), ask(replay)], { tab: { incognito: true } } as chrome.runtime.MessageSender)).toEqual(none)
    f.account = { state: 'unavailable', linked: true }
    expect(await keptPictures('zackrawrr', [ask(live), ask(replay)], {})).toEqual(none)
  })
})

describe('the KEPT_PICTURES message', () => {
  const moment = { streamId: '123456', offsetSeconds: 7375 }
  it('names one channel and up to 150 moments, each a numeric stream or VOD id and a whole second', () => {
    expect(parseBackgroundRequest({ type: 'KEPT_PICTURES', login: 'ZackRawrr', moments: [moment, { vodId: '2903344433', offsetSeconds: 0 }] }))
      .toEqual({ type: 'KEPT_PICTURES', login: 'zackrawrr', moments: [moment, { vodId: '2903344433', offsetSeconds: 0 }] })
    expect(parseBackgroundRequest({ type: 'KEPT_PICTURES', login: 'zackrawrr', contextVodId: '2903344433', moments: Array(150).fill(moment) }))
      .toEqual({ type: 'KEPT_PICTURES', login: 'zackrawrr', contextVodId: '2903344433', moments: Array(150).fill(moment) })
    for (const bad of [
      { login: 'zackrawrr' }, { login: 'zackrawrr', moments: [] }, { login: 'zackrawrr', moments: Array(151).fill(moment) },
      { moments: [moment] }, { login: '../x', moments: [moment] }, { login: 'zackrawrr', moments: [moment], scope: 'any' },
      { login: 'zackrawrr', moments: [moment], contextVodId: 'abc' }, { login: 'zackrawrr', moments: moment },
      { login: 'zackrawrr', moments: [{ offsetSeconds: 5 }] }, { login: 'zackrawrr', moments: [{ ...moment, channel: 'shroud' }] },
      { login: 'zackrawrr', moments: [{ streamId: '12a', offsetSeconds: 5 }] }, { login: 'zackrawrr', moments: [{ vodId: 2903344433, offsetSeconds: 5 }] },
      { login: 'zackrawrr', moments: [{ streamId: '1', offsetSeconds: -1 }] }, { login: 'zackrawrr', moments: [{ streamId: '1', offsetSeconds: 1.5 }] },
      { login: 'zackrawrr', moments: [{ streamId: '1', offsetSeconds: 7 * 86_400 + 1 }] }, { login: 'zackrawrr', moments: [{ streamId: '1', offsetSeconds: '5' }] },
      { login: 'zackrawrr', moments: [null] },
    ]) expect(parseBackgroundRequest({ type: 'KEPT_PICTURES', ...bad })).toBeNull()
  })

  it('is for extension pages and the panel on its own channel or VOD page only', () => {
    expect(MESSAGE_SENDER_SCOPE.KEPT_PICTURES).toBe('twitch-channel-or-vod')
    expect(isSenderAuthorizedForMessage('KEPT_PICTURES', 'xqc', page('https://www.twitch.tv/xqc'), extensionId)).toBe(true)
    expect(isSenderAuthorizedForMessage('KEPT_PICTURES', 'xqc', page('https://www.twitch.tv/videos/2903344433'), extensionId, '2903344433', 'xqc')).toBe(true)
    // On a VOD page, only the channel the server named for that VOD.
    expect(isSenderAuthorizedForMessage('KEPT_PICTURES', 'shroud', page('https://www.twitch.tv/videos/2903344433'), extensionId, '2903344433', 'xqc')).toBe(false)
    expect(isSenderAuthorizedForMessage('KEPT_PICTURES', 'xqc', page('https://www.twitch.tv/videos/2903344433'), extensionId, '2903344433', null)).toBe(false)
    // Another channel's page, a page with no channel, a VOD page naming another VOD, and a content script that names no channel are refused.
    expect(isSenderAuthorizedForMessage('KEPT_PICTURES', 'xqc', page('https://www.twitch.tv/shroud'), extensionId)).toBe(false)
    expect(isSenderAuthorizedForMessage('KEPT_PICTURES', 'xqc', page('https://www.twitch.tv/directory'), extensionId)).toBe(false)
    expect(isSenderAuthorizedForMessage('KEPT_PICTURES', 'xqc', page('https://www.twitch.tv/videos/1111111111'), extensionId, '2903344433', 'xqc')).toBe(false)
    expect(isSenderAuthorizedForMessage('KEPT_PICTURES', undefined, page('https://www.twitch.tv/xqc'), extensionId)).toBe(false)
    // Another extension is refused outright.
    expect(isSenderAuthorizedForMessage('KEPT_PICTURES', 'xqc', { ...page('https://www.twitch.tv/xqc'), id: 'bcdefghijklmnopabcdefghijklmnopa' }, extensionId)).toBe(false)
  })
})
