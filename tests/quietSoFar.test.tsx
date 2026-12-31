// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { ExtensionPeak, ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'
import { keepPolledMinutes } from '../src/ui/chatActivityEmotes.ts'
import { MostReactedSection } from '../src/ui/MostReactedSection.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const minutes = (from: number, count: number, chatCount: number): ExtensionRollup[] =>
  Array.from({ length: count }, (_, index) => ({ offsetSeconds: (from + index) * 60, chatCount, sevenTvEmoteCount: 0, totalEmoteCount: 0, viewerSamples: 1 }))
const peak = (minute: number, chatCount: number): ExtensionPeak => ({
  offsetSeconds: minute * 60, score: 90, reasons: ['chat_spike'], reasonLabel: 'Chat spike', dominantSignal: 'chat', chatCount, emoteCount: 0,
})
const stream = (pace: number, peaks: ExtensionPeak[], extra: Partial<PulsePayload> = {}): PulsePayload => ({
  login: 'a', streamId: 's', isLive: true, tracking: true, startedAt: '2026-06-11T12:00:00.000Z', currentOffsetSeconds: 3600,
  rollups: minutes(0, 60, pace), lanes: { composite: [], chat: [], seventv: [] }, recap: null, peaks, ...extra,
})

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const draw = (payload: PulsePayload, pin: number | null = null) => act(() => root.render(
  <MostReactedSection payload={payload} backendUrl="https://api.streampulse.stream" pinnedOffsetSeconds={pin} onJump={() => undefined} onAnalytics={() => undefined} />,
))
const quietLine = () => host.querySelector<HTMLElement>('[data-most-reacted-state="quiet"]')
const rows = () => host.querySelectorAll<HTMLElement>('.pulse-moment-row-button')

it('keeps a stream’s moments listed once they have shown, though the pace moves a little', () => {
  const nine = [peak(10, 9), peak(20, 9)]
  draw(stream(3.1, nine))
  expect(quietLine()).not.toBeNull()
  draw(stream(2.9, nine))
  expect(rows()).toHaveLength(2)
  draw(stream(3.1, nine))
  expect(quietLine()).toBeNull()
  expect(rows()).toHaveLength(2)
  // Another stream starts over.
  draw(stream(3.1, nine, { streamId: 'next' }))
  expect(quietLine()).not.toBeNull()
})

it('moves focus to the quiet line when the row that had it leaves', () => {
  const small = [peak(10, 4), peak(20, 3)]
  draw(stream(1, small), 600)
  rows()[0]!.focus()
  draw(stream(1, small))
  expect(rows()).toHaveLength(0)
  expect(document.activeElement).toBe(quietLine())
})

it('moves focus to the quiet line when Show more leaves, and never takes focus it didn’t have', () => {
  const small = Array.from({ length: 7 }, (_, index) => peak(10 + index * 5, 4))
  // The whole stream isn't read yet, so no pace is usual and the rows show.
  const late = { rollups: minutes(50, 10, 1) }
  draw(stream(1, small, late))
  host.querySelector<HTMLElement>('.pulse-tm-more')!.focus()
  draw(stream(1, small))
  expect(document.activeElement).toBe(quietLine())

  act(() => root.render(null))
  draw(stream(1, small, late))
  draw(stream(1, small))
  expect(quietLine()).not.toBeNull()
  expect(document.activeElement).toBe(document.body)
})

it('keeps the minutes that polls carry past, so a panel open for hours has no hole', () => {
  let full = stream(1, [], { rollups: minutes(0, 10, 50), fullRollups: minutes(0, 10, 50) })
  for (let now = 10; now <= 200; now += 1) {
    const hour = minutes(Math.max(0, now - 59), Math.min(60, now + 1), 100)
    // The minute being counted reads low until the next poll.
    hour[hour.length - 1]!.chatCount = 3
    full = keepPolledMinutes(full, stream(1, [], { rollups: hour }))
  }
  expect(full.fullRollups!.map(row => row.offsetSeconds)).toEqual(minutes(0, 201, 0).map(row => row.offsetSeconds))
  expect(full.fullRollups!.slice(10, 200).every(row => row.chatCount === 100)).toBe(true)
  // Same minutes again, or another stream's: nothing to add.
  expect(keepPolledMinutes(full, stream(1, [], { rollups: minutes(141, 60, 100) }))).toBe(full)
  expect(keepPolledMinutes(full, stream(1, [], { streamId: 'next', rollups: minutes(300, 60, 100) }))).toBe(full)
})
