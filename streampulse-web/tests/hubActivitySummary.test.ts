import { hubActivityGrid } from '../src/ui/components/hub/hubActivitySpModel'
import { describe, expect, it } from 'vitest'
import {
  activityPointRates,
  applyLivePoolViewerFloor,
  assessViewerCoverage,
  bucketMinutes,
  chartActivityPoints,
  dropTrailingOpenBucket,
  fillActivityPoints,
  isOpenActivityBucket,
  normalizeActivityPointsForChart,
  peakActivityChatPerMin,
  peakActivityEmotesPerMin,
  peakActivityViewers,
  resolveChartBucketSelection,
  summarizeActivity,
  hubActivityEmoteCount,
} from '../src/lib/hubActivitySummary'
import type { HubActivityPoint } from '../src/lib/publicHub'

describe('isOpenActivityBucket / dropTrailingOpenBucket', () => {
  const bucketMs = 6 * 60_000
  const nowMs = Date.parse('2026-07-04T10:07:00Z')
  const openStart = Date.parse('2026-07-04T10:06:00Z')
  const completeStart = Date.parse('2026-07-04T10:00:00Z')

  it('marks open bucket via API flag', () => {
    expect(isOpenActivityBucket({ t: completeStart, chat: 0, seventv: 0, viewers: 1, bucketComplete: false }, 24 * 60, nowMs)).toBe(true)
    expect(isOpenActivityBucket({ t: completeStart, chat: 0, seventv: 0, viewers: 1, bucketComplete: true }, 24 * 60, nowMs)).toBe(false)
  })

  it('detects open bucket when period end is after now', () => {
    expect(isOpenActivityBucket({ t: openStart, chat: 0, seventv: 0, viewers: 46_000 }, 24 * 60, nowMs)).toBe(true)
  })

  it('treats omitted bucketComplete as open even when the period ended by clock', () => {
    // End-of-bucket / clock-skew race: Helix tip with partial chat must not stay on chart.
    expect(
      isOpenActivityBucket(
        { t: completeStart, chat: 17_000, seventv: 0, emotes: 0, viewers: 600_000 },
        24 * 60,
        nowMs,
      ),
    ).toBe(true)
  })

  it('drops trailing open bucket from chart series', () => {
    const points: HubActivityPoint[] = [
      { t: completeStart, chat: 100, seventv: 10, viewers: 450_000, bucketComplete: true },
      { t: openStart, chat: 0, seventv: 0, viewers: 46_000, bucketComplete: false },
    ]
    const trimmed = dropTrailingOpenBucket(points, 24 * 60, nowMs)
    expect(trimmed).toHaveLength(1)
    expect(trimmed[0]?.t).toBe(completeStart)
  })

  it('drops omitted-complete tip after period end (Helix / partial chat dip)', () => {
    const tipStart = Date.parse('2026-07-04T10:00:00Z')
    const priorStart = tipStart - bucketMs
    const afterPeriodEnd = tipStart + bucketMs + 60_000
    const points: HubActivityPoint[] = [
      { t: priorStart, chat: 68_000, seventv: 16_000, emotes: 48_000, viewers: 590_000, bucketComplete: true },
      { t: tipStart, chat: 17_000, seventv: 0, emotes: 0, viewers: 603_000 },
    ]
    const trimmed = dropTrailingOpenBucket(points, 24 * 60, afterPeriodEnd)
    expect(trimmed).toHaveLength(1)
    expect(trimmed[0]?.t).toBe(priorStart)
  })

  it('keeps trailing tip when bucketComplete is true', () => {
    const points: HubActivityPoint[] = [
      { t: completeStart, chat: 100, seventv: 10, viewers: 450_000, bucketComplete: true },
    ]
    const trimmed = dropTrailingOpenBucket(points, 24 * 60, nowMs)
    expect(trimmed).toHaveLength(1)
    expect(trimmed[0]?.t).toBe(completeStart)
  })
})

describe('applyLivePoolViewerFloor', () => {
  it('boosts only the trailing open bucket with live pool sum', () => {
    const bucketMs = 6 * 60_000
    const nowMs = Date.parse('2026-07-05T01:10:00Z')
    const openStart = Date.parse('2026-07-05T01:06:00Z')
    const completeStart = Date.parse('2026-07-05T01:00:00Z')
    const points: HubActivityPoint[] = [
      { t: completeStart, chat: 50_000, seventv: 0, viewers: 43_000, hasChatRollup: true, bucketComplete: true },
      { t: openStart, chat: 70_000, seventv: 0, viewers: 45_000, hasChatRollup: true, bucketComplete: false },
    ]
    const boosted = applyLivePoolViewerFloor(points, 358_000, 24 * 60, nowMs)
    expect(boosted[0]?.viewers).toBe(43_000)
    expect(boosted[1]?.viewers).toBe(358_000)
    void bucketMs
  })
})

