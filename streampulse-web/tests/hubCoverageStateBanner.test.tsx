import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ActivitySummary } from '../src/lib/hubActivitySummary'
import { HubDataHealthBanner } from '../src/ui/components/hub/HubDataHealthBanner'

const activity: ActivitySummary = {
  pointCount: 11, expectedBuckets: 12, missingBuckets: 1, coveragePct: 92,
  nonZeroCount: 8, gapCount: 0, bucketMinutes: 1, windowLabel: '30 minutes', footnote: '',
}

function banner(state?: string, extra: { error?: string; loading?: boolean; pending?: boolean; late?: boolean; loadSource?: 'cache' } = {}) {
  return <HubDataHealthBanner hubEndpointOk activitySummary={activity}
    liveRosterCount={500} coverageState={state} {...extra} />
}

describe('hub coverage state disclosure', () => {
  it.each([
    ['critical', 'Live tracking is limited'],
    ['degraded', 'Some data is missing'],
    ['future-state', 'Coverage status is unknown'],
  ])('shows %s coverage even with a healthy pipeline', (state, message) => {
    render(banner(state))
    expect(screen.getByText(new RegExp(message)).textContent).toMatch(/(in|from) this snapshot/)
  })

  it('keeps the coverage warning visible alongside a refresh error', () => {
    render(banner('critical', { error: 'Request failed', loadSource: 'cache' }))
    expect(screen.getByText(/Live tracking is limited/)).toBeTruthy()
    expect(screen.getByText(/Could not refresh hub data/)).toBeTruthy()
  })

  it('keeps saved-copy coverage visible throughout a pending slow refresh', () => {
    render(banner('critical', { loadSource: 'cache', pending: true, late: true }))
    expect(screen.getByText(/Live tracking is limited/)).toBeTruthy()
    expect(screen.getByText(/Live data is slow/)).toBeTruthy()
  })

  it.each(['unknown', 'future-state'])('discloses %s coverage', (state) => {
    render(<HubDataHealthBanner hubEndpointOk activitySummary={activity}
      liveRosterCount={500} coverageState={state} />)
    expect(screen.getByText(/Coverage status is unknown/)).toBeTruthy()
  })

  it('stays quiet for operational coverage', () => {
    render(<HubDataHealthBanner hubEndpointOk activitySummary={activity}
      liveRosterCount={0} coverageState="operational" />)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('retains snapshot coverage but suppresses an earlier error and retry while a late read is pending', () => {
    const retry = vi.fn()
    const view = render(<HubDataHealthBanner hubEndpointOk activitySummary={activity}
      liveRosterCount={500} coverageState="critical" loadSource="cache" error="Previous read failed"
      pending late retryDisabled onRetry={retry} />)
    expect(screen.getByText(/Live tracking is limited/)).toBeTruthy()
    expect(screen.getByText(/Live data is slow/)).toBeTruthy()
    expect(screen.queryByText(/Could not refresh hub data/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    expect(screen.queryByRole('button', { name: /more/ })).toBeNull()
    view.rerender(<HubDataHealthBanner hubEndpointOk activitySummary={activity}
      liveRosterCount={500} coverageState="critical" loadSource="cache" error="Previous read failed"
      onRetry={retry} />)
    expect(screen.getByText(/Could not refresh hub data/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('does not show the unknown pipeline warning before a measured snapshot exists', () => {
    const { container } = render(<HubDataHealthBanner hubEndpointOk activitySummary={activity}
      liveRosterCount={500} />)
    expect(container.querySelector('.hx-health-banner')).toBeNull()
    expect(screen.queryByText(/Live tracking is limited|Some data is missing|Coverage status is unknown/)).toBeNull()
  })

  it('says nothing for operational coverage', () => {
    const view = render(banner('operational'))
    expect(view.container.querySelector('.hx-health-banner')).toBeNull()
  })

  it('hides a degraded row while under 1% of the minutes are missing, and keeps critical', () => {
    const nearlyAll = { ...activity, pointCount: 1438, expectedBuckets: 1440, missingBuckets: 2, coveragePct: 99.9 }
    const view = render(<HubDataHealthBanner hubEndpointOk activitySummary={nearlyAll}
      liveRosterCount={500} coverageState="degraded" />)
    expect(screen.queryByText(/Some data is missing/)).toBeNull()
    view.rerender(<HubDataHealthBanner hubEndpointOk activitySummary={{ ...nearlyAll, pointCount: 1420, missingBuckets: 20 }}
      liveRosterCount={500} coverageState="degraded" />)
    expect(screen.getByText(/Some data is missing/)).toBeTruthy()
    view.rerender(<HubDataHealthBanner hubEndpointOk activitySummary={nearlyAll}
      liveRosterCount={500} coverageState="critical" />)
    expect(screen.getByText(/Live tracking is limited/)).toBeTruthy()
  })

  it('does not report operational coverage when the displayed database check failed', () => {
    // the same state with a healthy check says nothing, so the warning below is the failed check's
    const view = render(<HubDataHealthBanner hubEndpointOk activitySummary={activity}
      liveRosterCount={500} coverageState="operational" coverageDatabaseOk />)
    expect(view.container.querySelector('.hx-health-banner')).toBeNull()
    view.rerender(<HubDataHealthBanner hubEndpointOk activitySummary={activity}
      liveRosterCount={500} coverageState="operational" coverageDatabaseOk={false} />)
    expect(screen.getByText(/Database check failed in this snapshot/)).toBeTruthy()
  })

  it('does not invent a warning for missing or initially loading data', () => {
    const view = render(banner(undefined))
    expect(view.container.querySelector('.hx-health-banner')).toBeNull()
    view.rerender(banner('critical', { loading: true }))
    expect(screen.queryByText(/Live tracking is limited/)).toBeNull()
    // the same banner does warn once the answer is in
    view.rerender(banner('critical'))
    expect(screen.getByText(/Live tracking is limited/)).toBeTruthy()
  })
})
