import { describe, expect, it } from 'vitest'
import type { HubActivityPoint, HubLivePulseMoment } from '../src/lib/publicHub'
import { normalizePublicHub } from '../src/lib/publicHub'
import { buildHubActivitySpModel } from '../src/ui/components/hub/hubActivitySpModel'
import { hubKickOnGrid } from '../src/ui/components/hub/hubKickSeries'
import { hubBothSites, hubKickGap, hubLineChoices, hubLineFor, hubStack, joinReadings, kickPart } from '../src/ui/components/hub/hubStack'
import { lineCrossesName, placeFaces, type HubFacePerson } from '../src/ui/components/hub/HubStackLayers'
import { hubPeople } from '../src/ui/components/hub/hubPeople'
import { kickGapWords } from '../src/ui/components/hub/HubActivityKey'

const MIN = 60_000
const T0 = Date.UTC(2026, 9, 13, 12)
const at = (index: number) => T0 + index * 6 * MIN
const twitch = (more: (index: number) => Partial<HubActivityPoint> = () => ({})): HubActivityPoint[] =>
  Array.from({ length: 20 }, (_, index) => ({
    t: at(index), chat: 600, emotes: 60, seventv: 60, viewers: 1_000 + index * 100, hasChatRollup: true, hasViewerRollup: true, bucketComplete: true, viewerCoverage: 'complete', viewerContributors: 9, viewerExpectedContributors: 10, ...more(index),
  }))
const modelOf = (points: HubActivityPoint[]) => buildHubActivitySpModel(points, 120, { bucketMinutes: 6 })!
/** Kick on the graph's bars, counted only where `counted` says so. */
const kickPoints = (counted: (index: number) => boolean) =>
  hubKickOnGrid(twitch(), { bucketMinutes: 6, channels: 3, complete: true, points: twitch().filter((_, index) => counted(index)).map((p) => ({ t: p.t, chat: 120, emotes: 12 })) }, 6)!

describe('hubStack: one measure as bars, one line over them', () => {
  it('offers only lines the bars are not showing and we have numbers for', () => {
    expect(hubLineChoices('chat', { viewers: true, usual: false })).toEqual(['viewers', 'emotes', 'off'])
    expect(hubLineChoices('emotes', { viewers: false, usual: true })).toEqual(['chat', 'usual', 'off'])
    expect(hubLineFor('viewers', ['emotes', 'off'])).toBe('emotes')
    expect(hubLineFor('off', ['emotes', 'off'])).toBe('off')
  })

  it('draws a count on the bars’ own scale, and viewers on theirs, with the real figure kept beside it', () => {
    const model = modelOf(twitch())
    const emotes = hubStack(model, 'chat', 'emotes')
    expect(emotes.data.overlay![3]).toBe(10)
    const watching = hubStack(model, 'chat', 'viewers')
    expect(watching.line![19]).toBe(2_900)
    expect(watching.data.overlay![19]!).toBeLessThanOrEqual(100)
    // its shape is kept: half the viewers, half the height
    expect(watching.data.overlay![19]! / watching.data.overlay![0]!).toBeCloseTo(2.9, 5)
    expect(hubStack(model, 'chat', 'off').data.overlay).toBeNull()
  })

  it('leaves a viewers bar with no reading as a gap, never a zero', () => {
    const model = modelOf(twitch((index) => (index === 5 ? { viewers: 0, hasViewerRollup: false, viewerCoverage: undefined } : {})))
    const { data } = hubStack(model, 'viewers', 'chat')
    expect(data.coverage[5]).toBe(2)
    expect(data.coverage[6]).toBe(0)
  })

  it('joins viewer readings a few minutes apart, and leaves longer spaces open', () => {
    const joined = joinReadings([100, NaN, NaN, 160, ...Array(12).fill(NaN), 200], MIN)
    expect([...joined.slice(0, 4)]).toEqual([100, 120, 140, 160])
    expect(Number.isNaN(joined[8])).toBe(true)
  })
})

describe('Kick inside the bars', () => {
  it('adds the sites up only on bars both were counted on', () => {
    const both = hubBothSites(twitch(), kickPoints((index) => index < 10))
    expect(both[4]).toMatchObject({ chat: 720, emotes: 72 })
    expect(both[14]).toMatchObject({ chat: 600, emotes: 60 })
  })

  it('gives Kick’s part over every minute the bar averages, so the parts add up, and calls a half-counted one a minimum', () => {
    const model = modelOf(twitch())
    const kick = modelOf(kickPoints((index) => index < 10))
    const part = (from: number, to: number) => kickPart(kick, kick.data.chat, model.data.coverage, from, to)
    expect(part(0, 5)).toEqual({ value: 20, partial: false })
    expect(part(8, 12)).toEqual({ value: 10, partial: true })
    expect(part(12, 16)).toBeNull()
  })

  it('points at the longest stretch Kick missed after its counts began', () => {
    const find = (counted: (index: number) => boolean) => hubKickGap(modelOf(twitch()), modelOf(kickPoints(counted)))
    expect(find((index) => index !== 4 && (index < 10 || index >= 14))).toEqual({ gap: { startMs: at(10), endMs: at(14) }, since: null })
    // before its first count Kick was not missing: it had not started
    expect(find((index) => index >= 6)).toEqual({ gap: null, since: at(6) })
  })

  it('names the gap by its hours today, and by its dates when it is older or longer', () => {
    const morning = new Date(2026, 9, 13, 3).getTime()
    const gap = { startMs: morning, endMs: morning + 120 * MIN }
    expect(kickGapWords(gap, morning + 600 * MIN)).toMatch(/^Kick gap, 3–5\sAM$/)
    expect(kickGapWords(gap, morning + 3 * 1440 * MIN)).toMatch(/^Kick gap, Oct 13, 3–5\sAM$/)
    expect(kickGapWords({ startMs: morning, endMs: morning + 2 * 1440 * MIN }, morning)).toBe('Kick gap, Oct 13 to Oct 15')
  })
})

