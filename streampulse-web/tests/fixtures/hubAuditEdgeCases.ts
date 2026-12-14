import type { FigmaMomentRow } from '../../src/lib/figmaSessionAnalytics'
import type { HubLivePulseMoment, PublicHub } from '../../src/lib/publicHub'

/** Edge-case hub payload for HUB-AUDIT-055 regression coverage. */
export function hubAuditEdgeCaseMoment(): FigmaMomentRow & HubLivePulseMoment {
  return {
    login: 'fixture',
    streamId: 'fixture-stream',
    offsetSeconds: 120,
    score: 88,
    label: 'Emote spike',
    source: undefined,
    vodState: 'vod_ready',
    confidence: 91,
    topEmotes: [{ name: 'KEKW', provider: '7tv', count: 42, sharePct: 0 }],
  }
}

export function hubAuditEdgeCaseHub(): PublicHub {
  return {
    generatedAt: new Date().toISOString(),
    poolSize: 1,
    corpus: {
      streamsTracked: 1,
      momentsDetected: 1,
      chatMessagesProcessed: 100,
      emotesIndexed: 10,
      vodsAnalyzed: 0,
    },
    coverage: {
      liveChannels: 1,




      emotesIndexed: 10,
      databaseOk: true,
      state: 'operational',
    },
    hasHubData: true,
    activity: { points: [], windowMinutes: 60, channelCount: 1 },
    emoteIntel: {
      emotesPerMin: 10,
      topEmoteSharePct: 20,
      uniqueEmotes: 5,
      biggestPeakPerMin: 100,
      seventvSharePct: 50,
      providerShares: [],
    },
    topEmotes: [],
    topMovers: [],
    liveChannels: [],
    moments: [],
    livePulseMoments: [hubAuditEdgeCaseMoment()],
    featuredSession: { state: 'empty', reason: 'no_qualifying_session' },
  }
}
