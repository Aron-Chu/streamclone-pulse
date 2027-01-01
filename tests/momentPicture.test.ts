import { describe, expect, it } from 'vitest'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import { gameAtOffset, gameCardArt, hasCardStandIn, minutePictureView, momentPictureView } from '../src/ui/momentPicture.ts'

function point(fields: Partial<LiveHeatPoint>): LiveHeatPoint {
  return {
    minuteTs: '2026-10-16T00:10:00Z',
    offsetSeconds: 600,
    score: 1,
    estimated: false,
    reason: 'chat_spike',
    reasonLabel: 'Chat spike',
    chatCount: 10,
    emoteCount: 5,
    topEmotes: [],
    collecting: false,
    ...fields,
  }
}

const games = [
  { gameName: 'Just Chatting', categoryId: '509658', offsetSeconds: 0, durationSeconds: 1_800 },
  { gameName: 'Minecraft', categoryId: '27471', offsetSeconds: 1_800, durationSeconds: 900 },
]

describe('moment pictures', () => {
  it('a moment with second-level timing peaks just before chat reacted', () => {
    expect(momentPictureView('card', point({ reactionOnsetOffsetSeconds: 630, precisionSeconds: 5 })))
      .toEqual({ kind: 'card', from: 610, to: 660, peak: 627 })
  })

  it('a minute-level moment covers its minute, peaking in the middle', () => {
    expect(momentPictureView('thumb', point({ reactionOnsetOffsetSeconds: 630 })))
      .toEqual({ kind: 'thumb', from: 590, to: 660, peak: 630 })
    expect(minutePictureView('card', 600)).toEqual(momentPictureView('card', point({})))
  })

  it('names the game on screen at an offset, with its box art', () => {
    expect(gameAtOffset(games, 100)).toEqual({ name: 'Just Chatting', art: expect.stringContaining('509658'), categoryId: '509658' })
    expect(gameAtOffset(games, 1_900)).toEqual({ name: 'Minecraft', art: expect.stringContaining('27471'), categoryId: '27471' })
  })

  it('the latest game covers a live stream past its last known duration', () => {
    expect(gameAtOffset(games, 9_000)?.name).toBe('Minecraft')
  })

  it('names nothing in a gap between games, before the first, or without games', () => {
    const gap = [
      { gameName: 'Just Chatting', offsetSeconds: 0, durationSeconds: 600 },
      { gameName: 'Minecraft', offsetSeconds: 1_200, durationSeconds: 600 },
    ]
    expect(gameAtOffset(gap, 900)).toBeUndefined()
    expect(gameAtOffset([{ gameName: 'Minecraft', offsetSeconds: 60, durationSeconds: 600 }], 30)).toBeUndefined()
    expect(gameAtOffset(undefined, 30)).toBeUndefined()
  })

  it('has something to open a card on only when its first emote or its game has a picture', () => {
    const api = 'https://api.streampulse.stream'
    const drawn = { name: 'KEKW', count: 3, provider: '7tv', imageUrl: 'https://cdn.7tv.app/emote/01FIXTUREKEKW/1x.webp' }
    const nameOnly = { name: 'OMEGALUL', count: 9, provider: 'unknown' }
    const at = (offsetSeconds: number, topEmotes: unknown[]) => point({ offsetSeconds, topEmotes: topEmotes as LiveHeatPoint['topEmotes'] })
    expect(hasCardStandIn(at(600, [drawn]), games, api)).toBe(true)
    expect(hasCardStandIn(at(600, []), games, api)).toBe(true)
    expect(hasCardStandIn(at(1_900, []), games, api)).toBe(true)
    // The card opens on its first emote, so a picture further down the list fills nothing.
    expect(hasCardStandIn(at(600, [nameOnly, drawn]), undefined, api)).toBe(false)
    expect(hasCardStandIn(at(600, []), undefined, api)).toBe(false)
  })

  it('opens a Just Chatting card on chat’s top emote, and on the box art when there is none', () => {
    const chatting = gameAtOffset(games, 600)
    expect(gameCardArt(chatting, 'https://cdn.7tv.app/emote/01FIXTUREKEKW/1x.webp')).toBeUndefined()
    expect(gameCardArt(chatting, undefined)).toContain('509658')
    expect(gameCardArt(gameAtOffset(games, 1_900), 'https://cdn.7tv.app/emote/01FIXTUREKEKW/1x.webp')).toContain('27471')
    expect(gameCardArt(undefined, undefined)).toBeUndefined()
  })
})