describe('hubActivityEmoteCount', () => {
  it('uses the authoritative all-provider total when present', () => {
    expect(
      hubActivityEmoteCount({
        t: Date.now(),
        chat: 20,
        seventv: 90,
        twitch: 40,
        bttv: 30,
        ffz: 20,
        emotes: 120,
        viewers: 100,
      }),
    ).toBe(120)
  })

  it('falls back to the strongest provider signal for legacy rows without a total', () => {
    expect(
      hubActivityEmoteCount({
        t: Date.now(),
        chat: 20,
        seventv: 90,
        twitch: 40,
        bttv: 30,
        ffz: 20,
        viewers: 100,
      }),
    ).toBe(90)
  })
})

describe('assessViewerCoverage', () => {
  it('requires complete contributor coverage before qualifying a viewer line', () => {
    expect(
      assessViewerCoverage({
        t: Date.now(),
        chat: 1,
        seventv: 0,
        viewers: 100,
        viewerContributors: 2,
        viewerExpectedContributors: 3,
        viewerCoverage: 'partial',
      }),
    ).toMatchObject({ sampled: true, qualified: false, quality: 'partial', coveragePct: 66.66666666666666 })

    expect(
      assessViewerCoverage({
        t: Date.now(),
        chat: 1,
        seventv: 0,
        viewers: 100,
        viewerContributors: 3,
        viewerExpectedContributors: 3,
        viewerCoverage: 'complete',
      }),
    ).toMatchObject({ sampled: true, qualified: true, quality: 'complete' })
  })

  it('does not let an explicit unknown state become a continuous line', () => {
    expect(
      assessViewerCoverage({
        t: Date.now(),
        chat: 1,
        seventv: 0,
        viewers: 100,
        hasViewerRollup: true,
        viewerCoverage: 'unknown',
      }),
    ).toMatchObject({ sampled: true, qualified: false, quality: 'unknown' })
  })

  it('honors complete coverage with offline channels when generation was verified complete', () => {
    expect(
      assessViewerCoverage({
        t: Date.now(),
        chat: 1,
        seventv: 0,
        viewers: 311_600,
        viewerContributors: 63,
        viewerExpectedContributors: 500,
        viewerCoveragePct: 100,
        viewerCoverage: 'complete',
        viewerComplete: true,
      }),
    ).toMatchObject({
      sampled: true,
      qualified: true,
      quality: 'complete',
      contributors: 63,
      expectedContributors: 500,
      coveragePct: 100,
    })
  })

  it('distinguishes successfully sampled channels from live contributors', () => {
    // Full sampling generation where only 49 channels are live
    expect(
      assessViewerCoverage({
        t: Date.now(),
        chat: 1,
        seventv: 0,
        viewers: 311_600,
        viewerContributors: 49,
        viewerSampledContributors: 500,
        viewerExpectedContributors: 500,
      }),
    ).toMatchObject({
      sampled: true,
      qualified: true,
      quality: 'complete',
      contributors: 49,
      sampledContributors: 500,
      expectedContributors: 500,
      coveragePct: 100,
    })

    // Incomplete sampling generation (missed channels)
    expect(
      assessViewerCoverage({
        t: Date.now(),
        chat: 1,
        seventv: 0,
        viewers: 311_600,
        viewerContributors: 49,
        viewerSampledContributors: 350,
        viewerExpectedContributors: 500,
      }),
    ).toMatchObject({
      sampled: true,
      qualified: false,
      quality: 'partial',
      contributors: 49,
      sampledContributors: 350,
      expectedContributors: 500,
      coveragePct: 70,
    })
  })

  it('treats contributors above the denominator as unknown population drift', () => {
    expect(
      assessViewerCoverage({
        t: Date.now(),
        chat: 1,
        seventv: 0,
        viewers: 100,
        viewerContributors: 4,
        viewerExpectedContributors: 3,
        viewerCoverage: 'complete',
      }),
    ).toMatchObject({ sampled: true, qualified: false, quality: 'unknown' })

    expect(
      assessViewerCoverage({
        t: Date.now(),
        chat: 1,
        seventv: 0,
        viewers: 100,
        viewerContributors: 2,
        viewerSampledContributors: 4,
        viewerExpectedContributors: 3,
      }),
    ).toMatchObject({ sampled: true, qualified: false, quality: 'unknown' })
  })
})

