import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ActivitySummary } from '../../../lib/hubActivitySummary'
import { normalizePublicHub, type PublicHub, type PublicHubInput } from '../../../lib/publicHub'
import { HubDataHealthBanner } from './HubDataHealthBanner'

afterEach(() => cleanup())

const raw = JSON.parse(
  readFileSync(resolve(__dirname, '../../../../tests/fixtures/hub_screener_down_20261030.json'), 'utf8'),
) as Record<string, unknown> & { activity: Record<string, unknown>; coverage: Record<string, unknown> }

const raw24h = raw
// The short view uses the same coverage with no history warning.
const raw30m = {
  ...raw24h,
  activity: { windowMinutes: 30, bucketMinutes: 1, channelCount: 8, points: raw.activity.points },
}

/** The saved answer, or a variant of it, as the hub reads it. */
const hubOf = (input: unknown): PublicHub => normalizePublicHub(input as PublicHubInput)

// 1 of 12 minutes missing: past the 1% under which a degraded row stays hidden (HUB-7, 11-02).
const summary: ActivitySummary = {
  pointCount: 11, expectedBuckets: 12, missingBuckets: 1, coveragePct: 92,
  nonZeroCount: 8, gapCount: 0, bucketMinutes: 1, windowLabel: '30 minutes', footnote: '',
}

/** Same props AnalyticsHubV5Page passes for a measured snapshot. */
function renderBanner(hub: PublicHub, loadSource: 'full' | 'cache' = 'full') {
  return render(
    <HubDataHealthBanner
      loadSource={loadSource}
      hubEndpointOk
      activitySummary={summary}
      pipeline={hub.corpusPipeline}
      coverageState={hub.coverage.state}
      coverageDatabaseOk={hub.coverage.databaseOk}
      liveRosterCount={hub.coverage.liveChannels}
    />,
  )
}

const DEGRADED = 'Tracking or coverage is degraded in this snapshot — analytics may be incomplete.'
const FINE_CLAIM = /\bfine\b/i

describe('the degraded-coverage warning survives the 24h backend fallback', () => {
  it('keeps degraded coverage when history is behind', () => {
    const hub = hubOf(raw24h)
    expect(hub.coverage.state).toBe('degraded')
    expect(hub.activity.source).toBe('live_pool_fallback')
  })

  it('the 30m tab of the same snapshot shows the degraded warning', () => {
    const view = renderBanner(hubOf(raw30m))
    expect(screen.getByText(DEGRADED)).toBeTruthy()
    expect(view.container.textContent).not.toMatch(FINE_CLAIM)
  })

  it('the 24h tab of the same snapshot keeps the degraded warning', () => {
    const view = renderBanner(hubOf(raw24h))
    expect(screen.getByText(DEGRADED)).toBeTruthy()
    expect(view.container.textContent).not.toMatch(FINE_CLAIM)
  })

  it('a saved copy (loadSource cache) keeps it too', () => {
    const view = renderBanner(hubOf(raw24h), 'cache')
    expect(screen.getByText(DEGRADED)).toBeTruthy()
    expect(view.container.textContent).not.toMatch(FINE_CLAIM)
  })

  it('a failed database check keeps it next to the database line', () => {
    const hub = hubOf({
      ...raw24h,
      coverage: { ...raw.coverage, databaseOk: false, state: 'degraded' },
    })
    const view = renderBanner(hub)
    expect(screen.getByText(/Database check failed/)).toBeTruthy()
    expect(screen.getByText(DEGRADED)).toBeTruthy()
    expect(view.container.textContent).not.toMatch(FINE_CLAIM)
  })
})
