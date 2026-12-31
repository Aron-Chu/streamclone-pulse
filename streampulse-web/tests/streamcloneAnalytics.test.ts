import { beforeEach, describe, expect, it, vi } from 'vitest'
import { configureAnalyticsApi } from '@streampulse/analytics-console'
import type { AnalyticsStreamDetail, AnalyticsStreamsResponse, GameSegment, PulseStreamRecap } from '@streampulse/analytics-console'
import portalTimingFixture from './fixtures/portal_vod_timing_v1.json'

const apiClientMock = vi.fn()
const getBackendUrlMock = vi.fn(() => 'http://127.0.0.1:8081')

vi.mock('../src/lib/apiClient', () => ({
  apiClient: (...args: unknown[]) => apiClientMock(...args),
  getBackendUrl: () => getBackendUrlMock(),
}))

describe('streamcloneAnalytics adapter', () => {
  it('deduplicates only pending summaries and fetches corrected data after settlement', async () => {
    const { fetchPortalStreamSummary } = await import('../src/lib/streamcloneAnalytics')
    let resolve!: (value: { data: { totalMessages: number } }) => void
    apiClientMock.mockReturnValueOnce(new Promise(done => { resolve = done }))
    const first = fetchPortalStreamSummary('summary-refresh')
    const concurrent = fetchPortalStreamSummary('summary-refresh')
    expect(apiClientMock).toHaveBeenCalledTimes(1)
    resolve({ data: { totalMessages: 10 } })
    expect(await first).toEqual(await concurrent)
    apiClientMock.mockResolvedValueOnce({ data: { totalMessages: 20 } })
    expect(await fetchPortalStreamSummary('summary-refresh')).toEqual({ totalMessages: 20 })
    expect(apiClientMock).toHaveBeenCalledTimes(2)
  })

  it('isolates pending summaries by backend and permits failure recovery', async () => {
    const { fetchPortalStreamSummary } = await import('../src/lib/streamcloneAnalytics')
    let reject!: (error: Error) => void
    apiClientMock.mockReturnValueOnce(new Promise((_, fail) => { reject = fail }))
    const old = fetchPortalStreamSummary('summary-origin')
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    apiClientMock.mockResolvedValueOnce({ data: { totalMessages: 20 } })
    const current = fetchPortalStreamSummary('summary-origin')
    expect(apiClientMock).toHaveBeenCalledTimes(2)
    reject(new Error('offline'))
    expect(await old).toBeNull()
    expect(await current).toEqual({ totalMessages: 20 })
    apiClientMock.mockResolvedValueOnce({ data: { totalMessages: 30 } })
    expect(await fetchPortalStreamSummary('summary-origin')).toEqual({ totalMessages: 30 })
  })

  it.each(['getReplayHeatmap', 'getReplayHeatmapDetail'] as const)('%s handles asynchronous failures and preserves query parameters', async method => {
    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    apiClientMock.mockRejectedValueOnce(new Error('unreachable'))
    await expect(portalAnalyticsApi[method]!('s1', 60, 'xqc')).resolves.toBeNull()
    apiClientMock.mockResolvedValueOnce({ data: { windows: [] } })
    await expect(portalAnalyticsApi[method]!('s1', 60, 'xqc')).resolves.toEqual({ windows: [] })
    const path = apiClientMock.mock.calls.at(-1)![0] as string
    expect(path).toContain('/streams/s1/replay-heatmap?window=60')
    expect(path).toContain('channel=xqc')
    expect(path.includes('detail=true')).toBe(method === 'getReplayHeatmapDetail')
  })

  it('asks the storyboard-thumb route by VOD second and passes its 404 reason and 403 back as data', async () => {
    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    const thumb = { sheetUrl: 'https://d1.cloudfront.net/x/storyboards/1-high-0.jpg', sheetWidth: 1100, sheetHeight: 1240, cropX: 0, cropY: 0, cropW: 220, cropH: 124 }
    apiClientMock.mockResolvedValueOnce({ data: thumb })
    await expect(portalAnalyticsApi.getVodStoryboardThumb('2899924626', 3049.7)).resolves.toEqual(thumb)
    expect(apiClientMock.mock.calls.at(-1)![0]).toBe('/v1/analytics/vods/2899924626/storyboard-thumb?offsetSec=3049')
    apiClientMock.mockRejectedValueOnce({ kind: 'bad_request', status: 404, message: 'HTTP 404', body: { reason: 'no_storyboard' } })
    await expect(portalAnalyticsApi.getVodStoryboardThumb('2899924626', 10)).resolves.toEqual({ reason: 'no_storyboard' })
    apiClientMock.mockRejectedValueOnce({ kind: 'bad_request', status: 403, message: 'HTTP 403' })
    await expect(portalAnalyticsApi.getVodStoryboardThumb('2899924626', 10)).resolves.toEqual({ statusCode: 403 })
    apiClientMock.mockRejectedValueOnce({ kind: 'bad_request', status: 404, message: 'HTTP 404', body: { error: '404 page not found' } })
    await expect(portalAnalyticsApi.getVodStoryboardThumb('2899924626', 10)).resolves.toBeNull()
    apiClientMock.mockRejectedValueOnce(new Error('unreachable'))
    await expect(portalAnalyticsApi.getVodStoryboardThumb('2899924626', 10)).resolves.toBeNull()
    const calls = apiClientMock.mock.calls.length
    await expect(portalAnalyticsApi.getVodStoryboardThumb('not-a-vod', 10)).resolves.toBeNull()
    await expect(portalAnalyticsApi.getVodStoryboardThumb('2899924626', -1)).resolves.toBeNull()
    expect(apiClientMock.mock.calls.length).toBe(calls)
  })

  it('preserves an absent source observation on status cache miss or expiry', async () => {
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    apiClientMock.mockResolvedValue({ data: { streamId: '123', availability: { chartUsable: true, vodState: 'pending_live' } } })
    const status = await portalAnalyticsApi.getStreamStatus!('123')
    expect(status).not.toHaveProperty('vodId')
    expect(status).not.toHaveProperty('vodAlignSeconds')
    expect(status).not.toHaveProperty('vodDurationSeconds')
    expect(status).toMatchObject({ availability: { chartUsable: true } })
    expect((status as { availability: object }).availability).not.toHaveProperty('vodState')
  })
  it('status cannot promote unverified or cross-stream replay identities', async () => {
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    apiClientMock.mockResolvedValue({ data: { streamId: '123', state: 'live', vodId: '2865942971', vodAlignSeconds: 5,
      vodDurationSeconds: 1000, availability: { vodId: '2865942971', vodState: 'linked', liveDvrState: 'live', chartUsable: true } } })
    const status = await portalAnalyticsApi.getStreamStatus!('123')
    expect(status).toMatchObject({ vodId: '', state: undefined, vodAlignSeconds: undefined, vodDurationSeconds: undefined,
      availability: { vodId: '', vodState: 'request_failed', chartUsable: true } })
    expect((status as { availability: object }).availability).not.toHaveProperty('liveDvrState')
    apiClientMock.mockResolvedValue({ data: { streamId: 'other', ...portalTimingFixture } })
    expect(await portalAnalyticsApi.getStreamStatus!('123')).toBeNull()
  })
  it('does not treat future lifecycle observations as live or ended evidence', async () => {
    const { portalLifecycleDetailState } = await import('../src/lib/streamcloneAnalytics')
    const now = Date.now()
    const stream = { streamId: '123', login: 'example', startedAt: new Date(now - 60_000).toISOString(),
      lifecycleObservedAt: new Date(now + 30_000).toISOString(), lifecycleDetectedAt: new Date(now + 31_000).toISOString() }
    expect(portalLifecycleDetailState({ ...stream, lifecycleState: 'confirmed_live' }, 'live')).toBe('unknown')
    expect(portalLifecycleDetailState({ ...stream, lifecycleState: 'confirmed_ended' }, 'historical')).toBe('unknown')
    expect(portalLifecycleDetailState({ ...stream, lifecycleObservedAt: new Date(now - 1000).toISOString(), lifecycleState: 'confirmed_live' }, 'live')).toBe('live')
  })
  it('preserves the Go archive timing bounds and rejects a failed timing recheck', async () => {
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    let body = portalTimingFixture
    apiClientMock.mockImplementation(async (path: string) => ({ data: path.endsWith('/321192454233') ? body : { minutes: [], rollups: [], sources: [], items: [] } }))
    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    const detail = await portalAnalyticsApi.getAnalyticsStream('321192454233') as AnalyticsStreamDetail
    expect(detail.vodAlignSeconds).toBe(-75.5)
    expect(detail.vodDurationSeconds).toBe(18000)
    body = { ...portalTimingFixture, vodTiming: { ...portalTimingFixture.vodTiming, state: 'unavailable' } }
    const failed = await portalAnalyticsApi.getAnalyticsStream('321192454233') as AnalyticsStreamDetail
    expect(failed.vodAlignSeconds).toBeUndefined()
  })
  it('does not forward late legacy EndedAt into hosted detail or list consumers', async () => {
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    const stream = { streamId: '123', login: 'example', startedAt: '2026-08-01T10:00:00Z', endedAt: '2026-09-01T10:00:00Z' }
    apiClientMock.mockResolvedValue({ data: { channel: 'example', state: 'historical', stream, items: [stream], updatedAt: Date.now(), rollups: [] } })
    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    const live = await portalAnalyticsApi.getAnalyticsLive('example') as AnalyticsStreamDetail
    expect(live.state).toBe('unknown')
    expect(live.stream?.endedAt).toBeUndefined()
    expect(live.stream?.lifecycleState).toBe('unknown')
    const list = await portalAnalyticsApi.getAnalyticsStreams('example') as AnalyticsStreamsResponse
    expect(list.items[0].endedAt).toBeUndefined()
    expect(list.items[0].lifecycleState).toBe('unknown')
  })
  it('clears wrong-typed stream text before the channel and session console render it', async () => {
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    const stream = { streamId: '123', login: 'example', startedAt: '2026-08-01T10:00:00Z',
      title: { hostile: true }, category: 7, displayName: ['x'] }
    apiClientMock.mockResolvedValue({ data: { channel: 'example', state: 'historical', streamId: '123', stream,
      items: [stream, { ...stream, streamId: '124', title: 'Kept title', category: 'Just Chatting' }], updatedAt: Date.now(), rollups: [], minutes: [] } })
    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    const surfaces = [
      (await portalAnalyticsApi.getAnalyticsLive('example') as AnalyticsStreamDetail).stream,
      (await portalAnalyticsApi.getAnalyticsStream('123') as AnalyticsStreamDetail).stream,
      ((await portalAnalyticsApi.getStreamStatus!('123')) as { stream?: AnalyticsStreamDetail['stream'] } | null)?.stream,
      (await portalAnalyticsApi.getAnalyticsStreams('example') as AnalyticsStreamsResponse).items[0],
    ]
    for (const row of surfaces) {
      expect(row).toMatchObject({ streamId: '123', login: 'example' })
      expect(row?.title).toBeUndefined()
      expect(row?.category).toBeUndefined()
      expect(row?.displayName).toBeUndefined()
    }
    const list = await portalAnalyticsApi.getAnalyticsStreams('example') as AnalyticsStreamsResponse
    expect(list.items[1]).toMatchObject({ title: 'Kept title', category: 'Just Chatting' })
    const history = await portalAnalyticsApi.getChannelStreamHistory('example') as { items: Array<Record<string, unknown>> }
    expect(history.items[0]).toMatchObject({ streamId: '123', displayName: 'example', title: undefined, category: undefined })
    expect(history.items[1]).toMatchObject({ title: 'Kept title', category: 'Just Chatting' })
  })
  const minute = (index: number) => ({
    minuteTs: new Date(Date.now() + index * 60_000).toISOString(),
    viewerAvg: 0,
    viewerMax: 0,
    viewerLatest: 0,
    viewerSamples: 0,
    chatCount: 1,
    totalEmoteCount: 0,
    seventvEmoteCount: 0,
    emotes: {},
  })

  beforeEach(() => {
    apiClientMock.mockReset()
    getBackendUrlMock.mockReset().mockReturnValue('http://127.0.0.1:8081')
    vi.resetModules()
  })

  it('deriveClientGameSegments skips placeholder categories', async () => {
    const { deriveClientGameSegments } = await import('../src/lib/streamcloneAnalytics')
    const detail: Pick<AnalyticsStreamDetail, 'stream' | 'rollups'> = {
      stream: {
        streamId: '123',
        login: 'eliasn97',
        startedAt: new Date().toISOString(),
        category: 'Live',
      },
      rollups: [minute(0)],
    }
    expect(deriveClientGameSegments('123', detail)).toEqual([])
  })

  it('deriveClientGameSegments builds one segment from category and rollups', async () => {
    const { deriveClientGameSegments } = await import('../src/lib/streamcloneAnalytics')
    const detail: Pick<AnalyticsStreamDetail, 'stream' | 'rollups'> = {
      stream: {
        streamId: '123',
        login: 'eliasn97',
        startedAt: new Date().toISOString(),
        category: 'Just Chatting',
      },
      rollups: [minute(0), minute(1), minute(2)],
    }
    expect(deriveClientGameSegments('123', detail)).toEqual([
      {
        id: 0,
        streamId: '123',
        gameName: 'Just Chatting',
        boxArtUrl: '',
        offsetSeconds: 0,
        durationSeconds: 180,
        createdAt: new Date(0).toISOString(),
      },
    ])
  })

  it('deriveClientGameSegments prefers momentRollups span over downsampled chart rollups', async () => {
    const { deriveClientGameSegments } = await import('../src/lib/streamcloneAnalytics')
    const start = Date.parse('2026-07-04T10:00:00Z')
    const momentRollups = Array.from({ length: 480 }, (_, i) => ({
      ...minute(i),
      minuteTs: new Date(start + i * 60_000).toISOString(),
    }))
    const chartRollups = [momentRollups[0], momentRollups[239]]
    const detail: Pick<AnalyticsStreamDetail, 'stream' | 'rollups' | 'momentRollups'> = {
      stream: {
        streamId: '123',
        login: 'eliasn97',
        startedAt: new Date(start).toISOString(),
        category: 'Just Chatting',
      },
      rollups: chartRollups,
      momentRollups,
    }
    const segments = deriveClientGameSegments('123', detail)
    expect(segments).toHaveLength(1)
    // 480 minutes inclusive span = 479 * 60 + 60 = 28800s (8h), not 240 * 60 from chart point count.
    expect(segments[0]?.durationSeconds).toBe(28_800)
  })

  it('getAnalyticsStream + getPulseStreamRecap pass through remapped portal streamId (no rewrite to request id)', async () => {
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    const requestId = 'alias-stream-A'
    const remappedId = 'canonical-stream-B'
    const startedAt = '2026-07-11T18:00:00.000Z'
    apiClientMock.mockImplementation((path: string) => {
      if (path.includes('/channels/') && path.includes('/emotes')) {
        return Promise.resolve({ data: { topEmotes: [] } })
      }
      expect(path).toContain(`/streams/${encodeURIComponent(requestId)}`)
      if (path.endsWith('/minutes')) {
        return Promise.resolve({
          data: {
            streamId: remappedId,
            channel: 'denims',
            startedAt,
            minutes: [{ offsetSeconds: 0, chatCount: 1 }],
            updatedAt: Date.now(),
          },
        })
      }
      if (path.endsWith('/summary')) {
        return Promise.resolve({
          data: {
            channel: 'denims',
            stream: { streamId: remappedId, login: 'denims', startedAt },
            topEmotes: [],
            updatedAt: Date.now(),
          },
        })
      }
      if (path.endsWith('/recap')) {
        return Promise.resolve({
          data: {
            streamId: remappedId,
            login: 'denims',
            topMoments: [],
            topEmotes: [],
          },
        })
      }
      return Promise.resolve({
        data: {
          channel: 'denims',
          state: 'historical',
          stream: {
            streamId: remappedId,
            login: 'denims',
            startedAt,
          },
          sources: [],
          updatedAt: Date.now(),
        },
      })
    })

    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    const detail = (await portalAnalyticsApi.getAnalyticsStream(requestId)) as AnalyticsStreamDetail
    const recap = (await portalAnalyticsApi.getPulseStreamRecap(requestId)) as PulseStreamRecap | null

    expect(detail.stream?.streamId).toBe(remappedId)
    expect(detail.stream?.streamId).not.toBe(requestId)
    expect(recap?.streamId).toBe(remappedId)
    expect(recap?.streamId).not.toBe(requestId)
  })

  it('uses the live payload when a current stream detail is incorrectly canonicalized', async () => {
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    const requestedId = '319980544860'
    const staleCanonicalId = '317250898295'
    const currentStartedAt = '2026-08-20T02:02:49Z'
    const staleStartedAt = '2026-08-17T02:03:38Z'

    apiClientMock.mockImplementation((path: string) => {
      if (path === '/v1/portal/analytics/channels/caseoh_/live') {
        return Promise.resolve({
          data: {
            channel: 'caseoh_',
            state: 'live',
            stream: {
              streamId: requestedId,
              login: 'caseoh_',
              startedAt: currentStartedAt,
              category: 'Mile 27',
              currentViewers: 58_000,
            },
            rollups: [],
            topEmotes: [],
            sources: [],
            updatedAt: Date.now(),
          },
        })
      }
      if (path.includes('/channels/caseoh_/emotes')) {
        return Promise.resolve({ data: { topEmotes: [] } })
      }
      if (path.endsWith('/minutes')) {
        return Promise.resolve({
          data: {
            streamId: staleCanonicalId,
            channel: 'caseoh_',
            startedAt: staleStartedAt,
            minutes: [{ offsetSeconds: 0, chatCount: 1 }],
            updatedAt: Date.now(),
          },
        })
      }
      if (path.endsWith('/summary')) {
        return Promise.resolve({
          data: {
            channel: 'caseoh_',
            stream: { streamId: staleCanonicalId, login: 'caseoh_', startedAt: staleStartedAt },
            topEmotes: [],
            updatedAt: Date.now(),
          },
        })
      }
      if (path === `/v1/portal/analytics/streams/${requestedId}`) {
        return Promise.resolve({
          data: {
            channel: 'caseoh_',
            state: 'live',
            stream: { streamId: staleCanonicalId, login: 'caseoh_', startedAt: staleStartedAt },
            sources: [],
            updatedAt: Date.now(),
          },
        })
      }
      return Promise.reject(new Error(`unexpected path ${path}`))
    })

    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    const detail = (await portalAnalyticsApi.getAnalyticsStream(requestedId, {
      sparse: false,
      channel: 'caseoh_',
    })) as AnalyticsStreamDetail

    expect(detail.stream?.streamId).toBe(requestedId)
    expect(detail.stream?.startedAt).toBe(new Date(currentStartedAt).toISOString())
    expect(detail.stream?.category).toBe('Mile 27')
    expect(apiClientMock).toHaveBeenCalledWith('/v1/portal/analytics/channels/caseoh_/live')
    // The minute read that started with the detail read is dropped and cancelled.
    const minutesCall = apiClientMock.mock.calls.find(([path]) => String(path).endsWith('/minutes'))
    expect((minutesCall?.[1] as { signal?: AbortSignal } | undefined)?.signal?.aborted).toBe(true)
  })

  describe('session minute read alongside the detail read', () => {
    const hostedStream = (path: string) => `/v1/portal/analytics/streams/s1${path}`
    const startedAt = '2026-08-01T00:00:00.000Z'
    const detailBody = { channel: 'xqc', state: 'historical', stream: { streamId: 's1', login: 'xqc', startedAt }, sources: [], updatedAt: 0 }
    const minutesBody = { streamId: 's1', channel: 'xqc', startedAt, minutes: [{ offsetSeconds: 60, chatCount: 5 }], updatedAt: 0 }
    const pendingUntilAborted = (signal?: AbortSignal) => new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject({ kind: 'aborted', message: 'Request was cancelled', status: 0 }), { once: true })
    })

    it('starts /minutes before the detail read settles and keeps its timeout', async () => {
      getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
      let resolveDetail!: (value: unknown) => void
      apiClientMock.mockImplementation((path: string) => {
        if (path === hostedStream('')) return new Promise(done => { resolveDetail = done })
        if (path === hostedStream('/minutes')) return Promise.resolve({ data: minutesBody })
        return Promise.reject(new Error(`unexpected ${path}`))
      })
      const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
      const { PORTAL_MINUTES_TIMEOUT_MS } = await import('../src/lib/timelineDownsample')
      const { SLOW_READ_TIMEOUT_MS } = await import('../src/lib/portalTimeouts')
      const pending = portalAnalyticsApi.getAnalyticsStream('s1', { sparse: false, channel: 'xqc' })

      expect(apiClientMock).toHaveBeenCalledWith(hostedStream('/minutes'), expect.objectContaining({ timeoutMs: PORTAL_MINUTES_TIMEOUT_MS }))
      expect(apiClientMock).toHaveBeenCalledWith(hostedStream(''), expect.objectContaining({ timeoutMs: SLOW_READ_TIMEOUT_MS }))
      resolveDetail({ data: detailBody })
      const detail = await pending as AnalyticsStreamDetail
      expect(detail.rollups).toHaveLength(1)
      expect(detail.rollups[0]?.chatCount).toBe(5)
      expect(detail.minutesUnavailable).toBe(false)
      expect(detail.minutesReadFailed).toBeUndefined()
      expect(apiClientMock).toHaveBeenCalledTimes(2)
    })

    it('cancels the minute read when the detail read fails, with no second error', async () => {
      getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      let minutesSignal: AbortSignal | undefined
      apiClientMock.mockImplementation((path: string, init?: { signal?: AbortSignal }) => {
        if (path === hostedStream('/minutes')) {
          minutesSignal = init?.signal
          return pendingUntilAborted(init?.signal)
        }
        return Promise.reject({ kind: 'timeout', message: 'Request deadline exceeded', status: 0 })
      })
      const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')

      await expect(portalAnalyticsApi.getAnalyticsStream('s1', { sparse: false, channel: 'xqc' }))
        .rejects.toMatchObject({ kind: 'timeout' })
      expect(minutesSignal?.aborted).toBe(true)
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(warn).not.toHaveBeenCalled()
      expect(error).not.toHaveBeenCalled()
      warn.mockRestore()
      error.mockRestore()
    })

    it('still reports a failed minute read once when the detail read succeeds', async () => {
      getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      apiClientMock.mockImplementation((path: string) => {
        if (path === hostedStream('')) return Promise.resolve({ data: detailBody })
        if (path === hostedStream('/minutes')) return Promise.reject({ kind: 'server', message: 'HTTP 503', status: 503 })
        return Promise.reject(new Error(`unexpected ${path}`))
      })
      const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')

      const detail = await portalAnalyticsApi.getAnalyticsStream('s1', { sparse: false, channel: 'xqc' }) as AnalyticsStreamDetail
      expect(detail.minutesUnavailable).toBe(true)
      expect(detail.minutesReadFailed).toBe(true)
      expect(detail.rollups).toEqual([])
      expect(warn.mock.calls.filter(([line]) => String(line).includes('portal minutes unavailable'))).toHaveLength(1)
      warn.mockRestore()
    })
  })

  it('getAnalyticsLive maps viewerSamples and chatMessages from portal stream record', async () => {
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    apiClientMock.mockImplementation((path: string) => {
      if (path.includes('/live')) {
        return Promise.resolve({
          data: {
            channel: 'eliasn97',
            state: 'live',
            stream: {
              streamId: '999',
              login: 'eliasn97',
              startedAt: new Date().toISOString(),
              category: 'Just Chatting',
              viewerSamples: 42,
              chatMessages: 12_345,
            },
            rollups: [],
            topEmotes: [],
            sources: [],
            updatedAt: Date.now(),
          },
        })
      }
      if (path.includes('/emotes')) {
        return Promise.resolve({ data: { items: [] } })
      }
      return Promise.reject(new Error(`unexpected path ${path}`))
    })

    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    const detail = (await portalAnalyticsApi.getAnalyticsLive('eliasn97')) as AnalyticsStreamDetail
    expect(detail.stream?.viewerSamples).toBe(42)
    expect(detail.stream?.chatMessages).toBe(12_345)
  })

  it('passes validated signal provenance through detail, full rollups, chart rollups, and recap moments', async () => {
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    const measuredZero = {
      state: 'measured',
      observedAt: '2026-07-11T18:00:00.000Z',
      source: 'live',
      value: 0,
    }
    const partial = {
      state: 'partial',
      observedAt: '2026-07-11T18:00:00.000Z',
      coveragePct: 70,
      source: 'ivr',
    }
    const staleWatermark = {
      state: 'stale',
      observedThrough: '2026-07-11T18:05:00.000Z',
      coveragePct: 82,
      source: 'live',
    }
    const confirmedPeak = {
      state: 'measured',
      observedAt: '2026-07-11T18:04:00.000Z',
      confirmed: true,
      detector: 'heatmap:chat_spike',
      value: 88,
    }
    const minutes = Array.from({ length: 300 }, (_, index) => ({
      offsetSeconds: index * 60,
      viewerAvg: 0,
      viewerLatest: 0,
      viewerSamples: 0,
      chatCount: index,
      signalObservations: { chat: measuredZero, emotes: partial },
    }))
    apiClientMock.mockImplementation((path: string) => {
      if (path.endsWith('/minutes')) {
        return Promise.resolve({
          data: {
            streamId: 'provenance-stream',
            channel: 'denims',
            startedAt: '2026-07-11T18:00:00.000Z',
            minutes,
            updatedAt: Date.now(),
          },
        })
      }
      if (path.endsWith('/summary')) {
        return Promise.resolve({ data: { channel: 'denims', topEmotes: [], updatedAt: Date.now() } })
      }
      if (path.endsWith('/recap')) {
        return Promise.resolve({
          data: {
            streamId: 'provenance-stream',
            login: 'denims',
            topMoments: [
              { offsetSeconds: 240, score: 88, peakObservation: confirmedPeak },
              {
                offsetSeconds: 300,
                score: 50,
                peakObservation: { ...confirmedPeak, value: undefined },
              },
            ],
          },
        })
      }
      return Promise.resolve({
        data: {
          channel: 'denims',
          state: 'historical',
          stream: {
            streamId: 'provenance-stream',
            login: 'denims',
            startedAt: '2026-07-11T18:00:00.000Z',
          },
          signalWatermarks: { chat: staleWatermark },
          sources: [],
          updatedAt: Date.now(),
        },
      })
    })

    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    const detail = await portalAnalyticsApi.getAnalyticsStream('provenance-stream') as AnalyticsStreamDetail & {
      signalWatermarks?: { chat?: typeof staleWatermark }
      rollups: Array<AnalyticsStreamDetail['rollups'][number] & {
        signalObservations?: { chat?: typeof measuredZero; emotes?: typeof partial }
      }>
      momentRollups?: Array<AnalyticsStreamDetail['rollups'][number] & {
        signalObservations?: { chat?: typeof measuredZero; emotes?: typeof partial }
      }>
    }
    const recap = await portalAnalyticsApi.getPulseStreamRecap('provenance-stream') as {
      topMoments?: Array<{ peakObservation?: typeof confirmedPeak }>
    }

    expect(detail.signalWatermarks?.chat).toEqual(staleWatermark)
    expect(detail.rollups[0]?.viewerSamples).toBe(0)
    expect(detail.rollups[0]?.signalObservations).toEqual({ chat: measuredZero, emotes: partial })
    expect(detail.momentRollups).toHaveLength(300)
    expect(detail.momentRollups?.[0]?.signalObservations).toEqual({ chat: measuredZero, emotes: partial })
    expect(recap.topMoments?.[0]?.peakObservation).toEqual(confirmedPeak)
    expect(recap.topMoments?.[1]?.peakObservation).toBeUndefined()
  })

  it('getAnalyticsStream resolves per-minute emote images from sanitized BucketEmote.imageUrl, not a fabricated id', async () => {
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    apiClientMock.mockImplementation((path: string) => {
      if (path.endsWith('/minutes')) {
        return Promise.resolve({
          data: {
            streamId: '317839735654',
            channel: 'eliasn97',
            startedAt: '2026-08-01T00:00:00.000Z',
            minutes: [
              {
                offsetSeconds: 60,
                chatCount: 5,
                topEmotes: [
                  { name: 'LUL', provider: 'twitch', imageUrl: 'https://static-cdn.jtvnw.net/emoticons/v2/425618/default/dark/1.0', count: 3 },
                ],
              },
            ],
            updatedAt: Date.now(),
          },
        })
      }
      if (path.endsWith('/summary')) {
        return Promise.resolve({ data: { channel: 'eliasn97', topEmotes: [], updatedAt: Date.now() } })
      }
      return Promise.resolve({
        data: {
          channel: 'eliasn97',
          state: 'historical',
          stream: { streamId: '317839735654', login: 'eliasn97', startedAt: '2026-08-01T00:00:00.000Z' },
          sources: [],
          updatedAt: Date.now(),
        },
      })
    })

    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    configureAnalyticsApi(portalAnalyticsApi)
    const detail = (await portalAnalyticsApi.getAnalyticsStream('317839735654')) as AnalyticsStreamDetail

    expect(detail.rollups).toHaveLength(1)
    const [key] = Object.keys(detail.rollups[0].emotes ?? {})
    const catalogEntry = detail.topEmotes.find((e) => e.key === key)
    expect(catalogEntry?.imageUrl).toBe('https://static-cdn.jtvnw.net/emoticons/v2/425618/default/dark/1.0')
    // The synthetic id must never be treated as the real Twitch numeric emote id.
    expect(catalogEntry?.id).not.toBe('425618')
  })

  it('getAnalyticsStream leaves summary totals to the staged layer-2 query', async () => {
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    apiClientMock.mockImplementation((path: string) => {
      if (path.endsWith('/minutes')) {
        return Promise.resolve({
          data: {
            streamId: '317839735654',
            channel: 'alanzoka',
            startedAt: '2026-08-01T00:00:00.000Z',
            minutes: [
              {
                offsetSeconds: 60,
                chatCount: 5,
                topEmotes: [{ name: 'Sapo', provider: 'seventv', count: 115 }],
              },
            ],
            updatedAt: Date.now(),
          },
        })
      }
      if (path.endsWith('/summary')) {
        return Promise.resolve({
          data: {
            channel: 'alanzoka',
            topEmotes: [{ key: 'seventv:real-id:Sapo', name: 'Sapo', provider: 'seventv', count: 10400 }],
            updatedAt: Date.now(),
          },
        })
      }
      return Promise.resolve({
        data: {
          channel: 'alanzoka',
          state: 'historical',
          stream: { streamId: '317839735654', login: 'alanzoka', startedAt: '2026-08-01T00:00:00.000Z' },
          sources: [],
          updatedAt: Date.now(),
        },
      })
    })

    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    configureAnalyticsApi(portalAnalyticsApi)
    const detail = (await portalAnalyticsApi.getAnalyticsStream('317839735654')) as AnalyticsStreamDetail

    expect(detail.topEmotes[0]?.name).toBe('Sapo')
    expect(detail.topEmotes[0]?.count).toBe(115)
    expect(apiClientMock).not.toHaveBeenCalledWith('/v1/portal/analytics/streams/317839735654/summary')
  })

  it('getAnalyticsStream uses portal totalEmoteCount when topEmotes only expose top three', async () => {
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    apiClientMock.mockImplementation((path: string) => {
      if (path.endsWith('/minutes')) {
        return Promise.resolve({
          data: {
            streamId: '317839735654',
            channel: 'xqc',
            startedAt: '2026-08-01T00:00:00.000Z',
            minutes: [
              {
                offsetSeconds: 60,
                chatCount: 200,
                totalEmoteCount: 200,
                topEmotes: [
                  { name: 'LUL', provider: 'twitch', count: 80 },
                  { name: 'BabyRage', provider: 'twitch', count: 60 },
                  { name: 'Clap', provider: 'twitch', count: 40 },
                ],
              },
            ],
            updatedAt: Date.now(),
          },
        })
      }
      if (path.endsWith('/summary')) {
        return Promise.resolve({ data: { channel: 'xqc', topEmotes: [], updatedAt: Date.now() } })
      }
      return Promise.resolve({
        data: {
          channel: 'xqc',
          state: 'historical',
          stream: { streamId: '317839735654', login: 'xqc', startedAt: '2026-08-01T00:00:00.000Z' },
          sources: [],
          updatedAt: Date.now(),
        },
      })
    })

    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    configureAnalyticsApi(portalAnalyticsApi)
    const detail = (await portalAnalyticsApi.getAnalyticsStream('317839735654')) as AnalyticsStreamDetail

    expect(detail.rollups[0]?.totalEmoteCount).toBe(200)
  })

  it('getAnalyticsStream maps three minute topEmotes into momentRollups for moment ranking', async () => {
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    apiClientMock.mockImplementation((path: string) => {
      if (path.endsWith('/minutes')) {
        return Promise.resolve({
          data: {
            streamId: '317548790616',
            channel: 'zackrawrr',
            startedAt: '2026-08-01T00:00:00.000Z',
            minutes: [
              {
                offsetSeconds: 120,
                chatCount: 420,
                viewerLatest: 18000,
                totalEmoteCount: 95,
                topEmotes: [
                  { name: 'o7', provider: 'seventv', imageUrl: 'https://cdn.example/o7.webp', count: 40 },
                  { name: 'LUL', provider: 'twitch', imageUrl: 'https://cdn.example/lul.webp', count: 35 },
                  { name: 'KEKW', provider: 'twitch', imageUrl: 'https://cdn.example/kekw.webp', count: 20 },
                ],
              },
            ],
            updatedAt: Date.now(),
          },
        })
      }
      if (path.endsWith('/summary')) {
        return Promise.resolve({ data: { channel: 'zackrawrr', topEmotes: [], updatedAt: Date.now() } })
      }
      return Promise.resolve({
        data: {
          channel: 'zackrawrr',
          state: 'historical',
          stream: { streamId: '317548790616', login: 'zackrawrr', startedAt: '2026-08-01T00:00:00.000Z' },
          sources: [{ source: 'analytics_db', state: 'ready' }],
          dataSourceBadges: [{ source: 'analytics_db', state: 'ready', label: 'Analytics Db' }],
          updatedAt: Date.now(),
        },
      })
    })

    const { topEmotesFromRollup } = await import('@streampulse/pulse-core')
    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    configureAnalyticsApi(portalAnalyticsApi)
    const detail = (await portalAnalyticsApi.getAnalyticsStream('317548790616')) as AnalyticsStreamDetail

    expect(detail.sources).toHaveLength(1)
    const momentRollup = detail.momentRollups?.[0]
    expect(Object.keys(momentRollup?.emotes ?? {})).toHaveLength(3)
    const hits = topEmotesFromRollup(momentRollup!, 3, detail.topEmotes)
    expect(hits).toHaveLength(3)
    expect(hits.map((hit) => hit.name)).toEqual(['o7', 'LUL', 'KEKW'])
    expect(hits[0]?.image_url).toContain('o7.webp')
  })

  it('getAnalyticsStream exposes full momentRollups alongside downsampled chart rollups', async () => {
    getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
    const minutes = Array.from({ length: 300 }, (_, i) => ({
      offsetSeconds: (i + 1) * 60,
      chatCount: 10 + i,
      topEmotes: [{ name: 'LUL', provider: 'twitch', count: 5 }],
    }))
    apiClientMock.mockImplementation((path: string) => {
      if (path.endsWith('/minutes')) {
        return Promise.resolve({
          data: {
            streamId: '317839735654',
            channel: 'xqc',
            startedAt: '2026-08-01T00:00:00.000Z',
            minutes,
            updatedAt: Date.now(),
          },
        })
      }
      if (path.endsWith('/summary')) {
        return Promise.resolve({ data: { channel: 'xqc', topEmotes: [], updatedAt: Date.now() } })
      }
      if (path.includes('/channels/') && path.endsWith('/emotes')) {
        return Promise.resolve({ data: { topEmotes: [] } })
      }
      return Promise.resolve({
        data: {
          channel: 'xqc',
          state: 'historical',
          stream: { streamId: '317839735654', login: 'xqc', startedAt: '2026-08-01T00:00:00.000Z' },
          sources: [],
          updatedAt: Date.now(),
        },
      })
    })

    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    configureAnalyticsApi(portalAnalyticsApi)
    const detail = (await portalAnalyticsApi.getAnalyticsStream('317839735654')) as AnalyticsStreamDetail

    expect(detail.momentRollups?.length).toBe(300)
    expect(detail.rollups.length).toBeLessThan(300)
  })

  it('getStreamGameSegments returns empty when games API returns none', async () => {
    apiClientMock.mockResolvedValueOnce({ data: [] })

    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    configureAnalyticsApi(portalAnalyticsApi)
    const segments = await portalAnalyticsApi.getStreamGameSegments('317839735654')

    expect(apiClientMock.mock.calls[0]?.[0]).toBe('/v1/analytics/streams/317839735654/games')
    expect(segments).toEqual([])
    expect(apiClientMock).toHaveBeenCalledTimes(1)
  })

  it('getStreamGameSegments preserves hydrated category art fields', async () => {
    apiClientMock.mockResolvedValueOnce({
      data: [
        {
          id: 1,
          streamId: '317250898295',
          gameName: 'Just Chatting',
          categoryId: '509658',
          boxArtUrl: 'https://static-cdn.jtvnw.net/ttv-boxart/509658-210x280.jpg',
          offsetSeconds: 0,
          durationSeconds: 600,
          source: 'snapshot',
          createdAt: new Date(0).toISOString(),
        },
      ],
    })

    const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
    configureAnalyticsApi(portalAnalyticsApi)
    const segments = await portalAnalyticsApi.getStreamGameSegments('317250898295')

    expect(segments).toHaveLength(1)
    if (!Array.isArray(segments) || segments.length !== 1) {
      throw new Error('expected one game segment')
    }
    const [segment] = segments as GameSegment[]
    expect(segment).toMatchObject({
      categoryId: '509658',
      boxArtUrl: 'https://static-cdn.jtvnw.net/ttv-boxart/509658-210x280.jpg',
    })
  })

  describe('mergePortalTopEmotes', () => {
    it('keeps minute-only emotes when summary exists', async () => {
      const { mergePortalTopEmotes } = await import('../src/lib/streamcloneAnalytics')
      getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')

      const catalog = [
        {
          key: 'bttv:KAYAYA:KAYAYA',
          name: 'KAYAYA',
          provider: 'bttv',
          imageUrl: '/emotes/abc/1x.webp',
          count: 12,
        },
      ]
      const summary = [
        {
          key: 'seventv:BasedGod:BasedGod',
          name: 'BasedGod',
          provider: 'seventv',
          imageUrl: 'https://cdn.7tv.app/emote/01/4x.webp',
          count: 500,
        },
      ]

      const merged = mergePortalTopEmotes(catalog, summary)
      expect(merged).toHaveLength(2)
      expect(merged.find((e) => e.name === 'KAYAYA')).toMatchObject({
        count: 12,
        imageUrl: 'https://api.streampulse.stream/emotes/abc/1x.webp',
      })
    })

    it('summary count overrides minute count for the same emote', async () => {
      const { mergePortalTopEmotes } = await import('../src/lib/streamcloneAnalytics')

      const catalog = [
        {
          key: 'bttv:YEP:YEP',
          name: 'YEP',
          provider: 'bttv',
          imageUrl: 'https://cdn.betterttv.net/emote/123/3x',
          count: 5,
        },
      ]
      const summary = [
        {
          key: 'bttv:YEP:YEP',
          name: 'YEP',
          provider: 'bttv',
          count: 99,
        },
      ]

      const merged = mergePortalTopEmotes(catalog, summary)
      expect(merged).toHaveLength(1)
      expect(merged[0]).toMatchObject({
        name: 'YEP',
        count: 99,
        imageUrl: 'https://cdn.betterttv.net/emote/123/3x',
      })
    })

    it('absolutizes imageUrl from minute catalog when summary lacks one', async () => {
      const { mergePortalTopEmotes } = await import('../src/lib/streamcloneAnalytics')
      getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')

      const catalog = [
        {
          key: 'seventv:PETPET:PETPET',
          name: 'PETPET',
          provider: 'seventv',
          imageUrl: '/emotes/uuid-pet/1x.webp',
          count: 8,
        },
      ]
      const summary = [
        {
          key: 'seventv:PETPET:PETPET',
          name: 'PETPET',
          provider: 'seventv',
          count: 40,
        },
      ]

      const merged = mergePortalTopEmotes(catalog, summary)
      expect(merged[0]?.imageUrl).toBe('https://api.streampulse.stream/emotes/uuid-pet/1x.webp')
    })

    it('fills recap-only 7TV identity from channel emotes catalog', async () => {
      const { mergePortalTopEmotes } = await import('../src/lib/streamcloneAnalytics')
      getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')

      const summary = [
        {
          key: 'ffz:390924:KEKW',
          name: 'KEKW',
          provider: 'ffz',
          imageUrl: 'https://cdn.frankerfacez.com/emoticon/390924/4',
          count: 900,
        },
      ]
      const channelEmotes = [
        {
          key: 'seventv:01ABC:EZ',
          name: 'EZ',
          id: '01ABC',
          provider: 'seventv',
          imageUrl: 'https://cdn.7tv.app/emote/01ABC/4x.webp',
          count: 50,
        },
        {
          key: 'seventv:01DEF:gg',
          name: 'gg',
          id: 'local-uuid',
          provider: 'seventv',
          imageUrl: '/emotes/local-uuid/1x.webp',
          count: 100,
        },
      ]

      const merged = mergePortalTopEmotes([], summary, channelEmotes)
      expect(merged.find((e) => e.name === 'EZ')).toMatchObject({
        imageUrl: 'https://cdn.7tv.app/emote/01ABC/4x.webp',
      })
      expect(merged.find((e) => e.name === 'gg')?.imageUrl).toBe(
        'https://api.streampulse.stream/emotes/local-uuid/1x.webp',
      )
    })
  })

  describe('alignRollupEmoteKeys', () => {
    it('rekeys minute bucket emotes to stream summary keys', async () => {
      const { alignRollupEmoteKeys } = await import('../src/lib/streamcloneAnalytics')
      const topEmotes = [
        {
          key: 'seventv:eece963b-2e60-4957-b358-98224ffc1ece:o7',
          name: 'o7',
          provider: 'seventv',
          count: 100,
        },
      ]
      const rollups = [
        {
          minuteTs: '2026-07-04T18:00:00.000Z',
          viewerAvg: 0,
          viewerMax: 0,
          viewerLatest: 0,
          viewerSamples: 0,
          chatCount: 10,
          totalEmoteCount: 3,
          seventvEmoteCount: 3,
          emotes: { 'seventv:o7:o7': 3 },
        },
      ]
      const aligned = alignRollupEmoteKeys(rollups, topEmotes)
      expect(aligned[0]?.emotes).toEqual({
        'seventv:eece963b-2e60-4957-b358-98224ffc1ece:o7': 3,
      })
    })
  })

  describe('portalMinutesToRollups plot series', () => {
    it('includes quiet minutes with omitted counts in the live chart and chat rate', async () => {
      const { portalMinutesToRollups } = await import('../src/lib/streamcloneAnalytics')
      const { buildChartSeries } = await import('@streampulse/pulse-charts')
      const { buildSessionBarStrip } = await import('../../packages/analytics-console/src/utils/sessionBarStrip')
      const startedAt = '2026-07-13T18:00:00.000Z'
      const { rollups } = portalMinutesToRollups(startedAt, [
        { offsetSeconds: 0, chatCount: 5 },
        { offsetSeconds: 60 },
        { offsetSeconds: 120 },
        { offsetSeconds: 180, chatCount: 7 },
        { offsetSeconds: 240 },
        { offsetSeconds: 300, chatCount: 3 },
      ])
      const chat = buildChartSeries(rollups, new Set()).find(series => series.key === 'chat')
      const strip = buildSessionBarStrip({
        startedAt, rollups, span: { startSec: 0, endSec: 360, levelMinutes: 6 },
        vodLinkState: { status: 'live', label: 'Live', detail: '' },
      })
      expect.soft(chat?.values).toEqual([5, 0, 0, 7, 0, 3])
      expect(strip.figures.find(figure => figure.key === 'chat')?.value).toBe(3)
    })

    it('plots measured chat zero and preserves viewers at a chat gap', async () => {
      const { portalMinutesToRollups } = await import('../src/lib/streamcloneAnalytics')
      const { buildChartSeries, rollupHasMinuteData } = await import('@streampulse/pulse-charts')
      const { rollups } = portalMinutesToRollups('2026-07-13T18:00:00.000Z', [
        { offsetSeconds: 0, chatCount: 0 },
        { offsetSeconds: 60, viewerAvg: 30, viewerSamples: 1, chatMissing: true, chatCount: 99 },
        { offsetSeconds: 120, missing: true, chatMissing: true },
        { offsetSeconds: 180, viewerAvg: 45, viewerSamples: 1 },
      ])
      const series = buildChartSeries(rollups, new Set())
      expect(rollups.map(rollupHasMinuteData)).toEqual([false, true, false, true])
      expect(series.find(({ key }) => key === 'chat')?.values).toEqual([0, null, null, 0])
      expect(series.find(({ key }) => key === 'viewers')?.values).toEqual([null, 30, null, 45])
    })

    it('keeps mid-rank stream-top emotes plottable (EDM-style)', async () => {
      const { portalMinutesToRollups, alignRollupEmoteKeys } = await import(
        '../src/lib/streamcloneAnalytics'
      )
      const { buildChartSeries } = await import('@streampulse/pulse-charts')
      const startedAt = '2026-07-13T18:00:00.000Z'
      const minutes = [
        {
          offsetSeconds: 0,
          chatCount: 200,
          totalEmoteCount: 290,
          topEmotes: [
            { name: 'LOL', provider: 'twitch', count: 100 },
            { name: 'GG', provider: 'twitch', count: 80 },
            { name: 'CTE', provider: 'twitch', count: 70 },
            { name: 'EDM', provider: 'twitch', count: 40 },
          ],
        },
        {
          offsetSeconds: 60,
          chatCount: 210,
          totalEmoteCount: 295,
          topEmotes: [
            { name: 'LOL', provider: 'twitch', count: 105 },
            { name: 'GG', provider: 'twitch', count: 80 },
            { name: 'CTE', provider: 'twitch', count: 70 },
            { name: 'EDM', provider: 'twitch', count: 40 },
          ],
        },
      ]
      const { rollups } = portalMinutesToRollups(startedAt, minutes)
      const topEmotes = [
        { key: 'twitch:1:LOL', name: 'LOL', provider: 'twitch', count: 205 },
        { key: 'twitch:4:EDM', name: 'EDM', provider: 'twitch', count: 80 },
      ]
      const aligned = alignRollupEmoteKeys(rollups, topEmotes)
      const series = buildChartSeries(
        aligned,
        new Set(['twitch:4:EDM']),
        0,
        0,
        false,
      )
      const edm = series.find(item => item.key === 'twitch:4:EDM' || item.label === 'EDM')
      expect(edm).toBeTruthy()
      expect(edm!.max).toBeGreaterThan(0)
    })

    it('dedupes corrupted duplicate offset-0 minutes (does not stack a fake spike at minute 0)', async () => {
      const { portalMinutesToRollups } = await import('../src/lib/streamcloneAnalytics')
      const startedAt = '2026-08-20T21:12:29Z'
      // Reproduces the real stableronaldo /minutes corruption: a block of rows
      // whose offsetSeconds were all collapsed to 0, plus a few real minutes.
      const minutes = [
        ...Array.from({ length: 1122 }, (_, index) => ({
          offsetSeconds: 0,
          chatCount: 500 + index,
          totalEmoteCount: 200 + index,
        })),
        { offsetSeconds: 60, chatCount: 767, totalEmoteCount: 222 },
        { offsetSeconds: 120, chatCount: 810, totalEmoteCount: 240 },
      ]
      const { rollups } = portalMinutesToRollups(startedAt, minutes)
      expect(rollups).toHaveLength(3)
      // The single surviving offset-0 row keeps the values of the LAST duplicate
      // (backend consolidate-by-minute last-wins semantics).
      expect(rollups[0]!.chatCount).toBe(500 + 1121)
      expect(rollups[0]!.totalEmoteCount).toBe(200 + 1121)
      // Real minutes land on their true wall-clock timestamps.
      expect(rollups[1]!.minuteTs).toBe('2026-08-20T21:13:29.000Z')
      expect(rollups[2]!.minuteTs).toBe('2026-08-20T21:14:29.000Z')
    })
  })

  describe('portal history + live honesty', () => {
    it('getChannelStreamHistory uses portal /channels streams on hosted (period ignored)', async () => {
      getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
      apiClientMock.mockResolvedValue({
        data: {
          channel: 'xqc',
          items: [
            {
              streamId: 's1',
              login: 'xqc',
              displayName: 'xQc',
              title: 'test',
              category: 'Just Chatting',
              startedAt: '2026-07-05T19:00:00.000Z',
              endedAt: null,
              peakViewers: 1000,
              viewerSamples: 50,
              chatMessages: 200,
            },
          ],
          updatedAt: Date.now(),
        },
      })

      const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
      configureAnalyticsApi(portalAnalyticsApi)
      const history = (await portalAnalyticsApi.getChannelStreamHistory('xqc', 'all')) as {
        items: Array<{ streamId?: string; id?: string }>
      }

      expect(apiClientMock).toHaveBeenCalledWith('/v1/portal/analytics/channels/xqc/streams?limit=100')
      expect(history.items[0]?.streamId ?? history.items[0]?.id).toBe('s1')
    })

    it('getAnalyticsLive maps coverageStartOffsetSeconds and viewerSource', async () => {
      getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
      apiClientMock.mockResolvedValue({
        data: {
          channel: 'xqc',
          state: 'live',
          stream: {
            streamId: 's1',
            login: 'xqc',
            displayName: 'xQc',
            category: 'Just Chatting',
            startedAt: '2026-07-05T19:00:00.000Z',
          },
          rollups: [{ offsetSeconds: 180, chatCount: 5, viewerAvg: 1000 }],
          topEmotes: [],
          sources: [],
           updatedAt: Date.now(),
           coverageStartOffsetSeconds: 180,
           viewerSource: 'live',
           chatCoverage: {
             chatSpanMinutes: 45,
             streamSpanMinutes: 120,
             coveragePct: 37.5,
             partial: true,
           },
           availability: {
             missingRanges: [{ fromOffsetSeconds: 900, toOffsetSeconds: 1800 }],
           },
        },
      })

      const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
      configureAnalyticsApi(portalAnalyticsApi)
      const detail = (await portalAnalyticsApi.getAnalyticsLive('xqc')) as AnalyticsStreamDetail

       expect(detail.coverageStartOffsetSeconds).toBe(180)
       expect(detail.viewerSource).toBe('live')
       expect(detail.chatCoverage).toEqual({
         chatSpanMinutes: 45,
         streamSpanMinutes: 120,
         coveragePct: 37.5,
         partial: true,
         vodDurationSec: undefined,
       })
     })

    it('rejects operator historical sync on hosted portal routes', async () => {
      getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
      const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
      await expect(portalAnalyticsApi.startHistoricalSync('s1', 'xqc')).rejects.toThrow(
        /not available on the public StreamPulse portal/i,
      )
    })

    it('getAnalyticsStream does not block the first frame on the channel emote catalog', async () => {
      getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
      apiClientMock.mockImplementation((path: string) => {
        if (path.includes('/streams/s1') && !path.includes('/minutes') && !path.includes('/summary')) {
          return Promise.resolve({
            data: {
              channel: 'jynxzi',
              state: 'ended',
              stream: {
                streamId: 's1',
                login: 'jynxzi',
                startedAt: '2026-07-08T18:52:41Z',
              },
              sources: [],
              updatedAt: Date.now(),
            },
          })
        }
        if (path.includes('/minutes')) {
          return Promise.resolve({ data: { minutes: [] } })
        }
        if (path.includes('/summary')) {
          return Promise.resolve({ data: { topEmotes: [] } })
        }
        if (path.includes('/channels/jynxzi/emotes')) {
          return Promise.resolve({
            data: {
              topEmotes: [
                {
                  provider: 'seventv',
                  providerEmoteId: '01ABC',
                  name: '67',
                  imageUrl: 'https://cdn.7tv.app/emote/01ABC/4x.webp',
                  useCount: 100,
                },
              ],
            },
          })
        }
        return Promise.reject(new Error(`unexpected ${path}`))
      })

      const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
      configureAnalyticsApi(portalAnalyticsApi)
      const detail = (await portalAnalyticsApi.getAnalyticsStream('s1', {
        sparse: false,
        channel: 'jynxzi',
      })) as AnalyticsStreamDetail

      expect(apiClientMock).not.toHaveBeenCalledWith('/v1/portal/analytics/channels/jynxzi/emotes?range=30d')
      expect(detail.topEmotes).toEqual([])
    })

    it('does not mutate collection state during public channel navigation', async () => {
      const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
      await expect(portalAnalyticsApi.watchAnalyticsChannel('xqc')).resolves.toEqual({
        ok: false,
        reason: 'explicit_authorization_required',
      })
      expect(apiClientMock).not.toHaveBeenCalled()
    })

    it('does not replace a missing sync source timestamp with the browser clock', async () => {
      getBackendUrlMock.mockReturnValue('https://api.streampulse.stream')
      apiClientMock.mockResolvedValue({ data: { phase: 'completed' } })
      const { portalAnalyticsApi } = await import('../src/lib/streamcloneAnalytics')
      await expect(portalAnalyticsApi.getSyncStatus('s1')).resolves.toBeNull()
    })
  })
})