describe('chartActivityPoints', () => {
  it('orders unsorted activity rows before selecting the trailing bucket', () => {
    const nowMs = Date.parse('2026-07-04T10:31:00Z')
    const older = Date.parse('2026-07-04T10:28:00Z')
    const latest = Date.parse('2026-07-04T10:30:00Z')
    const points: HubActivityPoint[] = [
      { t: latest, chat: 300, seventv: 30, viewers: 30_000, bucketComplete: true },
      { t: older, chat: 100, seventv: 10, viewers: 10_000, bucketComplete: true },
    ]

    const charted = chartActivityPoints(points, 30, nowMs)

    expect(charted.map((point) => point.t)).toEqual(
      [...charted].map((point) => point.t).sort((a, b) => a - b),
    )
    expect(charted.at(-1)?.t).toBe(latest)
    expect(charted.at(-1)?.viewers).toBe(30_000)
  })

  it('omits open bucket before coarse-bucket rate normalization', () => {
    const bucketMs = 6 * 60_000
    const nowMs = Date.parse('2026-07-04T10:07:00Z')
    const completeStart = Date.parse('2026-07-04T10:00:00Z')
    const openStart = Date.parse('2026-07-04T10:06:00Z')
    const points: HubActivityPoint[] = [
      { t: completeStart, chat: 600, seventv: 60, viewers: 450_000 },
      { t: openStart, chat: 120, seventv: 0, viewers: 46_000, bucketComplete: false },
    ]
    const charted = chartActivityPoints(points, 24 * 60, nowMs)
    expect(charted.every((p) => p.t !== openStart)).toBe(true)
    expect(charted.some((p) => p.chat === Math.round(600 / 6))).toBe(true)
    expect(charted.some((p) => p.chat === Math.round(120 / 6))).toBe(false)
    void bucketMs
  })

  it('keeps peak viewers consistent when recent Top-500 totals match across windows', () => {
    const nowMs = Date.parse('2026-07-04T10:31:00Z')
    const recentT = Date.parse('2026-07-04T10:29:00Z')
    const liveViewers = 454_195
    const points30: HubActivityPoint[] = [{ t: recentT, chat: 4000, seventv: 400, viewers: liveViewers, bucketComplete: true }]
    const points60: HubActivityPoint[] = [
      { t: recentT - 60_000, chat: 3800, seventv: 380, viewers: liveViewers, bucketComplete: true },
      { t: recentT, chat: 4000, seventv: 400, viewers: liveViewers, bucketComplete: true },
    ]
    expect(peakActivityViewers(points30, 30)).toBe(liveViewers)
    expect(peakActivityViewers(points60, 60)).toBe(liveViewers)
  })

  it('never replaces a historical viewer observation with the live-pool KPI', () => {
    const nowMs = Date.parse('2026-07-04T10:31:00Z')
    const points: HubActivityPoint[] = [
      {
        t: Date.parse('2026-07-04T10:29:00Z'),
        chat: 100,
        seventv: 10,
        viewers: 250,
        hasViewerRollup: true,
        bucketComplete: true,
      },
    ]

    const charted = chartActivityPoints(points, 30, nowMs, 50_000)
    expect(charted.at(-1)?.viewers).toBe(250)
    expect(charted.at(-1)?.viewers).not.toBe(50_000)
  })
})

