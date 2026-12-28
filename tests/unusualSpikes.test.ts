import { describe, expect, it } from 'vitest'
import type { ExtensionPeak, ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'
import { createSpikeDetector } from '../src/content/chatSpeed.ts'
import { openTally, tallyMoments } from '../src/ui/newMoments.ts'
import { resolveMostReactedHeat, sortLiveHeatPoints } from '../src/ui/mostReacted.ts'

/** Made-up counts: what each kind of chat looks like as numbers alone. */
const START = Date.parse('2026-01-01T12:00:00Z')

function rollups(chat: (number | null)[]): ExtensionRollup[] {
  return chat.map((count, minute) => ({
    minuteTs: new Date(START + minute * 60_000).toISOString(),
    offsetSeconds: minute * 60,
    chatCount: count ?? 0,
    totalEmoteCount: Math.round((count ?? 0) / 2),
    viewerSamples: count === null ? 0 : 1,
    viewerCount: count === null ? 0 : 1_000,
    ...(count === null ? { missing: true } : {}),
  }) as ExtensionRollup)
}

function live(chat: (number | null)[], peaks?: ExtensionPeak[], extra: Partial<PulsePayload> = {}): PulsePayload {
  return {
    login: 'example', streamId: 's1', isLive: true, tracking: true,
    startedAt: new Date(START).toISOString(),
    currentOffsetSeconds: chat.length * 60,
    rollups: rollups(chat), peaks, ...extra,
  } as PulsePayload
}

function peak(minute: number, chatCount: number, extra: Partial<ExtensionPeak> = {}): ExtensionPeak {
  return {
    offsetSeconds: minute * 60, score: 80, reasons: ['chat_spike'], reasonLabel: 'Chat spike',
    dominantSignal: 'chat', chatCount, emoteCount: 10, ...extra,
  }
}

const quiet = (minutes: number, count = 40) => Array.from({ length: minutes }, () => count)
const minutesOf = (payload: PulsePayload) => resolveMostReactedHeat(payload).points.map(point => point.offsetSeconds / 60)

describe('Top moments from counts alone', () => {
  it('lists an ordinary spike once, with its own count', () => {
    const chat = [...quiet(12), 300, ...quiet(8)]
    const heat = resolveMostReactedHeat(live(chat, [peak(12, 300)]))
    expect(heat.points).toHaveLength(1)
    expect(heat.points[0]).toMatchObject({ offsetSeconds: 720, chatCount: 300 })
  })

  it('gives a chant over two neighbouring minutes one place, with or without server peaks', () => {
    const chat = [...quiet(12), 300, 310, ...quiet(8)]
    expect(minutesOf(live(chat, [peak(12, 300), peak(13, 310, { score: 90 })]))).toEqual([13])
    expect(minutesOf(live(chat)).filter(minute => minute === 12 || minute === 13)).toHaveLength(1)
  })

  it('never lists two moments within 90 seconds of each other, however long a chant runs', () => {
    const chat = [...quiet(12), 300, 310, 305, 320, 300, 315, ...quiet(8)]
    const everyMinute = chat.map((count, minute) => peak(minute, count))
    for (const payload of [live(chat, everyMinute), live(chat)]) {
      const minutes = minutesOf(payload).sort((a, b) => a - b)
      expect(minutes.length).toBeGreaterThan(0)
      minutes.slice(1).forEach((minute, index) => expect(minute - minutes[index]).toBeGreaterThanOrEqual(1.5))
    }
  })

  // Peaks can start on any second, so the rule is checked at the second it changes, not only on whole minutes.
  describe('the space two moments need between them', () => {
    const FIRST = 720
    const at = (offsetSeconds: number, chatCount: number, refined: boolean) => peak(0, chatCount, {
      offsetSeconds, score: chatCount / 4, ...(refined ? { refinementStatus: 'refined', precisionSeconds: 5 } : {}),
    })
    const listed = (gap: number, [first, second]: [boolean, boolean], extra: Partial<PulsePayload> = {}) =>
      resolveMostReactedHeat(live([...quiet(12), 300, 280, ...quiet(8)], [at(FIRST, 300, first), at(FIRST + gap, 280, second)], extra))
        .points.map(point => point.offsetSeconds - FIRST)

    it.each([[89, [0]], [90, [0, 90]], [91, [0, 91]]])('two whole-minute moments %i s apart', (gap, kept) => {
      expect(listed(gap, [false, false])).toEqual(kept)
    })
    it.each([[11, [0]], [12, [0, 12]], [13, [0, 13]], [89, [0, 89]]])('two moments timed to the second %i s apart', (gap, kept) => {
      expect(listed(gap, [true, true])).toEqual(kept)
    })
    it.each([[true, false], [false, true]])('one of each still needs the whole 90 s (%s, %s)', (first, second) => {
      expect(listed(13, [first, second])).toEqual([0])
      expect(listed(89, [first, second])).toEqual([0])
      expect(listed(90, [first, second])).toEqual([0, 90])
    })
    it('a replay keeps every peak the server listed', () => {
      expect(listed(13, [false, false], { isLive: false })).toEqual([0, 13])
      expect(listed(89, [false, false], { isLive: false })).toEqual([0, 89])
    })
  })

  it('leaves the minutes of a chant untouched in the data', () => {
    const payload = live([...quiet(12), 300, 310, 305, ...quiet(8)])
    const before = structuredClone(payload.rollups)
    resolveMostReactedHeat(payload)
    expect(payload.rollups).toEqual(before)
  })

  it('ranks a raid in the opening minutes after a smaller moment later on', () => {
    const chat = [40, 40, 900, ...quiet(10), 300, ...quiet(6)]
    const heat = resolveMostReactedHeat(live(chat, [peak(2, 900, { score: 99 }), peak(13, 300, { score: 60 })]))
    const ranked = sortLiveHeatPoints(heat.points, 'reaction')
    expect(ranked.map(point => point.offsetSeconds / 60)).toEqual([13, 2])
    // Its count is still the count.
    expect(ranked[1].chatCount).toBe(900)
  })

  it('shows two alerts for the same stream and minute as one', () => {
    const chat = [...quiet(12), 300, ...quiet(8)]
    const twice = [peak(12, 300), peak(12, 300, { reasons: ['emote_spike'], reasonLabel: 'Emote spike', score: 70 })]
    expect(minutesOf(live(chat, twice))).toEqual([12])
  })

  it('never makes a missing minute a moment, or a quiet one', () => {
    const chat = [...quiet(8), null, null, null, ...quiet(4), 300, ...quiet(5)]
    const minutes = minutesOf(live(chat))
    expect(minutes).toContain(15)
    expect(minutes).not.toContain(8)
    expect(minutes).not.toContain(9)
    expect(minutes).not.toContain(10)
  })

  it('keeps an ordinary moment beside one huge outlier, and the outlier its raw count', () => {
    const chat = [...quiet(12), 300, ...quiet(8), 50_000, ...quiet(5)]
    const heat = resolveMostReactedHeat(live(chat, [peak(12, 300), peak(21, 50_000, { score: 100 })]))
    expect(heat.points.map(point => point.chatCount)).toEqual([300, 50_000])
  })

  it('names a moment by its counts, never by who or what caused it', () => {
    const chat = [...quiet(12), 300, 310, 305, ...quiet(8), 50_000, ...quiet(5)]
    for (const point of resolveMostReactedHeat(live(chat)).points) {
      expect(point.reasonLabel).not.toMatch(/bot|spam|raid|fake|repeat/i)
    }
  })
})

describe('new moment counts across polls', () => {
  const pointsOf = (peaks: ExtensionPeak[], streamId = 's1') =>
    resolveMostReactedHeat(live(quiet(30), peaks, { streamId })).points

  it('counts one alert once, however often a poll repeats it or moves its minute', () => {
    const tally = openTally([], 600)
    expect(tallyMoments(tally, pointsOf([peak(12, 300)]))).toBe(1)
    expect(tallyMoments(tally, pointsOf([peak(12, 300)]))).toBe(1)
    expect(tallyMoments(tally, pointsOf([peak(13, 310)]))).toBe(1)
    expect(tallyMoments(tally, pointsOf([peak(13, 310), peak(20, 280)]))).toBe(2)
  })

  it('starts from nothing after a stream restart', () => {
    const before = openTally([], 600)
    tallyMoments(before, pointsOf([peak(12, 300)]))
    const after = openTally(pointsOf([peak(6, 200)], 's2'), 400)
    expect(after.count).toBe(0)
  })
})

describe('chat speed spikes', () => {
  function run(perSecond: number[], usual = 2) {
    const detector = createSpikeDetector()
    detector.seed(usual)
    return perSecond.filter((lines, second) => {
      detector.add(lines, [])
      return detector.tick(second * 1_000).started
    }).length
  }
  const calm = (seconds: number) => Array.from({ length: seconds }, () => 2)
  const at = (lines: number, seconds: number) => Array.from({ length: seconds }, () => lines)

  it('starts once for an ordinary spike', () => {
    expect(run([...calm(20), ...at(7, 5), ...calm(20)])).toBe(1)
  })

  it('starts once for a chant or raid that goes on for two minutes', () => {
    expect(run([...calm(20), ...at(7, 120), ...calm(20)])).toBe(1)
  })

  it('does not start again when a chant stops and returns within ten seconds', () => {
    expect(run([...calm(20), ...at(7, 10), ...calm(6), ...at(7, 3), ...calm(20)])).toBe(1)
  })

  it('leaves out one impossible second, and is ready for a real spike after it', () => {
    expect(run([...calm(20), 5_000, ...calm(20)])).toBe(0)
    expect(run([...calm(20), 5_000, ...calm(20), ...at(7, 5)])).toBe(1)
  })

  it('starts nothing when reading resumes after seconds it could not read', () => {
    // The watcher closes no second while chat is unread, then drops the one in progress.
    const detector = createSpikeDetector()
    detector.seed(2)
    for (let second = 0; second < 20; second += 1) { detector.add(2, []); detector.tick(second * 1_000) }
    detector.add(7, [])
    detector.drop()
    const resumed = calm(20).map((lines, second) => {
      detector.add(lines, [])
      return detector.tick((80 + second) * 1_000).started
    })
    expect(resumed.some(Boolean)).toBe(false)
  })
})
