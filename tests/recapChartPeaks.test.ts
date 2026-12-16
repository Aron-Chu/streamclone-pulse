import { describe, expect, it } from 'vitest'
import { streamEdgesFor } from '@streampulse/pulse-core'
import { lastActiveRollupOffsetSeconds, resolveRecapChartPeakOffsets, resolveRecapPointFromRollup } from '../src/ui/recapChartPeaks.ts'

it('preserves a viewer-only measured tail and ignores missing observations', () => {
  expect(lastActiveRollupOffsetSeconds([
    { offsetSeconds: 0, chatCount: 12, sevenTvEmoteCount: 0 },
    { offsetSeconds: 600, chatCount: 0, sevenTvEmoteCount: 0, viewerCount: 250 },
    { offsetSeconds: 660, chatCount: 0, sevenTvEmoteCount: 0 },
    { offsetSeconds: 720, chatCount: 0, sevenTvEmoteCount: 0, viewerCount: 250, missing: true },
  ])).toBe(600)
})

describe('resolveRecapChartPeakOffsets', () => {
  it('prefers recap topMoments offsets sorted by score', () => {
    const offsets = resolveRecapChartPeakOffsets(
      [
        { offsetSeconds: 120, score: 80, reasons: ['chat_spike'] },
        { offsetSeconds: 300, score: 95, reasons: ['emote_spike'] },
        { offsetSeconds: 60, score: 70, reasons: ['chat_spike'] },
      ],
      [{ offsetSeconds: 999, score: 50, reasons: ['manual'], dominantSignal: 'chat' }],
    )
    expect(offsets).toEqual([300, 120, 60])
  })

  it('falls back to payload peaks when recap moments are empty', () => {
    const offsets = resolveRecapChartPeakOffsets(
      [],
      [
        { offsetSeconds: 700, score: 60, reasons: ['chat_spike'], dominantSignal: 'chat' },
        { offsetSeconds: 500, score: 90, reasons: ['emote_spike'], dominantSignal: 'emote' },
      ],
    )
    expect(offsets).toEqual([500, 700])
  })

  it('respects the limit parameter', () => {
    const offsets = resolveRecapChartPeakOffsets(
      [
        { offsetSeconds: 1, score: 99, reasons: ['chat_spike'] },
        { offsetSeconds: 2, score: 98, reasons: ['chat_spike'] },
        { offsetSeconds: 3, score: 97, reasons: ['chat_spike'] },
      ],
      undefined,
      2,
    )
    expect(offsets).toEqual([1, 2])
  })

  it('puts a hello spike marker after the others, even with the top score', () => {
    const offsets = resolveRecapChartPeakOffsets(
      [],
      [
        { offsetSeconds: 60, score: 99, reasons: ['seventv_spike'], dominantSignal: 'seventv' },
        { offsetSeconds: 1200, score: 40, reasons: ['chat_spike'], dominantSignal: 'chat' },
        { offsetSeconds: 2400, score: 50, reasons: ['chat_spike'], dominantSignal: 'chat' },
      ],
    )
    expect(offsets).toEqual([2400, 1200, 60])
  })

  it('puts a goodbye spike marker last once the stream has ended', () => {
    const offsets = resolveRecapChartPeakOffsets(
      [
        { offsetSeconds: 3500, score: 99, reasons: ['seventv_spike'] },
        { offsetSeconds: 1800, score: 50, reasons: ['chat_spike'] },
      ],
      undefined,
      8,
      streamEdgesFor(3600, true),
    )
    expect(offsets).toEqual([1800, 3500])
  })
})

