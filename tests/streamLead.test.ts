import { describe, expect, it } from 'vitest'
import { replayLead, streamLead } from '../src/ui/Overlay.tsx'

// The header is the one place a stream's date and length show (F5): on a
// replay, and on an ended stream's recap on its channel page.
describe('header lead', () => {
  const started = '2026-11-17T20:00:00Z'
  const day = new Date(started).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

  it('gives the date and the length', () => {
    expect(streamLead(started, 3 * 60 + 20)).toBe(`${day} · 3m`)
    expect(streamLead(started, 2 * 3600 + 5 * 60)).toBe(`${day} · 2h 5m`)
  })

  it('leaves out what it does not know', () => {
    expect(streamLead(undefined, 180)).toBe('3m')
    expect(streamLead(started, 0)).toBe(day)
    expect(streamLead(null, 0)).toBe('')
  })

  it('on a replay, prefers the recap length over the VOD length', () => {
    const vod = { startedAt: started, durationSeconds: 8 * 3600 } as Parameters<typeof replayLead>[0]
    expect(replayLead(vod, 180)).toBe(`${day} · 3m`)
    expect(replayLead(vod)).toBe(`${day} · 8h 0m`)
  })
})
