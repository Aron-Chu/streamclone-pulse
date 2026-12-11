import type { Page } from '@playwright/test'

function build24hActivityPoints(now: number): Array<{
  t: number
  chat: number
  seventv: number
  twitch: number
  bttv: number
  ffz: number
  viewers: number
  emotes: number
  viewerContributors: number
  viewerExpectedContributors: number
  viewerCoverage: 'complete'
  hasChatRollup: true
  bucketComplete: boolean
}> {
  const bucketMs = 6 * 60_000
  const alignedEnd = Math.floor(now / bucketMs) * bucketMs
  const points: Array<{
    t: number
    chat: number
    seventv: number
    twitch: number
    bttv: number
    ffz: number
    viewers: number
    emotes: number
    viewerContributors: number
    viewerExpectedContributors: number
    viewerCoverage: 'complete'
    hasChatRollup: true
    bucketComplete: boolean
  }> = []
  for (let i = 0; i < 240; i += 1) {
    const t = alignedEnd - i * bucketMs
    points.push({
      t,
      chat: 36 + (i % 7) * 6,
      seventv: 8 + (i % 5),
      twitch: 4,
      bttv: 2,
      ffz: 1,
      viewers: i === 80 ? 920_000 : 500_000 + (i % 48) * 2_000,
      emotes: 40 + i,
      viewerContributors: 14,
      viewerExpectedContributors: 14,
      viewerCoverage: 'complete',
      hasChatRollup: true,
      bucketComplete: true,
    })
  }
  return points.sort((a, b) => a.t - b.t)
}

function build7dDiurnalActivityPoints(now: number) {
  const bucketMs = 10 * 60_000
  const end = Math.floor(now / bucketMs) * bucketMs
  return Array.from({ length: 1008 }, (_, index) => {
    const phase = (index / 1008) * Math.PI * 14
    const viewers = Math.round(400_000 + 300_000 * Math.sin(phase))
    return {
      t: end - (1007 - index) * bucketMs,
      chat: 40 + (index % 9) * 5,
      seventv: 8 + (index % 5), twitch: 4, bttv: 2, ffz: 1,
      // Keep the exceptional peak in the visible newest bucket as well as in
      // the historical series so the 7d screenshot cannot silently crop it.
      viewers: index === 700 || index === 1007 ? 1_200_000 : Math.max(100_000, Math.min(700_000, viewers)),
      emotes: 40 + (index % 80), viewerContributors: 14, viewerExpectedContributors: 14,
      viewerCoverage: 'complete' as const, hasChatRollup: true as const, bucketComplete: true,
    }
  })
}

function buildLiveChannels(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const login = index === 0 ? 'xqc' : index === 1 ? 'sodapoppin' : `channel${index}`
    return {
      login,
      displayName: index === 0 ? 'xQc' : login,
      category: 'Just Chatting',
      viewers: 12_000 - index * 200,
      chatPerMin: 200 - index * 3,
      emotesPerMin: 80 - index,
      seventvPerMin: 60 - index,
      coverageState: 'synced',
      trendPct: index % 2 === 0 ? 12 : -4,
    }
  })
}

/** Four live Kick rows, the second partly counted (a webhook gap): `login` is the Kick slug. */
function buildKickChannels() {
  return ['rookroost', 'tidewell', 'emberlane', 'quartzfox'].map((login, index) => ({
    login,
    displayName: login,
    category: 'Just Chatting',
    viewers: 0,
    chatPerMin: 150 - index * 20,
    emotesPerMin: 40 - index,
    seventvPerMin: 0,
    coverageState: 'synced',
    platform: 'kick',
    ...(index === 1 ? { partlyCounted: true } : {}),
  }))
}

export type HubUxMockMode = 'ready' | 'empty' | 'error' | 'zero-live'