describe('mergeRecapMoments', () => {
  it('merges recap moments and peaks with dedupe by offset', async () => {
    const { mergeRecapMoments } = await import('../src/ui/recapChartPeaks.ts')
    const merged = mergeRecapMoments(
      {
        topMoments: [
          { offsetSeconds: 420, score: 80, reasons: ['chat_spike'] },
          { offsetSeconds: 600, score: 95, reasons: ['emote_spike'] },
        ],
        clipCandidates: [{ offsetSeconds: 900, score: 70, reasons: ['manual'] }],
      },
      [{ offsetSeconds: 422, score: 99, reasons: ['chat_spike'], dominantSignal: 'chat' }],
      20,
    )
    expect(merged).toHaveLength(3)
    expect(merged[0]?.offsetSeconds).toBe(422)
    expect(merged[0]?.score).toBe(99)
  })

  it('caps merged moments at the limit', async () => {
    const { mergeRecapMoments } = await import('../src/ui/recapChartPeaks.ts')
    const merged = mergeRecapMoments(
      {
        topMoments: Array.from({ length: 15 }, (_, index) => ({
          offsetSeconds: index * 120,
          score: 100 - index,
          reasons: ['chat_spike'],
          chatCount: 100,
        })),
      },
      Array.from({ length: 15 }, (_, index) => ({
        offsetSeconds: 10_000 + index * 120,
        score: 50 - index,
        reasons: ['chat_spike'],
        dominantSignal: 'chat' as const,
        chatCount: 50,
      })),
      20,
      [{ offsetSeconds: 0, chatCount: 10, sevenTvEmoteCount: 1 }],
    )
    expect(merged).toHaveLength(20)
  })

  it('deprioritizes viewer-only moments when reaction rollups exist', async () => {
    const { mergeRecapMoments } = await import('../src/ui/recapChartPeaks.ts')
    const merged = mergeRecapMoments(
      {
        topMoments: [
          { offsetSeconds: 2760, score: 54, reasons: ['viewer_spike'], viewerCount: 18825 },
          { offsetSeconds: 6840, score: 42, reasons: ['seventv_spike'], chatCount: 680, emoteCount: 692 },
        ],
      },
      [],
      20,
      [{ offsetSeconds: 6840, chatCount: 680, sevenTvEmoteCount: 692 }],
    )
    expect(merged[0]?.offsetSeconds).toBe(6840)
    expect(merged[1]?.offsetSeconds).toBe(2760)
  })

  it('ranks hello and goodbye spikes last once the stream ended', async () => {
    const { mergeRecapMoments } = await import('../src/ui/recapChartPeaks.ts')
    const rollups = Array.from({ length: 61 }, (_, index) => ({ offsetSeconds: index * 60, chatCount: 30, sevenTvEmoteCount: 2 }))
    const recap = {
      topMoments: [
        { offsetSeconds: 60, score: 99, reasons: ['seventv_spike'], chatCount: 300 },
        { offsetSeconds: 3540, score: 98, reasons: ['seventv_spike'], chatCount: 300 },
        { offsetSeconds: 1800, score: 60, reasons: ['chat_spike'], chatCount: 120 },
      ],
    }
    const ended = mergeRecapMoments(recap, [], 20, rollups, true)
    expect(ended.map(moment => [moment.offsetSeconds, moment.streamEdge])).toEqual([[1800, undefined], [60, 'opening'], [3540, 'closing']])
    // Live, the stream has no end yet: only the opening edge applies.
    const live = mergeRecapMoments(recap, [], 20, rollups, false)
    expect(live.map(moment => moment.offsetSeconds)).toEqual([3540, 1800, 60])
  })
})

describe('resolveRecapSelectionFromOffset', () => {
  it('selects nearest recap moment within tolerance', async () => {
    const { resolveRecapSelectionFromOffset } = await import('../src/ui/recapChartPeaks.ts')
    const resolved = resolveRecapSelectionFromOffset({
      streamId: 'stream-1',
      offsetSeconds: 305,
      moments: [
        { offsetSeconds: 300, score: 95, reasons: ['emote_spike'] },
        { offsetSeconds: 120, score: 80, reasons: ['chat_spike'] },
      ],
      rollups: [{ offsetSeconds: 300, chatCount: 40, sevenTvEmoteCount: 12 }],
      startedAt: '2026-01-01T00:00:00.000Z',
      catalog: [],
    })
    expect(resolved.selectedKey).toBe('stream-1:300:95')
    expect(resolved.overridePoint).toBeNull()
  })

  it('creates synthetic point when no moment is within tolerance', async () => {
    const { resolveRecapSelectionFromOffset } = await import('../src/ui/recapChartPeaks.ts')
    const resolved = resolveRecapSelectionFromOffset({
      streamId: 'stream-1',
      offsetSeconds: 900,
      moments: [{ offsetSeconds: 120, score: 80, reasons: ['chat_spike'] }],
      rollups: [{ offsetSeconds: 900, chatCount: 55, sevenTvEmoteCount: 3 }],
      startedAt: '2026-01-01T00:00:00.000Z',
      catalog: [],
    })
    expect(resolved.selectedKey).toBe('stream-1:900:55')
    expect(resolved.overridePoint?.offsetSeconds).toBe(900)
  })
})

