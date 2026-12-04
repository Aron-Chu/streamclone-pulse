import { describe, expect, it } from 'vitest'
import { alignedVodOffset } from '@streampulse/analytics-console/utils/twitchVodUrl'
import { buildSelectedMomentDisplay } from '@streampulse/analytics-console/utils/selectedMomentDisplay'

describe('stream analytics shares exact archive bounds with Moments', () => {
  it.each([
    [120, 0, 600, 120], [120, -75.5, 600, 44], [120, 13, 600, 133],
    [120, -121, 600, undefined], [120, 0, 120, undefined],
    [120, 0, 0, undefined], [120, 0, null, undefined],
    [120, undefined, 600, undefined], [120, Infinity, 600, undefined],
    [120, 21601, 100000, undefined], [-1, 10, 600, undefined],
  ])('bounds %s + %s within %s', (offset, alignment, duration, expected) => {
    expect(alignedVodOffset(offset!, alignment, duration)).toBe(expected)
  })
  // (The Stream Recap card and its VOD timestamps left the session page, Aron 2026-11-27.)
  it.each([[-241, 600], [0, 240], [0, 100]])('does not offer a selected-moment VOD time outside its archive (%s, %s)', (alignment, duration) => {
    const display = buildSelectedMomentDisplay({ rollup: { minuteTs: '2026-08-01T12:04:00Z', chatCount: 30 }, rollups: [],
      startedAt: '2026-08-01T12:00:00Z', vodAlignSeconds: alignment, vodDurationSeconds: duration,
      vodLinkState: { status: 'linked', vodId: '2864434763', label: 'Jump to VOD', detail: '' } })
    expect(display.vodJumpOffsetStr).toBeUndefined()
    expect(display.vodUrl).toBe('https://www.twitch.tv/videos/2864434763')
  })
})