export type HubUxMockOptions = {
  historyUnavailable?: boolean
  mode?: HubUxMockMode
  hubDelayMs?: number
  withComparisons?: boolean
  firstMomentProfileImageUrl?: string
  firstMomentArchiveArtwork?: unknown
  firstMomentHandoffRef?: string
  diurnal7d?: boolean
  matchActivityWindow?: boolean
  /** Opt-in legacy successful 24h reply that requires a canonical minute repair. */
  legacySuccessfulCoarseFallback?: boolean
  /** Holds only the canonical 30m reply, so tests can inspect independent live lanes. */
  recentHubGate?: Promise<void>
  /** Broadcast offsets for the two Pulse moments (default 420s and 540s: past the first 5 minutes, which Latest hides). */
  momentOffsets?: [number, number]
  /** More Pulse moments after the two defaults, `minutesBefore` the second one; `chatLift` gives one a measured comparison, its chat that × its earlier average. */
  extraPulseMoments?: Array<{ login: string; streamId: string; offsetSeconds: number; label: string; minutesBefore: number; chatLift?: number }>
  /** The hub's featured stream (default: none qualifies, so the Featured stream card stays off). */
  featuredSession?: unknown
  /** Serves the 24h activity without the buckets this returns false for (index from the oldest): a window the collector missed. */
  keepActivityBucket?: (index: number) => boolean
  /** Each 24h bucket names its top three emotes and certifies its provider counts (default: counts only, no names). */
  bucketEmoteDetail?: boolean
  /** Adds four live Kick rows (one partly counted) and a Kick pool of 25, so the hub splits Busiest into a Twitch and a Kick strip. */
  kickLive?: boolean
}

/**
 * A ready featured stream for xQc, the mock's first live row, with three top moments (shape of the 10-30 07:19Z reply).
 * Its stored name and game differ from the live row's on purpose: the card shows the live row's, as Busiest now does
 * (review 10-30).
 */
export const READY_FEATURED_SESSION = {
  state: 'ready',
  login: 'xqc',
  displayName: 'XQC',
  streamId: 's1',
  category: 'Grand Theft Auto V',
  viewers: 12_000,
  chatPerMin: 200,
  topMoments: [
    { offsetSeconds: 834, score: 39, label: 'Emote spike', topEmoteCode: 'YappingDuck', topEmotes: [{ name: 'YappingDuck', count: 930 }] },
    { offsetSeconds: 5754, score: 36, label: 'Emote spike', topEmoteCode: 'NotLikeThis', topEmotes: [{ name: 'NotLikeThis', count: 1286 }] },
    { offsetSeconds: 2514, score: 34, label: 'Emote spike', topEmoteCode: 'YappingDuck', topEmotes: [{ name: 'YappingDuck', count: 319 }] },
  ],
}

/** What the mock served, for routes a test adds around it. */
export type HubUxMockServed = {
  /** `at` of the two default Pulse moments: each one's own minute. */
  momentAts: [number, number]
  /** Later 24h hub replies carry these buckets (counted back from the newest, 0 = newest) as unmeasured gaps. */
  markUnmeasured: (bucketsAgo: Iterable<number>) => void
}

