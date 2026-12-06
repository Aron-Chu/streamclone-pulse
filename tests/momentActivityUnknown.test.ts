import { describe, expect, it } from 'vitest'
import { formatMomentMetricsLine, momentMetricsParts } from '../src/ui/momentActivity.ts'

// Guardrail policy, "Quiet, not recorded, unknown": a moment's line shows a
// measured 0 as 0, a count nobody sent as "—", and an unread minute as
// "No chat read". Figures above 0 still show alone, as before.
describe('moment line chat and emote figures', () => {
  it('shows a quiet minute as measured zeros', () => {
    expect(momentMetricsParts({ chatCount: 0, emoteCount: 0 })).toEqual(['0 chat/min', '0 emotes/min'])
  })

  it('shows a dash for a count the source left out', () => {
    expect(formatMomentMetricsLine({
      chatCount: 0,
      emoteCount: 0,
      chatCountUnknown: true,
      emoteCountUnknown: true,
    })).toBe('— chat/min · — emotes/min')
    expect(formatMomentMetricsLine({ chatCount: 0, emoteCount: 0, emoteCountUnknown: true }))
      .toBe('0 chat/min · — emotes/min')
  })

  it('says the minute went unread instead of showing zeros', () => {
    expect(formatMomentMetricsLine({ chatCount: 0, emoteCount: 0, missing: true })).toBe('No chat read')
    expect(formatMomentMetricsLine({ chatCount: 0, emoteCount: 0, viewerCount: 50, missing: true }))
      .toBe('50 viewers · No chat read')
  })

  it('keeps showing only the figures above 0', () => {
    expect(formatMomentMetricsLine({ chatCount: 120, emoteCount: 0, emoteCountUnknown: true })).toBe('120 chat/min')
    expect(formatMomentMetricsLine({ chatCount: 1204, emoteCount: 340, viewerCount: 44_700 }))
      .toBe('44.7K viewers · 1,204 chat/min · 340 emotes/min')
  })
})
