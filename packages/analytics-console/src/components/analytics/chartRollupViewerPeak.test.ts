import { expect, it } from 'vitest'
import { computeRollupViewerStats } from './chartRollupUtils'

it('uses the plotted value for peak and the final sample for current and average', () => {
  const points = [
    { viewerLatest: 100, viewerMax: 240 },
    { viewerLatest: 120, viewerMax: 140 },
    { missing: true, viewerMax: 500 },
  ] as Parameters<typeof computeRollupViewerStats>[0]
  expect(computeRollupViewerStats(points)).toEqual({ peak: 120, current: 120, avg: 110 })
  expect(computeRollupViewerStats(points.slice(2))).toBeNull()
})