export async function installHubUxMock(page: Page, options: HubUxMockOptions = {}): Promise<HubUxMockServed> {
  const mode = options.mode ?? 'ready'
  const hubDelayMs = options.hubDelayMs ?? 0
  const noLiveData = mode === 'empty' || mode === 'zero-live'
  const now = options.diurnal7d ? Date.parse('2026-09-13T12:00:00Z') : Date.now()
  const liveChannels = noLiveData || mode === 'error' ? [] : buildLiveChannels(14)
  const kickChannels = options.kickLive && liveChannels.length ? buildKickChannels() : []
  const activityPoints = noLiveData || mode === 'error' ? [] : options.diurnal7d ? build7dDiurnalActivityPoints(now) : build24hActivityPoints(now)
  const unmeasured = new Set<number>()
  /** The 24h reply's points as they stand: emote detail when asked for, unmeasured buckets as gaps. */
  const dayPoints = () => activityPoints.map((point, index) => {
    if (unmeasured.has(activityPoints.length - 1 - index)) {
      return { t: point.t, chat: 0, seventv: 0, viewers: 0, gapKind: 'unmeasured', bucketComplete: true }
    }
    return options.bucketEmoteDetail
      ? { ...point, providerCountsComplete: true, topEmotes: [
          { name: 'KEKW', provider: '7tv', count: 30 },
          { name: 'OMEGALUL', provider: 'bttv', count: 18 },
          { name: 'DinoDance', provider: 'twitch', count: 12 },
        ] }
      : point
  })
  const newsroomMomentAt = activityPoints.length >= 2
    ? activityPoints[activityPoints.length - 2].t
    : now - 6 * 60_000
  const comparisonMetric = (currentPerMin: number, baselinePerMin: number) => ({
    state: 'ready', currentPerMin, baselinePerMin,
    multiplier: currentPerMin / baselinePerMin, absoluteDeltaPerMin: currentPerMin - baselinePerMin,
    currentMeasuredMinutes: 1, currentExpectedMinutes: 1,
    baselineMeasuredMinutes: 30, baselineExpectedMinutes: 30, baselineCoveragePct: 100,
  })
  /** A full measured comparison for a moment at `eventAt`: each signal's [current, earlier average] per minute. */
  const measuredComparison = (eventAt: number, chat: [number, number], emotes: [number, number]) => ({
    baselineKind: 'current_stream_measured_average_before_event', eventAt,
    baselineWindow: { start: eventAt - 30 * 60_000, end: eventAt, expectedMinutes: 30, measuredMinutes: 30, coveragePct: 100 },
    chat: comparisonMetric(...chat), emotes: comparisonMetric(...emotes),
    evidence: { ircBound: true, eventRollupAvailable: true, baselineMeasuredMinutes: 30, baselineExpectedMinutes: 30, baselineCoveragePct: 100 },
  })
  const comparison = options.withComparisons ? measuredComparison(newsroomMomentAt, [393, 160], [133, 40]) : undefined

  await page.addInitScript(() => {
    const resetMarker = 'sp:e2e:hub-storage-reset:v1'
    if (window.sessionStorage.getItem(resetMarker) === 'done') return
    const clearStoragePrefix = (storage: Storage, prefix: string) => {
      const keys: string[] = []
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i)
        if (key?.startsWith(prefix)) keys.push(key)
      }
      keys.forEach((key) => storage.removeItem(key))
    }
    clearStoragePrefix(window.localStorage, 'sp:publicHub:v1:')
    clearStoragePrefix(window.sessionStorage, 'sp:bucketMoments:v1:')
    // Keep cache entries written by the page available across reloads in the
    // same test. A fresh Playwright page/session receives a fresh reset.
    window.sessionStorage.setItem(resetMarker, 'done')
  })

  await page.route(/\/v1\/public\/hub\/moments(\?.*)?$/, async (route) => {
    if (mode === 'error') {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'unavailable' }) })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ready',
        reason: undefined,
        moments: noLiveData
          ? []
          : [
          {
            publicMomentId: 'public-xqc-1',
            login: 'xqc',
            displayName: 'xQc',
            streamId: 'hist-1',
            offsetSeconds: 600,
            score: 88,
            label: 'Corpus peak',
            source: 'corpus',
            confidence: 90,
            vodState: 'vod_ready',
            chatPerMin: 220,
            viewerDelta: 90,
            at: now - 8 * 60 * 60 * 1000 + 120_000,
            topEmotes: [
              { name: 'DinoDance', provider: 'twitch', count: 45, sharePct: 30 },
              { name: 'KEKW', provider: '7tv', count: 12, sharePct: 18 },
            ],
          },
        ],
      }),
    })
  })

  // G1 (emote lock board, 7 Dec): where the map's emotes are used, from the hub's 3-hour where rollups
  await page.route(/\/v1\/public\/hub\/emote-where(\?.*)?$/, async (route) => {
    if (mode === 'error') {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'unavailable' }) })
      return
    }
    const requestedWindow = new URL(route.request().url()).searchParams.get('activityWindow') ?? '24h'
    const windowMinutes = ({ '30m': 30, '24h': 1440, '7d': 10080, '1m': 43200, '3m': 129600, '1y': 525600 } as Record<string, number>)[requestedWindow] ?? 1440
    const through = Math.floor(now / (3 * 3_600_000)) * 3 * 3_600_000
    const since = through - Math.max(3, Math.ceil(windowMinutes / 180) * 3) * 3_600_000
    const row = (name: string, provider: string, total: number, loved: string) => ({
      name, provider, total,
      games: [
        { name: 'Just Chatting', categoryId: '509658', count: Math.round(total * 0.48) },
        { name: 'Minecraft', categoryId: '27471', count: Math.round(total * 0.22) },
        { name: 'Valorant', categoryId: '516575', count: Math.round(total * 0.14) },
      ],
      languages: [
        { code: 'en', count: Math.round(total * 0.61) },
        { code: loved, count: Math.round(total * 0.24) },
        { code: 'es', count: Math.round(total * 0.09) },
      ],
      lovedMostBy: { code: loved, ratio: 3.8 },
    })
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        generatedAt: new Date(now).toISOString(),
        windowMinutes,
        bucketMinutes: 180,
        coveredSince: new Date(since).toISOString(),
        coveredThrough: new Date(through).toISOString(),
        emotes: noLiveData ? [] : [row('KEKW', '7tv', 9000, 'pt-br'), row('OMEGALUL', 'bttv', 5400, 'ja'), row('DinoDance', 'twitch', 3600, 'ko')],
      }),
    })
  })

  await page.route(/\/v1\/public\/hub(\?.*)?$/, async (route) => {
    const requestedWindow = new URL(route.request().url()).searchParams.get('activityWindow') ?? '24h'
    const servingRecent = requestedWindow === '30m'
    const legacyCoarse = options.legacySuccessfulCoarseFallback && !servingRecent
    const requestedMinutes = ({ '30m': 30, '24h': 1440, '7d': 10080, '1m': 43200, '3m': 129600, '1y': 525600 } as Record<string, number>)[requestedWindow] ?? 1440
    const servedWindowMinutes = legacyCoarse ? 30 : options.matchActivityWindow ? requestedMinutes : servingRecent ? 30 : options.diurnal7d ? 10080 : 1440
    const bucketMinutes = options.matchActivityWindow ? Math.max(1, servedWindowMinutes / 240) : servingRecent ? 1 : options.diurnal7d ? 10 : 6
    const recoveringRecent = options.historyUnavailable && servingRecent
    if (options.historyUnavailable && !recoveringRecent) {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'hub_unavailable' }) })
      return
    }
    const servedPoints = options.matchActivityWindow && activityPoints.length ? Array.from({ length: Math.min(240, servedWindowMinutes) }, (_, i) => ({
      ...activityPoints[i % activityPoints.length],
      chat: activityPoints[i % activityPoints.length].chat * bucketMinutes,
      emotes: activityPoints[i % activityPoints.length].emotes * bucketMinutes,
      seventv: activityPoints[i % activityPoints.length].seventv * bucketMinutes,
      twitch: activityPoints[i % activityPoints.length].twitch * bucketMinutes,
      bttv: activityPoints[i % activityPoints.length].bttv * bucketMinutes,
      ffz: activityPoints[i % activityPoints.length].ffz * bucketMinutes,
      t: Math.floor(now / (bucketMinutes * 60_000)) * bucketMinutes * 60_000 - (Math.min(240, servedWindowMinutes) - 1 - i) * bucketMinutes * 60_000,
    })) : servingRecent && activityPoints.length ? Array.from({ length: 30 }, (_, i) => ({
      ...activityPoints[activityPoints.length - 1],
      t: Math.floor(now / 60_000) * 60_000 - (30 - i) * 60_000,
    })) : dayPoints()
    const answeredPoints = options.keepActivityBucket && !servingRecent
      ? servedPoints.filter((_, index) => options.keepActivityBucket!(index))
      : servedPoints
    if (hubDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, hubDelayMs))
    }
    if (servingRecent && options.recentHubGate) await options.recentHubGate
    if (mode === 'error') {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'unavailable' }) })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        generatedAt: new Date(now).toISOString(),
        poolSize: mode === 'empty' ? 0 : 96,
        ...(kickChannels.length ? { kickPoolSize: 25 } : {}),
        corpus: {
          streamsTracked: mode === 'empty' ? 0 : 1200,
          momentsDetected: mode === 'empty' ? 0 : 45000,
          chatMessagesProcessed: mode === 'empty' ? 0 : 9_000_000,
          emotesIndexed: mode === 'empty' ? 0 : 120_000,
          vodsAnalyzed: mode === 'empty' ? 0 : 800,
        },
        coverage: {
          liveChannels: liveChannels.length,
          trackingMax: 300,
          backfillActive: 0,
          backfillMax: 4,
          syncActive: 0,
          emotesIndexed: 120_000,
          databaseOk: true,
          state: 'operational',
        },
        corpusPipeline: {
          generatedAt: new Date(now).toISOString(),
          state: 'healthy',
          topN: 500,
          collectorActive: 40,
          collectorMax: 96,
          roster: {
            live: liveChannels.length,
            collectorTracking: liveChannels.length,
            expectedCollectorRows: liveChannels.length,
            liveCollectorDeficitRows: 0,
            metadataOnly: 0,
            metadataStale: 0,
            admissionDisabled: 0,
            capacityBlocked: 0,
            warming: 0,
            collecting: liveChannels.length,
            viewerOnly: 0,
            zeroChatAfterAge: 0,
          },
        },
        activity: {
          points: answeredPoints,
          windowMinutes: legacyCoarse ? requestedMinutes : servedWindowMinutes,
          servedWindowMinutes,
          bucketMinutes,
          channelCount: liveChannels.length,
          livePoolViewerSum: liveChannels.reduce((sum, ch) => sum + ch.viewers, 0),
          peakViewersAt: servedPoints.reduce(
            (best, p) => (p.viewers > (best?.viewers ?? 0) ? p : best),
            servedPoints[0],
          )?.t,
          // Healthy historical projection contract — without these, the honest
          // chart window resolver clamps the 24h series to 30m (legacy path),
          // leaving every point an unmeasured placeholder and the chart empty.
          source: legacyCoarse ? 'live_pool_fallback' : recoveringRecent ? 'live_pool' : 'historical_projection',
          state: legacyCoarse ? 'degraded' : 'healthy',
          ...(legacyCoarse ? { requestedWindowMinutes: requestedMinutes, reason: 'historical_projection_unavailable' } : {}),
           availableWindowMinutes: servedWindowMinutes,
           accountedWindowMinutes: servedWindowMinutes,
           measuredWindowMinutes: servedWindowMinutes,
        },
        emoteIntel: noLiveData
          ? {
              emotesPerMin: 0,
              topEmoteSharePct: 0,
              uniqueEmotes: 0,
              biggestPeakPerMin: 0,
              seventvSharePct: 0,
              providerShares: [],
            }
          : {
              emotesPerMin: 88,
              topEmoteSharePct: 22,
              uniqueEmotes: 140,
              biggestPeakPerMin: 320,
              seventvSharePct: 61,
              providerShares: [{ provider: '7TV', count: 1200, sharePct: 58 }],
            },
        topEmotes: noLiveData ? [] : [
          { name: 'KEKW', provider: '7tv', count: 900, sharePct: 22 },
          { name: 'OMEGALUL', provider: 'bttv', count: 640, sharePct: 16 },
        ],
        topMovers: noLiveData ? [] : [
          { login: 'xqc', displayName: 'xQc', emotesPerMin: 40, seventvPerMin: 30 },
          { login: 'sodapoppin', displayName: 'sodapoppin', emotesPerMin: 35, seventvPerMin: 28 },
          { login: 'channel2', displayName: 'channel2', emotesPerMin: 30, seventvPerMin: 22 },
        ],
        liveChannels: [...liveChannels, ...kickChannels],
        moments: [],
        livePulseMoments: noLiveData ? [] : [
          {
            publicMomentId: 'public-xqc-1',
            login: 'xqc',
            displayName: 'xQc',
            streamId: 's1',
            profileImageUrl: options.firstMomentProfileImageUrl,
            archiveArtwork: options.firstMomentArchiveArtwork,
            handoffRef: options.firstMomentHandoffRef,
            offsetSeconds: options.momentOffsets?.[0] ?? 420,
            comparison,
            score: 92,
            label: 'Twitch emote spike',
            kind: 'emote_spike',
            source: 'live_irc',
            confidence: 97,
            vodState: 'live_only',
            chatPerMin: 393,
            emotesPerMin: 133,
            viewers: 12_000,
            viewerDelta: 'no change',
            category: 'Minecraft',
            at: newsroomMomentAt,
            topEmotes: [
              { name: 'DinoDance', provider: 'twitch', count: 123, sharePct: 39.2 },
              { name: 'KEKW', provider: '7tv', count: 10, sharePct: 28.5 },
            ],
          },
          {
            publicMomentId: 'public-soda-1',
            login: 'sodapoppin',
            displayName: 'sodapoppin',
            streamId: 's2',
            offsetSeconds: options.momentOffsets?.[1] ?? 540,
            score: 84,
            label: 'Chat spike',
            kind: 'chat_spike',
            source: 'live_irc',
            confidence: 91,
            vodState: 'live_only',
            chatPerMin: 280,
            emotesPerMin: 95,
            viewers: 9800,
            viewerDelta: '+120',
            category: 'Just Chatting',
            at: newsroomMomentAt - 6 * 60_000,
            topEmotes: [
              { name: 'OMEGALUL', provider: 'bttv', count: 88, sharePct: 31 },
            ],
          },
          ...(options.extraPulseMoments ?? []).map(({ minutesBefore, chatLift, ...moment }, index) => ({
            ...moment,
            ...(chatLift ? { comparison: measuredComparison(newsroomMomentAt - 6 * 60_000 - minutesBefore * 60_000, [40 * chatLift, 40], [40, 40]) } : {}),
            publicMomentId: `public-extra-${index + 1}`,
            displayName: moment.login,
            score: 80 - index,
            kind: 'chat_spike',
            source: 'live_irc',
            confidence: 90,
            vodState: 'live_only',
            chatPerMin: 240,
            emotesPerMin: 70,
            viewers: 8000,
            viewerDelta: 'no change',
            category: 'Just Chatting',
            at: newsroomMomentAt - 6 * 60_000 - minutesBefore * 60_000,
            topEmotes: [{ name: 'KEKW', provider: '7tv', count: 40, sharePct: 25 }],
          })),
        ],
        featuredSession: options.featuredSession ?? { state: 'empty', reason: 'no_qualifying_session' },
      }),
    })
  })

  // Top moments today now keeps the mock's early moments (board 2A, 11-02), so the
  // Hub may ask for their streams' game covers; answer with none.
  await page.route(/\/v1\/portal\/analytics\/streams\/[^/]+\/games(\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  )
  await page.route(/\/v1\/extension\/health(\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, version: 'test' }) }),
  )
  await page.route(/\/v1\/public\/stats(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        streamsTracked: 1200,
        momentsDetected: 45000,
        chatMessagesProcessed: 9000000,
        emotesIndexed: 120000,
        vodsAnalyzed: 800,
        updatedAt: new Date(now).toISOString(),
      }),
    }),
  )
  // Newsroom is additive and production must fail closed on an unsupported
  // contract. Tests that need stories install a later route override.
  await page.route(/\/v1\/public\/newsroom(\/[^?]+)?(\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ schemaVersion: 0 }) }),
  )
  return {
    momentAts: [newsroomMomentAt, newsroomMomentAt - 6 * 60_000],
    markUnmeasured: (bucketsAgo) => {
      for (const ago of bucketsAgo) unmeasured.add(ago)
    },
  }
}