// Guardrail policy: a picked minute's line shows a measured 0 as 0, a count
// nobody sent as "—", and an unread minute as "No chat read".
describe('recap picked minute counts', () => {
  it('keeps a quiet minute as measured zeros', async () => {
    const { rollupToRecapHeatPoint } = await import('../src/ui/recapChartPeaks.ts')
    const { formatMomentMetricsLine } = await import('../src/ui/momentActivity.ts')
    const point = rollupToRecapHeatPoint({ offsetSeconds: 600, chatCount: 0, sevenTvEmoteCount: 0 }, undefined, [])
    expect(point.missing).toBeUndefined()
    expect(formatMomentMetricsLine(point)).toBe('0 chat/min · 0 emotes/min')
  })

  it('says an unread minute went unread', async () => {
    const { rollupToRecapHeatPoint } = await import('../src/ui/recapChartPeaks.ts')
    const { formatMomentMetricsLine } = await import('../src/ui/momentActivity.ts')
    // The chart's stand-in for an unread minute carries zeros and `missing`.
    const point = rollupToRecapHeatPoint({ offsetSeconds: 600, chatCount: 0, sevenTvEmoteCount: 0, missing: true }, undefined, [])
    expect(point.missing).toBe(true)
    expect(formatMomentMetricsLine(point)).toBe('No chat read')
  })

  it('shows a dash for counts the minute left out', async () => {
    const { rollupToRecapHeatPoint } = await import('../src/ui/recapChartPeaks.ts')
    const { formatMomentMetricsLine } = await import('../src/ui/momentActivity.ts')
    const point = rollupToRecapHeatPoint({ offsetSeconds: 600 } as never, undefined, [])
    expect(formatMomentMetricsLine(point)).toBe('— chat/min · — emotes/min')
  })

  it('shows a dash when no minute is found at the picked spot', async () => {
    const { resolveRecapSelectionFromOffset } = await import('../src/ui/recapChartPeaks.ts')
    const { formatMomentMetricsLine } = await import('../src/ui/momentActivity.ts')
    const resolved = resolveRecapSelectionFromOffset({
      streamId: 'stream-1',
      offsetSeconds: 900,
      moments: [],
      rollups: [],
      startedAt: '2026-01-01T00:00:00.000Z',
      catalog: [],
    })
    expect(formatMomentMetricsLine(resolved.overridePoint!)).toBe('— chat/min · — emotes/min')
  })
})

describe('resolveRecapPointFromRollup', () => {
  it('keeps an adjacent bucket exact when snapping is disabled', () => {
    const rollup = { offsetSeconds: 26340, chatCount: 326, sevenTvEmoteCount: 331 }
    const point = resolveRecapPointFromRollup({ rollup, rollups: [rollup],
      moments: [{ offsetSeconds: 26280, score: 927, reasons: ['chat_spike'] }],
      catalog: [], startedAt: undefined, toleranceSeconds: 0 })
    expect(point.offsetSeconds).toBe(26340)
    expect(point.chatCount).toBe(326)
  })
  const moments = [{ offsetSeconds: 13_800, score: 504, reasons: ['emote_spike'] }]

  it('uses clicked rollup offset when nearest moment is outside tolerance', async () => {
    const { resolveRecapPointFromRollup } = await import('../src/ui/recapChartPeaks.ts')
    const point = resolveRecapPointFromRollup({
      rollup: { offsetSeconds: 18_000, chatCount: 620, sevenTvEmoteCount: 400 },
      moments,
      catalog: [],
      startedAt: '2026-01-01T00:00:00.000Z',
      rollups: [{ offsetSeconds: 18_000, chatCount: 620, sevenTvEmoteCount: 400 }],
    })
    expect(point.offsetSeconds).toBe(18_000)
    expect(point.chatCount).toBe(620)
  })

  it('snaps to nearest moment when within tolerance', async () => {
    const { resolveRecapPointFromRollup } = await import('../src/ui/recapChartPeaks.ts')
    const point = resolveRecapPointFromRollup({
      rollup: { offsetSeconds: 13_830, chatCount: 502, sevenTvEmoteCount: 707 },
      moments,
      catalog: [],
      startedAt: '2026-01-01T00:00:00.000Z',
      rollups: [{ offsetSeconds: 13_830, chatCount: 502, sevenTvEmoteCount: 707 }],
      peaks: [{ offsetSeconds: 13_800, score: 504, reasons: ['emote_spike'], dominantSignal: 'emote', emoteCount: 504 }],
    })
    expect(point.offsetSeconds).toBe(13_800)
  })
})

