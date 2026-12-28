import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as deviceAuth from '../src/background/deviceAuth.ts'
import {
  fetchAnalyticsStreams,
  fetchChannelStreamHistory,
  fetchExtensionHealth,
  fetchExtensionMe,
  fetchPulseChannel,
  fetchStreamClips,
  postVodHint,
} from '../src/background/api.ts'

const HOSTED = 'https://api.streampulse.stream'
const credential = {
  token: `spdev_${'a'.repeat(64)}`,
  principalId: 'c'.repeat(64),
  deviceId: `dev_${'b'.repeat(32)}`,
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  principalKind: 'device' as const,
}

let sent: Array<{ path: string; authorization: string | null }>

beforeEach(() => {
  sent = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    sent.push({ path: new URL(url).pathname, authorization: new Headers(init?.headers).get('Authorization') })
    return new Response(JSON.stringify({ ok: true, items: [] }), { headers: { 'content-type': 'application/json' } })
  }))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the Protect credential only goes to routes that check it', () => {
  it.each([
    ['service health', () => fetchExtensionHealth(HOSTED), '/v1/extension/health'],
    ['stored streams', () => fetchAnalyticsStreams('fixture', 20, HOSTED), '/v1/analytics/channels/fixture/streams'],
    ['stream history', () => fetchChannelStreamHistory('fixture', '30d', HOSTED), '/v1/channels/fixture/streams/history'],
    ['clips', () => fetchStreamClips('fixture', {
      startedAt: '2026-01-01T00:00:00Z', endedAt: '2026-01-01T01:00:00Z',
    }, HOSTED), '/v1/channels/fixture/clips'],
  ])('leaves it off the public %s read', async (_name, read, path) => {
    vi.spyOn(deviceAuth, 'getDeviceCredential').mockResolvedValue(credential)
    await read()
    expect(sent).toEqual([{ path, authorization: null }])
  })

  it('still sends it where the API identifies the browser', async () => {
    vi.spyOn(deviceAuth, 'getDeviceCredential').mockResolvedValue(credential)
    await fetchExtensionMe(HOSTED).catch(() => undefined)
    await fetchPulseChannel('fixture', { baseUrl: HOSTED }).catch(() => undefined)
    await postVodHint('fixture', { streamId: '1', vodId: '2' }, HOSTED)
    expect(sent.map(request => request.path)).toEqual([
      '/v1/extension/me',
      '/v1/extension/pulse/channels/fixture',
      '/v1/extension/pulse/channels/fixture/vod-hint',
    ])
    expect(new Set(sent.map(request => request.authorization))).toEqual(new Set([`Bearer ${credential.token}`]))
  })
})

describe('a VOD hint the hosted API would refuse', () => {
  it('is not sent without a Protect credential', async () => {
    vi.spyOn(deviceAuth, 'getDeviceCredential').mockResolvedValue(null)
    await expect(postVodHint('fixture', { streamId: '1', vodId: '2' }, HOSTED)).rejects.toThrow('vod_hint 401')
    expect(sent).toEqual([])
  })

  it('still reaches a local backend, which accepts it without one', async () => {
    await postVodHint('fixture', { streamId: '1', vodId: '2' }, 'http://localhost:8081')
    expect(sent).toEqual([{ path: '/v1/extension/pulse/channels/fixture/vod-hint', authorization: null }])
  })
})
