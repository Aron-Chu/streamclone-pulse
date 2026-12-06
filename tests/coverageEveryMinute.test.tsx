import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'
import { recordedEveryMinuteSince } from '../src/ui/ChatRidge.tsx'
import { LiveStatsBand } from '../src/ui/LiveStatsBand.tsx'

// The coverage line under the chart says "every minute" only when the stream's
// read minutes are one unbroken run from the "since" time; otherwise it says
// "Recorded since …" and claims no more than that.
const minute = (offsetSeconds: number): ExtensionRollup => ({ offsetSeconds, finalized: true, chatCount: 5, sevenTvEmoteCount: 1 })
const minutes = (offsets: number[]) => offsets.map(minute)

describe('recordedEveryMinuteSince', () => {
  it('holds for one unbroken run that starts at the coverage start', () => {
    expect(recordedEveryMinuteSince(minutes([0, 60, 120, 180]), 0)).toBe(true)
    expect(recordedEveryMinuteSince(minutes([60, 120, 180]), 0)).toBe(true)
  })

  it('fails when the records have a gap', () => {
    expect(recordedEveryMinuteSince(minutes([0, 60, 300, 360]), 0)).toBe(false)
    expect(recordedEveryMinuteSince(minutes([0, 300, 600, 900]), 0)).toBe(false)
  })

  it('fails when the one run starts more than a minute after the coverage start', () => {
    expect(recordedEveryMinuteSince(minutes([600, 660, 720]), 0)).toBe(false)
  })

  it('does not count a missing record as read', () => {
    expect(recordedEveryMinuteSince([minute(0), { ...minute(60), missing: true }, minute(120)], 0)).toBe(false)
  })
})

function coverageLine(offsets: number[]): string {
  const payload: PulsePayload = {
    login: 'test',
    isLive: true,
    tracking: true,
    currentOffsetSeconds: offsets[offsets.length - 1]! + 30,
    startedAt: '2026-06-11T12:00:00.000Z',
    rollups: minutes(offsets),
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
    peaks: [],
  }
  const shown = renderToStaticMarkup(<LiveStatsBand payload={payload} backendUrl="https://api.example.test" isLive />)
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  const at = shown.indexOf('Recorded ')
  return at < 0 ? '' : shown.slice(at, at + 40)
}

describe('LiveStatsBand coverage line', () => {
  it('says "every minute" for back-to-back records', () => {
    expect(coverageLine([0, 60, 120, 180, 240, 300])).toMatch(/^Recorded every minute since /)
  })

  it('says only "Recorded since" when the records have gaps', () => {
    const line = coverageLine([0, 300, 600, 900, 1200, 1500])
    expect(line).toMatch(/^Recorded since /)
    expect(line).not.toContain('every minute')
  })
})