describe('the streamers on the bars', () => {
  const person = (login: string, index: number, chatPerMin: number): HubFacePerson => ({ key: `${login}${index}`, login, name: login, at: at(index), chatPerMin, usual: null })
  const bars = Array.from({ length: 20 }, (_, index) => ({ startMs: at(index), x: index * 60 }))
  const place = (people: HubFacePerson[], width = 1_200, picked: { startMs: number; endMs: number } | null = null) =>
    placeFaces(people, bars, 6 * MIN, width, picked).map((face) => `${face.person.login}@${face.bar}`)

  it('places the busiest first, one place a streamer, never two names touching', () => {
    expect(place([person('a', 5, 100), person('a', 12, 400), person('b', 13, 300), person('c', 2, 200)])).toEqual(['a@12', 'c@2'])
    expect(place([person('gone', 40, 900)])).toEqual([])
  })

  it('keeps five at most, three on a phone, and always the picked bar’s own', () => {
    const many = Array.from({ length: 10 }, (_, index) => person(`p${index}`, index * 2, 1_000 - index))
    expect(place(many)).toHaveLength(5)
    expect(place(many, 700)).toHaveLength(3)
    expect(place(many, 1_200, { startMs: at(18), endMs: at(19) })[0]).toBe('p9@18')
  })

  it('reads them from the page’s moments: one entry a moment, "× usual" only when the server compared it', () => {
    const moment = (login: string, more: Partial<HubLivePulseMoment> = {}) => ({ login, at: at(1), chatPerMin: 300, ...more }) as HubLivePulseMoment
    const people = hubPeople([
      moment('xQc', { comparison: { chat: { state: 'ready', multiplier: 5.8, currentPerMin: 300 } } as never, topEmotes: [{ name: 'KEKW', count: 9, sharePct: 10 }] }),
      moment('xqc'),
      moment('soda'),
      moment('quiet', { chatPerMin: 0 }),
    ], new Map([['soda', 'https://static-cdn.jtvnw.net/s.png']]))
    expect(people.map((p) => p.login)).toEqual(['xqc', 'soda'])
    expect(people[1]).toMatchObject({ src: 'https://static-cdn.jtvnw.net/s.png', usual: null, emote: null })
    expect(people[0]!.usual).toBe('5.8× usual')
    // an emote with no picture has nothing to show on a face
    expect(people[0]!.emote).toBeNull()
  })
})

describe('a name over a face', () => {
  it('stays off where the line would run through it', () => {
    const line = (y: number) => [{ x: 0, y }, { x: 200, y }, { x: 400, y }]
    // the name's box: x 154–246, y 68–100
    expect(lineCrossesName(line(80), 200, 100, 32)).toBe(true)
    expect(lineCrossesName(line(140), 200, 100, 32)).toBe(false)
    expect(lineCrossesName(line(40), 200, 100, 32)).toBe(false)
    // a climb that only meets the box past its edge, and a gap in the line
    expect(lineCrossesName([{ x: 0, y: 140 }, { x: 240, y: 100 }, { x: 260, y: 60 }], 200, 100, 32)).toBe(true)
    expect(lineCrossesName([{ x: 0, y: 140 }, { x: 250, y: 110 }, { x: 260, y: 20 }], 200, 100, 32)).toBe(false)
    expect(lineCrossesName([{ x: 0, y: 80 }, { x: 200, y: Number.NaN }, { x: 400, y: 80 }], 200, 100, 32)).toBe(false)
  })
})

describe('the usual counts from the server', () => {
  const read = (usual: unknown) => normalizePublicHub({ activity: { points: twitch(), bucketMinutes: 6, usual } } as unknown as Parameters<typeof normalizePublicHub>[0]).activity.usual
  it('drops points it cannot read, and an empty or wrong list altogether', () => {
    const good = { t: at(0), chat: 5, emotes: 1, viewers: 100 }
    expect(read([good, { t: 'x', chat: 1 }, { t: at(1), chat: -3 }, null])).toEqual([good])
    for (const bad of [undefined, null, [], 'no', {}]) expect(read(bad)).toBeUndefined()
  })
})
