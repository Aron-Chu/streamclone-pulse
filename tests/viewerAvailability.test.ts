import { describe, expect, it } from 'vitest'
import { classifyViewerAvailability, newestMinuteOffset } from '../src/ui/viewerAvailability.ts'

describe('viewer availability classification', () => {
  it('shows a sampled viewer lane when samples intersect the viewport', () => {
    expect(classifyViewerAvailability({
      sampleCount: 18,
      samplesInRange: 4,
      isLive: true,
      latestSampleOffsetSeconds: 5421,
      currentOffsetSeconds: 5500,
    })).toBe('visible')
  })

  it('marks a live timeline paused when the last sample is stale', () => {
    expect(classifyViewerAvailability({
      sampleCount: 18,
      samplesInRange: 4,
      isLive: true,
      latestSampleOffsetSeconds: 5421,
      currentOffsetSeconds: 7000,
    })).toBe('paused')
  })

  it('reads a sample that came with the newest chat minute as current, though that minute closed late', () => {
    // Minutes close a minute or two after the clock, and viewer samples come with them.
    expect(classifyViewerAvailability({
      sampleCount: 18,
      samplesInRange: 4,
      isLive: true,
      latestSampleOffsetSeconds: 5400,
      newestMinuteOffsetSeconds: 5400,
      currentOffsetSeconds: 5560,
    })).toBe('visible')
  })

  it('still reads delayed when samples trail the newest minute, or the minutes themselves stall', () => {
    const live = { sampleCount: 18, samplesInRange: 4, isLive: true }
    expect(classifyViewerAvailability({ ...live, latestSampleOffsetSeconds: 5100, newestMinuteOffsetSeconds: 5400, currentOffsetSeconds: 5460 })).toBe('paused')
    // No new minute for 5 minutes: the clock decides again.
    expect(classifyViewerAvailability({ ...live, latestSampleOffsetSeconds: 5400, newestMinuteOffsetSeconds: 5400, currentOffsetSeconds: 6000 })).toBe('paused')
  })

  it('takes the newest real minute, past filled-in gaps', () => {
    const rollups = [{ offsetSeconds: 60 }, { offsetSeconds: 120, missing: true }] as never
    expect(newestMinuteOffset({ rollups, fullRollups: [{ offsetSeconds: 0 }] as never })).toBe(60)
    expect(newestMinuteOffset({ rollups: [] as never })).toBeNull()
  })

  it('distinguishes historical samples from a missing viewer timeline', () => {
    expect(classifyViewerAvailability({
      sampleCount: 18,
      samplesInRange: 0,
      isLive: true,
    })).toBe('historical')
    expect(classifyViewerAvailability({
      sampleCount: 0,
      samplesInRange: 0,
      isLive: true,
    })).toBe('absent')
  })
})