describe('recap highlight heat points', () => {
  it('maps biggest chat spike metadata into selected moment counts', async () => {
    const { recapChatSpikeToHeatPoint } = await import('../src/ui/recapChartPeaks.ts')
    const point = recapChatSpikeToHeatPoint(
      { offsetSeconds: 4500, chatPerMin: 854 },
      [],
      '2026-01-01T00:00:00.000Z',
      [{ offsetSeconds: 4500, chatCount: 854, sevenTvEmoteCount: 12 }],
    )
    expect(point.chatCount).toBe(854)
    expect(point.offsetSeconds).toBe(4500)
    expect(point.reasonLabel).toMatch(/chat/i)
  })

  it('maps top emote burst metadata into selected moment counts and emotes', async () => {
    const { recapEmoteBurstToHeatPoint } = await import('../src/ui/recapChartPeaks.ts')
    const point = recapEmoteBurstToHeatPoint(
      { offsetSeconds: 13_800, code: 'KEKW', count: 504 },
      [{ name: 'KEKW', count: 504, provider: '7TV' }],
      '2026-01-01T00:00:00.000Z',
      [{ offsetSeconds: 13_800, chatCount: 40, sevenTvEmoteCount: 504, topEmotes: [{ name: 'KEKW', count: 504 }] }],
    )
    expect(point.emoteCount).toBe(504)
    expect(point.topEmotes[0]?.name).toBe('KEKW')
    expect(point.topEmotes[0]?.count).toBe(504)
  })
})