describe('fillActivityPoints', () => {
  const bucketMs = 42 * 60_000
  const end = Date.parse('2026-06-30T12:00:00Z')
  const alignedEnd = Math.floor(end / bucketMs) * bucketMs

  it('builds an evenly spaced grid for sparse 7d data', () => {
    const sparse: HubActivityPoint[] = [
      { t: alignedEnd - bucketMs, chat: 120, seventv: 10, viewers: 40_000 },
      { t: alignedEnd, chat: 200, seventv: 20, viewers: 55_000 },
    ]
    const filled = fillActivityPoints(sparse, 7 * 24 * 60)
    expect(filled.length).toBeGreaterThan(2)
    expect(filled[filled.length - 1]?.t).toBe(alignedEnd)
    expect(filled[filled.length - 2]?.chat).toBe(120)
    expect(filled[0]?.chat).toBe(0)
  })

  it('keeps legacy rollup status absent and marks only generated gaps false', () => {
    const sparse: HubActivityPoint[] = [
      { t: alignedEnd - bucketMs, chat: 0, seventv: 0, viewers: 40_000, hasChatRollup: true },
      { t: alignedEnd, chat: 12, seventv: 1, viewers: 55_000 },
    ]
    const filled = fillActivityPoints(sparse, 7 * 24 * 60)

    expect(filled[filled.length - 2]?.hasChatRollup).toBe(true)
    expect(filled[filled.length - 1]?.hasChatRollup).toBeUndefined()
    expect(filled[0]?.hasChatRollup).toBe(false)
    expect(filled[0]?.gapKind).toBe('unmeasured')
  })

  it('preserves attested gap markers and does not treat them as measured zeros', () => {
    const gapT = alignedEnd - bucketMs
    const sparse: HubActivityPoint[] = [
      {
        t: gapT,
        chat: 0,
        seventv: 0,
        viewers: 0,
        hasChatRollup: false,
        hasViewerRollup: false,
        gapKind: 'attested',
        bucketComplete: true,
      },
      {
        t: alignedEnd,
        chat: 200,
        seventv: 20,
        viewers: 55_000,
        hasChatRollup: true,
        hasViewerRollup: true,
        bucketComplete: true,
      },
    ]
    const filled = fillActivityPoints(sparse, 7 * 24 * 60)
    const gap = filled.find((point) => point.t === gapT)
    expect(gap?.gapKind).toBe('attested')
    expect(gap?.hasChatRollup).toBe(false)
    expect(gap?.chat).toBe(0)
  })
})

describe('normalizeActivityPointsForChart', () => {
  it('converts coarse bucket totals to per-minute rates', () => {
    const windowMinutes = 7 * 24 * 60
    const bucketMin = bucketMinutes(windowMinutes)
    const point: HubActivityPoint = { t: Date.now(), chat: 4200, seventv: 420, viewers: 50_000 }
    const normalized = activityPointRates(point, windowMinutes)
    expect(normalized.chat).toBe(Math.round(4200 / bucketMin))
    expect(normalized.seventv).toBe(Math.round(420 / bucketMin))
    expect(normalized.viewers).toBe(50_000)
  })

  it('normalizes 24h six-minute buckets to per-minute rates', () => {
    const bucketMs = 6 * 60_000
    const end = Math.floor(Date.now() / bucketMs) * bucketMs
    const point: HubActivityPoint = { t: end - bucketMs, chat: 42, seventv: 4, viewers: 1000 }
    const filled = normalizeActivityPointsForChart(
      [point, { ...point, t: end, chat: 50 }],
      24 * 60,
    )
    expect(filled.some((row) => row.chat === Math.round(42 / 6))).toBe(true)
    expect(filled.some((row) => row.chat === Math.round(50 / 6))).toBe(true)
    expect(filled.some((row) => row.viewers === 1000)).toBe(true)
  })
})

describe('peakActivityViewers / peakActivityChatPerMin', () => {
  it('uses normalized chart series for 24h peaks', () => {
    const bucketMs = 6 * 60_000
    const end = Math.floor(Date.now() / bucketMs) * bucketMs
    const points: HubActivityPoint[] = [
      { t: end - bucketMs * 2, chat: 60, seventv: 6, viewers: 400_000 },
      { t: end - bucketMs, chat: 72, seventv: 8, viewers: 1_100_000 },
      { t: end, chat: 48, seventv: 4, viewers: 520_000 },
    ]
    const windowMinutes = 24 * 60
    expect(peakActivityViewers(points, windowMinutes)).toBe(1_100_000)
    expect(peakActivityChatPerMin(points, windowMinutes)).toBe(Math.round(72 / 6))
  })
})

