import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { SessionLifecycleMeta } from './PastBroadcastBanner'

afterEach(cleanup)

const base = { isActiveLiveCollector: false, hasChartData: true, channelLogin: 'example', buildSessionPath: () => '/session' }

it('unknown lifecycle cannot display a late stored end or claim the streamer is offline', () => {
  const { container } = render(<SessionLifecycleMeta {...base} isLiveRoute
    stream={{ streamId: '123', login: 'example', startedAt: '2026-08-01T10:00:00Z', endedAt: '2026-09-01T10:00:00Z', lifecycleState: 'unknown' }} />)
  expect(container.textContent).toMatch(/Not known if this stream has ended/)
  expect(container.textContent).not.toMatch(/Streamer offline|Ended /)
})

it('legacy end and confirmed-offline detection never imply an exact duration', () => {
  const stream = { streamId: '123', login: 'example', startedAt: '2026-08-01T10:00:00Z', endedAt: '2026-09-01T10:00:00Z' }
  const { container, rerender } = render(<SessionLifecycleMeta {...base} isLiveRoute={false} stream={stream} />)
  expect(container.textContent).toMatch(/Not known if this stream has ended/)
  expect(container.textContent).not.toMatch(/Ended |744h|Past stream/)
  rerender(<SessionLifecycleMeta {...base} isLiveRoute={false} stream={{ ...stream, lifecycleState: 'confirmed_ended', lifecycleDetectedAt: '2026-08-02T12:00:00Z', measuredSpanSeconds: 3600 }} />)
  expect(container.textContent).toMatch(/Past stream/)
  expect(container.textContent).toMatch(/exact end time unknown/)
  expect(container.textContent).toMatch(/Measured span 1h 0m/)
  expect(container.textContent).not.toMatch(/Ended |744h/)
})

it('shows "Started …" as the visible item, with the date and the lifecycle sentence in its title (d3-v2 meta line)', () => {
  const stream = { streamId: '123', login: 'example', startedAt: '2026-08-01T10:00:00Z', lifecycleState: 'confirmed_ended' as const, lifecycleDetectedAt: '2026-08-02T12:00:00Z' }
  const { container } = render(<SessionLifecycleMeta {...base} isLiveRoute={false} stream={stream} />)
  const item = container.querySelector<HTMLElement>('.mi[data-session-lifecycle-row]')!
  expect(item).not.toBeNull()
  expect(item.textContent).toMatch(/^Started \S/)
  expect(item.title).toMatch(/Past stream · Offline confirmed/)
  // The lifecycle words stay for screen readers, visually hidden.
  const status = screen.getByRole('status')
  expect(status.className).toContain('sr-only')
  expect(status.textContent).toMatch(/Past stream/)
})

it('marks the lifecycle item, and says when the meta line holds its link', () => {
  const stream = { streamId: '123', login: 'example', startedAt: '2026-08-01T10:00:00Z', lifecycleState: 'confirmed_ended' as const, lifecycleDetectedAt: '2026-08-02T12:00:00Z' }
  const props = { ...base, stream }
  const { container, rerender } = render(<SessionLifecycleMeta {...props} isLiveRoute={false} />)
  let row = container.querySelector('[data-session-lifecycle-row]')
  expect(row).not.toBeNull()
  expect(row?.hasAttribute('data-has-action')).toBe(false)

  rerender(<SessionLifecycleMeta {...props} isLiveRoute={false} hasVodLink />)
  row = container.querySelector('[data-session-lifecycle-row]')
  expect(row?.hasAttribute('data-has-action')).toBe(true)

  rerender(<SessionLifecycleMeta {...props} isLiveRoute />)
  row = container.querySelector('[data-session-lifecycle-row]')
  expect(row?.hasAttribute('data-has-action')).toBe(false)

  rerender(<SessionLifecycleMeta {...props} isLiveRoute sessionStreamId="123" />)
  row = container.querySelector('[data-session-lifecycle-row]')
  expect(row?.hasAttribute('data-has-action')).toBe(true)
  expect(screen.getByRole('link', { name: 'Open stream page' }).getAttribute('href')).toBe('/session')
})

it('keeps "Started" but drops the lifecycle facts during live collection', () => {
  const { container } = render(<SessionLifecycleMeta {...base} isLiveRoute={false} isActiveLiveCollector
    stream={{ streamId: '123', login: 'example', startedAt: '2026-08-01T10:00:00Z', lifecycleState: 'confirmed_ended' }} />)
  expect(container.textContent).toMatch(/^Started /)
  expect(container.querySelector('[data-session-lifecycle-row]')).toBeNull()
  expect(screen.queryByRole('status')).toBeNull()
})

it('an ended stream (the shared rule) reads "Streamed Oct 29 · 4h" and "Past stream", never "lifecycle unknown"', () => {
  // the hosted shape: lifecycle unknown, endedAt blanked; the page's sessionIsEnded read availability's "ended"
  const stream = { streamId: '123', login: 'example', startedAt: '2026-10-29T12:00:00Z', lifecycleState: 'unknown' as const }
  const { container } = render(<SessionLifecycleMeta {...base} isLiveRoute={false} stream={stream} ended streamedLine="Streamed Oct 29 · 4h" />)
  const item = container.querySelector<HTMLElement>('.mi[data-session-lifecycle-row]')!
  expect(item.textContent).toMatch(/^Streamed Oct 29 · 4h/)
  expect(item.title).toMatch(/Past stream/)
  expect(container.textContent).not.toMatch(/lifecycle unknown|Offline confirmed/)
})

it('v2 shows the time range as the item and keeps the lifecycle title and hidden status (unknown lifecycle)', () => {
  const stream = { streamId: '123', login: 'example', startedAt: '2026-08-01T10:00:00Z', endedAt: '2026-09-01T10:00:00Z', lifecycleState: 'unknown' as const }
  const { container } = render(<SessionLifecycleMeta {...base} isLiveRoute={false} stream={stream} rangeLine="Aug 1, 10:00 AM – ?" />)
  const item = container.querySelector<HTMLElement>('.mi[data-session-lifecycle-row]')!
  expect(item).not.toBeNull()
  expect(item.querySelector('[data-session-time-range]')?.textContent).toBe('Aug 1, 10:00 AM – ?')
  // Visible: the range alone (no "Started …" item); the hidden sentence still carries the start date.
  expect(item.firstElementChild?.hasAttribute('data-session-time-range')).toBe(true)
  expect(item.children).toHaveLength(2)
  // The title is the lifecycle sentence alone: the range already says the date.
  expect(item.title).toMatch(/Not known if this stream has ended/)
  const status = screen.getByRole('status')
  expect(status.className).not.toContain('sr-only')
  expect(status.textContent).toMatch(/Not known if this stream has ended/)
})

it('v2 keeps the day of a live range in its own piece, so a phone can drop it beside Watch live', () => {
  const stream = { streamId: '123', login: 'example', startedAt: '2026-12-25T10:00:00Z' }
  const { container, rerender } = render(<SessionLifecycleMeta {...base} isLiveRoute isActiveLiveCollector stream={stream} rangeLine="Dec 25, from 5:47 PM MST" />)
  expect(container.querySelector('[data-session-time-range]')?.textContent).toBe('Dec 25, from 5:47 PM MST')
  expect(container.querySelector('.ssp-range-day')?.textContent).toBe('Dec 25, ')
  // An ended stream's range is never cut.
  rerender(<SessionLifecycleMeta {...base} isLiveRoute={false} stream={stream} rangeLine="Dec 25, 5:47 PM – 9:10 PM MST" />)
  expect(container.querySelector('.ssp-range-day')).toBeNull()
})