describe('recapStreamDurationSeconds', () => {
  it('prefers recap duration over recent rollup window', async () => {
    const { recapStreamDurationSeconds } = await import('../src/ui/recapChartPeaks.ts')
    const seconds = recapStreamDurationSeconds({
      login: 'xqc',
      isLive: false,
      tracking: false,
      currentOffsetSeconds: 600,
      rollups: [{ offsetSeconds: 600, chatCount: 10, sevenTvEmoteCount: 1 }],
      lanes: { composite: [], chat: [], seventv: [] },
      peaks: [],
      recap: {
        streamId: '1',
        login: 'xqc',
        durationSeconds: 45_720,
        totalMessages: 100,
        peakChatPerMin: 40,
        topMoments: [],
        topEmotes: [],
        clipCandidates: [],
      },
    })
    expect(seconds).toBe(45_720)
  })

  it('clips a legacy request-time close that contradicts claimed full coverage', async () => {
    const { recapStreamDurationSeconds } = await import('../src/ui/recapChartPeaks.ts')
    const seconds = recapStreamDurationSeconds({
      login: 'xqc',
      isLive: false,
      tracking: false,
      durationSeconds: 56_770,
      currentOffsetSeconds: 56_770,
      rollups: [{ offsetSeconds: 23_708, chatCount: 30, sevenTvEmoteCount: 4 }],
      fullRollups: [{ offsetSeconds: 23_708, chatCount: 30, sevenTvEmoteCount: 4 }],
      coverage: {
        state: 'full_stream_tracked',
        coverageStartOffsetSeconds: 68,
        coverageEndOffsetSeconds: 23_760,
        hasFullStreamCoverage: true,
        hasGaps: false,
        canBackfill: false,
        message: 'Full stream tracked',
      },
      lanes: { composite: [], chat: [], seventv: [] },
      peaks: [],
      recap: {
        streamId: '320046085086',
        login: 'xqc',
        durationSeconds: 56_770,
        totalMessages: 120_500,
        peakChatPerMin: 897,
        topMoments: [],
        topEmotes: [],
        clipCandidates: [],
      },
    })
    expect(seconds).toBe(23_820)
  })

  it('keeps the real duration when the backend declares a missing chat tail', async () => {
    const { recapStreamDurationSeconds } = await import('../src/ui/recapChartPeaks.ts')
    const seconds = recapStreamDurationSeconds({
      login: 'xqc',
      isLive: false,
      tracking: false,
      durationSeconds: 56_770,
      currentOffsetSeconds: 56_770,
      rollups: [{ offsetSeconds: 23_708, chatCount: 30, sevenTvEmoteCount: 4 }],
      coverage: {
        state: 'missing_ranges_detected',
        coverageStartOffsetSeconds: 68,
        coverageEndOffsetSeconds: 23_760,
        hasFullStreamCoverage: false,
        hasGaps: true,
        missingRanges: [{ fromOffsetSeconds: 23_820, toOffsetSeconds: 56_710 }],
        canBackfill: true,
        message: 'Missing chat tail',
      },
      lanes: { composite: [], chat: [], seventv: [] },
      peaks: [],
      recap: {
        streamId: '320046085086',
        login: 'xqc',
        durationSeconds: 56_770,
        totalMessages: 120_500,
        peakChatPerMin: 897,
        topMoments: [],
        topEmotes: [],
        clipCandidates: [],
      },
    })
    expect(seconds).toBe(56_770)
  })

  it('clips trailing zero-activity dead tail on offline recap without full coverage assertion', async () => {
    const { recapStreamDurationSeconds } = await import('../src/ui/recapChartPeaks.ts')
    const activeRollups = [
      { offsetSeconds: 0, chatCount: 50, sevenTvEmoteCount: 10 },
      { offsetSeconds: 30_600, chatCount: 120, sevenTvEmoteCount: 25 },
    ]
    const deadRollups = [
      { offsetSeconds: 31_500, chatCount: 0, sevenTvEmoteCount: 0 },
      { offsetSeconds: 32_400, chatCount: 0, sevenTvEmoteCount: 0 },
      { offsetSeconds: 78_540, chatCount: 0, sevenTvEmoteCount: 0 },
    ]
    const seconds = recapStreamDurationSeconds({
      login: 'streamer',
      isLive: false,
      tracking: false,
      durationSeconds: 79_140,
      currentOffsetSeconds: 79_140,
      rollups: [...activeRollups, ...deadRollups],
      lanes: { composite: [], chat: [], seventv: [] },
      peaks: [],
      recap: {
        streamId: '12345',
        login: 'streamer',
        durationSeconds: 79_140,
        totalMessages: 134_100,
        peakChatPerMin: 500,
        topMoments: [],
        topEmotes: [],
        clipCandidates: [],
      },
    })
    expect(seconds).toBe(30_660)
  })

  it('clips inflated declared duration when fullRollups ends early without trailing data', async () => {
    const { recapStreamDurationSeconds } = await import('../src/ui/recapChartPeaks.ts')
    const seconds = recapStreamDurationSeconds({
      login: 'streamer',
      isLive: false,
      tracking: false,
      durationSeconds: 79_140,
      currentOffsetSeconds: 79_140,
      rollups: [{ offsetSeconds: 30_600, chatCount: 80, sevenTvEmoteCount: 15 }],
      fullRollups: [
        { offsetSeconds: 0, chatCount: 20, sevenTvEmoteCount: 5 },
        { offsetSeconds: 30_600, chatCount: 80, sevenTvEmoteCount: 15 },
      ],
      lanes: { composite: [], chat: [], seventv: [] },
      peaks: [],
      recap: {
        streamId: '12345',
        login: 'streamer',
        durationSeconds: 79_140,
        totalMessages: 134_100,
        peakChatPerMin: 500,
        topMoments: [],
        topEmotes: [],
        clipCandidates: [],
      },
    })
    expect(seconds).toBe(30_660)
  })
})