describe('resolveChartBucketSelection', () => {
  it('selects buckets older than 3h when they have chart signal', () => {
    const oldT = Date.now() - 10 * 60 * 60 * 1000
    const point: HubActivityPoint = { t: oldT, chat: 12, seventv: 1, viewers: 500_000 }
    expect(resolveChartBucketSelection(point, null)).toBe(oldT)
  })

  it('clears when clicking the selected bucket again', () => {
    const t = Date.now() - 60_000
    const point: HubActivityPoint = { t, chat: 5, seventv: 0, viewers: 1000 }
    expect(resolveChartBucketSelection(point, t)).toBe(null)
  })

  it('ignores inactive buckets', () => {
    const t = Date.now() - 5 * 60 * 60 * 1000
    const point: HubActivityPoint = { t, chat: 0, seventv: 0, viewers: 0 }
    expect(resolveChartBucketSelection(point, null)).toBeUndefined()
  })
})

describe('summarizeActivity', () => {
  it('footnote describes the chart intervals and coverage', () => {
    const summary = summarizeActivity(
      [{ t: Date.now(), chat: 10, seventv: 1, viewers: 1000 }],
      360,
      76,
    )
    expect(summary.footnote).toContain('intervals')
    expect(summary.footnote).toContain('tracked channels')
  })

  it('summarizes normalized buckets instead of duplicated coarse fallback rows', () => {
    const bucketMs = 6 * 60_000
    const bucketT = Math.floor(Date.now() / bucketMs) * bucketMs - bucketMs
    const duplicateRows = Array.from({ length: 6 }, (_, index) => ({
      t: bucketT + index * 60_000,
      chat: 600,
      seventv: 60,
      viewers: 100,
      hasChatRollup: true,
      hasViewerRollup: true,
      bucketComplete: true,
    }))

    const summary = summarizeActivity(duplicateRows, 24 * 60, 307)

    expect(summary.expectedBuckets).toBe(240)
    expect(summary.pointCount).toBe(1)
    expect(summary.footnote).toContain('1/240 intervals')
  })

  // Live API shape: the 30m window ends at the open current minute, which is not
  // sent (or sent incomplete), so 29 closed minutes are the whole window.
  const closedMinutes = (count: number) => {
    const current = Math.floor(Date.now() / 60_000) * 60_000
    return Array.from({ length: count }, (_, index) => ({
      t: current - (count - index) * 60_000,
      chat: 10,
      seventv: 1,
      viewers: 100,
      hasChatRollup: true,
      hasViewerRollup: true,
      bucketComplete: true,
    }))
  }

  it('counts the same 168 hourly slots as the served seven-day chart', () => {
    const points = closedMinutes(168).map((p, i) => ({ ...p, t: (i + 1) * 3_600_000 }))
    const grid = hubActivityGrid(points, 10080, { bucketMinutes: 60 })
    const summary = summarizeActivity(points, 10080, 2500, undefined, grid)
    expect(summary.footnote).toContain('168/168 intervals')
    expect(summary.missingBuckets).toBe(0)
    points.splice(80, 1)
    const withGap = hubActivityGrid(points, 10080, { bucketMinutes: 60 })
    expect(summarizeActivity(points, 10080, 2500, undefined, withGap).missingBuckets).toBe(1)
  })

  it('does not count the open current minute of a 30m window as missing', () => {
    const summary = summarizeActivity(closedMinutes(29), 30, 500)
    expect(summary.missingBuckets).toBe(0)
    expect(summary.coveragePct).toBe(100)
    expect(summary.footnote).toContain('29/29 intervals')
  })

  it('does not count an incomplete current minute either', () => {
    const current = Math.floor(Date.now() / 60_000) * 60_000
    const open = { t: current, chat: 2, seventv: 0, viewers: 100, hasChatRollup: true, hasViewerRollup: true, bucketComplete: false }
    const summary = summarizeActivity([...closedMinutes(29), open], 30, 500)
    expect(summary.missingBuckets).toBe(0)
    expect(summary.footnote).toContain('29/29 intervals')
  })

  it('still reports a closed minute that is really missing', () => {
    const points = closedMinutes(29).filter((_, index) => index !== 10)
    const summary = summarizeActivity(points, 30, 500)
    expect(summary.missingBuckets).toBe(1)
    expect(summary.footnote).toContain('28/29 intervals')
  })
})

describe('peakActivityEmotesPerMin', () => {
  it('normalizes coarse buckets to per-minute emote peaks', () => {
    const windowMinutes = 24 * 60
    const bucketMs = 6 * 60_000
    const t = Math.floor(Date.now() / bucketMs) * bucketMs
    const points = [
      { t, chat: 0, seventv: 0, viewers: 0, emotes: 6000, bucketComplete: true },
    ]
    expect(peakActivityEmotesPerMin(points, windowMinutes)).toBe(1000)
  })
})
