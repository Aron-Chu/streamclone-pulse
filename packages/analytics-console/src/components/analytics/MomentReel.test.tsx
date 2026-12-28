import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PulseStreamRecap } from '../../apiTypes.ts'
import { configureAnalyticsApi, type AnalyticsApi } from '../../configureApi.ts'
import { setStripPinHover } from '../../utils/sessionStripMoments.ts'
import { resetVodFrameCache } from '../../utils/vodFrames.ts'
import { configureMomentClipsReader, resetMomentClipCache } from '../../moment-previews.ts'
import { SESSION_OWNER_SWITCHES } from '../../sessionOwnerSwitches.ts'
import { reelClipWhen, reelIntervalLabel, reelNote, reelScrubOffsets, reelScrubStep } from './MomentReel.tsx'
import { SessionRecapMomentsStrip } from './SessionRecapMomentsStrip.tsx'

const START = '2026-09-08T18:00:00Z'
const VOD = '2899924626'
const ALIGN = -5
const SHEET = (i: number) => `https://d2vi6trrdongqn.cloudfront.net/af1cb9b7_xqc_1/storyboards/${VOD}-high-${i}.jpg`

/** n moments ten minutes apart from 10 min, score falling with rank. */
function recapWith(n: number): PulseStreamRecap {
  return {
    streamId: 'stream-reel',
    totalMessages: 1000,
    topMoments: Array.from({ length: n }, (_, i) => ({
      offsetSeconds: 600 + i * 600,
      score: 90 - i,
      reasons: ['emote_spike'],
      chatCount: 100,
      emoteCount: 50,
    })),
  }
}

const GAMES = [
  { gameName: 'Grand Theft Auto V', categoryId: '32982', boxArtUrl: 'https://static-cdn.jtvnw.net/ttv-boxart/32982_IGDB-210x280.jpg', offsetSeconds: 0, durationSeconds: 36_000 },
]

/** The post-fix answer: one 220x124 tile every 249 s, 50 to a 5x10 sheet. */
function tileFor(offsetSec: number) {
  const index = Math.floor(offsetSec / 249)
  const inSheet = index % 50
  return {
    sheetUrl: SHEET(Math.floor(index / 50)),
    sheetWidth: 1100,
    sheetHeight: 1240,
    cropX: (inSheet % 5) * 220,
    cropY: Math.floor(inSheet / 5) * 124,
    cropW: 220,
    cropH: 124,
    frameIndex: index,
    intervalMilliseconds: 249_000,
  }
}

function configure(getVodStoryboardThumb: AnalyticsApi['getVodStoryboardThumb']) {
  configureAnalyticsApi({ getVodStoryboardThumb } as unknown as AnalyticsApi)
}

const PIC_RECT = { left: 0, top: 0, width: 300, height: 112, right: 300, bottom: 112, x: 0, y: 0, toJSON: () => ({}) } as DOMRect

const cards = () => Array.from(document.querySelectorAll<HTMLElement>('[data-moment-card]'))
const card = (rank: number) => document.querySelector<HTMLElement>(`[data-moment-card][data-moment-rank="${rank}"]`)!

function reel(props: Partial<Parameters<typeof SessionRecapMomentsStrip>[0]> = {}) {
  return (
    <SessionRecapMomentsStrip
      recap={recapWith(6)}
      streamStartedAt={START}
      onSelectOffset={vi.fn()}
      games={GAMES}
      reel
      {...props}
    />
  )
}

beforeEach(() => {
  resetVodFrameCache()
  resetMomentClipCache()
  configureMomentClipsReader(null)
  configure(async () => null)
})
afterEach(() => {
  configureMomentClipsReader(null)
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('MomentReel helpers', () => {
  it('words the tile interval', () => {
    expect(reelIntervalLabel(249)).toBe('4 min 9 s')
    expect(reelIntervalLabel(60)).toBe('1 min')
    expect(reelIntervalLabel(30)).toBe('30 s')
  })

  it('steps three tiles either side across the picture', () => {
    expect([0, 0.1, 0.5, 0.66, 1].map(reelScrubStep)).toEqual([-3, -2, 0, 1, 3])
    expect(reelScrubStep(-1)).toBe(-3)
    expect(reelScrubOffsets(625, 249)).toEqual([874, 376, 1123, 127, 1372])
  })

  it('says what the pictures are, and nothing while the answer is out', () => {
    const frame = { ...tileFor(625), fromSec: 498, intervalSec: 249 }
    expect(reelNote({ frame, reason: null, loading: false, hasArt: true })).toBe(
      "Pictures are Twitch's VOD preview frames, one every 4 min 9 s. Move across one to step through them.",
    )
    expect(reelNote({ frame: { ...frame, intervalSec: null }, reason: null, loading: false, hasArt: true })).toMatch(/not the exact second/)
    expect(reelNote({ frame: null, reason: 'recording', loading: false, hasArt: true })).toBeNull()
    expect(reelNote({ frame: null, reason: 'no_storyboard', loading: false, hasArt: true }))
      .toBe("Preview frames aren't available right now. Pictures are the game's box art.")
    // (fix, 10-30, PIC-3) no cover, no claim about box art: just the reason (it said nothing until 10-30)
    expect(reelNote({ frame: null, reason: 'no_storyboard', loading: false, hasArt: false })).toBe("Preview frames aren't available right now.")
    // a cover on one card and top emotes on the others (seen on real data, 27 Nov): the line names both
    expect(reelNote({ frame: null, reason: 'no_storyboard', loading: false, hasArt: true, hasEmote: true }))
      .toBe("Preview frames aren't available right now. Pictures are the game's box art or the moment's top emote.")
    expect(reelNote({ frame: null, reason: 'no_storyboard', loading: false, hasArt: true, hasEmote: true, recording: true })).toBeNull()
    // top emotes only, no cover: the line names the emote
    expect(reelNote({ frame: null, reason: 'no_storyboard', loading: false, hasArt: false, hasEmote: true }))
      .toBe("Preview frames aren't available right now. Pictures are the moment's top emote.")
    expect(reelNote({ frame: null, reason: 'no_storyboard', loading: false, hasArt: false, hasEmote: true, recording: true })).toBeNull()
    expect(reelNote({ frame: null, reason: null, loading: true, hasArt: true })).toBeNull()
  })

  it('says what a clip picture is: viewers made it, near the moment, not the moment itself (1 Dec)', () => {
    expect(reelNote({ frame: null, reason: 'no_storyboard', loading: false, hasArt: false, clipCards: 3, cards: 3 }))
      .toBe('Pictures are clips viewers made near each moment, not the moment itself.')
    expect(reelNote({ frame: null, reason: 'no_storyboard', loading: false, hasArt: true, clipCards: 1, cards: 3 }))
      .toBe("Pictures are clips viewers made near each moment, not the moment itself. The others show the game's box art.")
    expect(reelNote({ frame: null, reason: 'no_storyboard', loading: false, hasArt: false, hasEmote: true, clipCards: 2, cards: 3 }))
      .toBe("Pictures are clips viewers made near each moment, not the moment itself. The others show the moment's top emote.")
    // a clip says where it sits against the moment, to the minute
    expect(reelClipWhen(675, 625)).toBe('1 min after it')
    expect(reelClipWhen(505, 625)).toBe('2 min before the moment')
    expect(reelClipWhen(640, 625)).toBe('at the moment')
  })

  it("follows the page's recording flag over the frame answer's reason (fix, 10-30, PIC-3)", () => {
    // every VOD answers no_storyboard today (F6), the live one too
    expect(reelNote({ frame: null, reason: 'no_storyboard', loading: false, hasArt: true, recording: true })).toBeNull()
    expect(reelNote({ frame: null, reason: 'recording', loading: false, hasArt: true, recording: false }))
      .toBe("Preview frames aren't available right now. Pictures are the game's box art.")
  })
})

describe('SessionRecapMomentsStrip reel', () => {
  it('the page turns the reel on', () => {
    expect(SESSION_OWNER_SWITCHES.momentsReel).toBe(true)
  })

  it('shows the top three as cards (#1 large, #2 and #3 side by side), then every moment in order, with no "Show all"', () => {
    render(reel())
    expect(cards().map((c) => [c.dataset.momentRank, c.dataset.momentCard])).toEqual([['1', 'hero'], ['2', 'small'], ['3', 'small']])
    expect(document.querySelector('.ssr-reel-two')!.querySelectorAll('[data-moment-card]')).toHaveLength(2)
    expect(document.querySelectorAll('.ssr-row')).toHaveLength(0)
    // Aron 2026-11-28: no "Show all N in order"; the list is always there
    expect(screen.queryByRole('button', { name: /Show all|Show less/ })).toBeNull()
    expect(document.querySelector('[data-moment-list-more]')).toBeNull()
    const list = document.querySelector<HTMLElement>('[data-moment-order]')!
    expect(list.hidden).toBe(false)
    expect(list.querySelector('.ssr-ord-h')!.textContent).toBe('All 6 in the order they happenedrank')
    expect(Array.from(list.querySelectorAll<HTMLElement>('[data-moment-order-row]')).map((r) => r.dataset.momentRank))
      .toEqual(['1', '2', '3', '4', '5', '6'])
    // the cards and the list's rows stay [data-moment-row] for the page (column fill, specs): 3 cards + 6 rows
    expect(document.querySelectorAll('[data-moment-row]')).toHaveLength(9)
  })

  it("leads with chat a minute; its score only in the title and label (F8); no game or reason on the card; no '× usual'", () => {
    render(reel())
    expect(card(1).querySelector('[data-moment-count="chat"]')!.textContent).toBe('100 chat a minute')
    // ★ C1 (5 Dec): the Moments card's words, the count and the emotes; the game stays in the name
    expect(card(1).textContent).not.toContain('Emote spike')
    expect(card(1).textContent).not.toContain('Grand Theft Auto V')
    expect(card(1).textContent).not.toMatch(/score/)
    expect(card(1).getAttribute('title')).toBe('Reaction score 90 in this stream.')
    expect(card(1).getAttribute('aria-label')).toMatch(/^Moment 1, about 0:10:00, Grand Theft Auto V, 100 chat a minute, reaction score 90/)
    expect(card(2).getAttribute('aria-label')).toContain('reaction score 89')
    expect(card(2).textContent).not.toMatch(/score/)
    expect(card(2).getAttribute('aria-label')).toContain('Grand Theft Auto V')
    // the time chip on the picture; no source chip without a frame or clip
    expect(card(1).querySelector('.msc-chips [data-moment-card-time]')!.textContent).toBe('about 0:10:00')
    expect(card(1).querySelector('.msc-source')).toBeNull()
    const reelText = document.querySelector('[data-moment-reel]')!.textContent!
    expect(reelText).not.toMatch(/×/)
    expect(reelText).not.toMatch(/\btop\b/i)
  })

  it('a card locks, glows once and releases like a row; play locks and asks to play', () => {
    const onSelectOffset = vi.fn()
    const onReleaseOffset = vi.fn()
    const onPlayOffset = vi.fn()
    render(reel({ onSelectOffset, onReleaseOffset, onPlayOffset, vodId: VOD, vodAlignSeconds: 0 }))
    fireEvent.click(card(2))
    expect(onSelectOffset).toHaveBeenLastCalledWith(1200)
    expect(card(2).getAttribute('aria-pressed')).toBe('true')
    expect(card(2).classList.contains('lk')).toBe(true)
    expect(card(2).querySelectorAll('[data-moment-row-pop]')).toHaveLength(1)
    fireEvent.click(card(2))
    expect(onReleaseOffset).toHaveBeenCalledWith(1200)
    expect(card(2).getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(card(3).querySelector('[data-moment-row-play]')!)
    expect(onSelectOffset).toHaveBeenLastCalledWith(1800)
    expect(onPlayOffset).toHaveBeenCalledWith(1800)
  })

  it('a chart pin over a moment ghosts its card', () => {
    render(reel())
    expect(card(1).classList.contains('ghost')).toBe(false)
    act(() => setStripPinHover(600))
    expect(card(1).classList.contains('ghost')).toBe(true)
    act(() => setStripPinHover(null))
    expect(card(1).classList.contains('ghost')).toBe(false)
  })

  it('loads the tile under the middle of each moment minute and shows it, with the note', async () => {
    const get = vi.fn(async (_vod: string, offset: number) => tileFor(offset))
    configure(get)
    render(reel({ vodId: VOD, vodAlignSeconds: ALIGN }))
    await waitFor(() => expect(card(1).dataset.momentFrame).toBe('frame'))
    // 600 s on the stream's clock = 595 s on the VOD's, + 30 s to the minute's middle
    expect(get).toHaveBeenCalledWith(VOD, 625)
    expect(get).toHaveBeenCalledWith(VOD, 1225)
    expect(get).toHaveBeenCalledWith(VOD, 1825)
    // ★ C1: the frame is the Moments card's photo, the cover's wash kept under it while it loads
    for (const n of [1, 2, 3]) expect(card(n).querySelector('.msc-picture')!.getAttribute('data-picture')).toBe('photo')
    expect(card(1).querySelector('img[data-moment-card-art]')).not.toBeNull()
    const fr = card(1).querySelector<HTMLElement>('[data-moment-card-frame]')!
    expect(fr.style.backgroundImage).toContain(SHEET(0))
    expect(fr.style.backgroundPosition).toBe('50% 0%') // tile 2: column 3 of 5, row 1 of 10
    // the time chip says the moment's time; the source chip says what the picture is, its timing in the title
    expect(card(1).querySelector('[data-moment-card-time]')!.textContent).toBe('about 0:10:00')
    const source = card(1).querySelector<HTMLElement>('.msc-source')!
    expect(source.textContent).toBe('Preview frame')
    expect(source.title).toBe("Twitch's VOD preview frame from about 97 s before the moment")
    // #2 and #3 carry the same chips; their CSS hides "about" and the source chip
    for (const n of [2, 3]) expect(card(n).querySelector('.msc-chips .msc-source')!.textContent).toBe('Preview frame')
    expect(card(1).getAttribute('aria-label')).toContain('Preview frame from about 97 s before the moment.')
    expect(screen.getByText(/one every 4 min 9 s/)).toBeTruthy()
  })

  it('asks for no frame without a verified alignment, and shows the box art with its note', async () => {
    const get = vi.fn(async (_vod: string, offset: number) => tileFor(offset))
    configure(get)
    render(reel({ vodId: VOD }))
    expect(get).not.toHaveBeenCalled()
    expect(card(1).dataset.momentFrame).toBe('fallback')
    // ★ C1: the cover blurred far back as the Moments card's wash, the same size on every card; no photo
    for (const n of [1, 2]) {
      expect(card(n).querySelector('img[data-moment-card-art]')!.getAttribute('src'))
        .toBe('https://static-cdn.jtvnw.net/ttv-boxart/32982_IGDB-84x112.jpg')
      expect(card(n).querySelector('.msc-picture')!.getAttribute('data-picture')).toBe('art')
      expect(card(n).querySelector('.msc-photo')).toBeNull()
    }
    expect(screen.getByText("Preview frames aren't available right now. Pictures are the game's box art.")).toBeTruthy()
  })

  it("a cover that fails at the asked size reports the games answer's URL, so the next candidate takes over", () => {
    configure(vi.fn(async () => ({ reason: 'no_storyboard' })))
    render(reel({ vodId: VOD }))
    fireEvent.error(card(1).querySelector('img[data-moment-card-art]')!)
    const next = card(1).querySelector('img[data-moment-card-art]')?.getAttribute('src') ?? null
    expect(next).toBe('https://static-cdn.jtvnw.net/ttv-boxart/32982-84x112.jpg')
  })

  it('a VOD with no storyboard asks once and falls back to the box art', async () => {
    const get = vi.fn(async () => ({ reason: 'no_storyboard' }))
    configure(get)
    render(reel({ vodId: VOD, vodAlignSeconds: ALIGN }))
    await waitFor(() => expect(screen.getByText(/the game's box art/)).toBeTruthy())
    expect(cards().every((c) => c.dataset.momentFrame === 'fallback')).toBe(true)
    expect(get).toHaveBeenCalledTimes(1)
  })

  it.each([[true, null], [false, 'No preview frames while live.']])('a VOD still recording: v2 (%s) says nothing about missing pictures, the default layout does', async (layoutV2, note) => {
    configure(async () => {
      throw Object.assign(new Error('forbidden'), { status: 403 })
    })
    render(reel({ vodId: VOD, vodAlignSeconds: ALIGN, layoutV2 }))
    await waitFor(() => expect(cards().every((c) => c.dataset.momentFrame === 'fallback')).toBe(true))
    await waitFor(() => expect(document.querySelector('[data-moment-reel-note]')?.textContent ?? null).toBe(note))
  })

  it('moving across a picture steps through the tiles either side; leaving puts the moment back', async () => {
    vi.stubGlobal('PointerEvent', MouseEvent)
    const get = vi.fn(async (_vod: string, offset: number) => tileFor(offset))
    configure(get)
    render(reel({ vodId: VOD, vodAlignSeconds: ALIGN }))
    await waitFor(() => expect(card(1).dataset.momentFrame).toBe('frame'))
    const hero = card(1)
    // the scrub spans the picture, not the words under it
    vi.spyOn(hero.querySelector<HTMLElement>('.msc-picture')!, 'getBoundingClientRect').mockReturnValue(PIC_RECT)
    fireEvent.pointerEnter(hero)
    // the six tiles around it are asked for up front
    await waitFor(() => expect(get).toHaveBeenCalledWith(VOD, 625 + 3 * 249))
    expect(get).toHaveBeenCalledWith(VOD, 625 - 2 * 249)
    fireEvent.pointerMove(hero, { clientX: 300 })
    // while scrubbing, the time chip shows the tile's start: tile 5 starts 1245 s on the VOD
    await waitFor(() => expect(hero.querySelector('[data-moment-card-time]')!.textContent).toBe('about 0:20:50'))
    expect(hero.classList.contains('scrubbing')).toBe(true)
    expect(hero.querySelector<HTMLElement>('.ssr-rc-bar i')!.style.left).toBe('100%')
    fireEvent.pointerLeave(hero)
    expect(hero.querySelector('[data-moment-card-time]')!.textContent).toBe('about 0:10:00')
    expect(hero.classList.contains('scrubbing')).toBe(false)
  })

  it("a scrub tile whose sheet fails to load gives way to the moment's own picture", async () => {
    vi.stubGlobal('PointerEvent', MouseEvent)
    // jsdom loads no pictures, so the test answers for each sheet
    const images: { src: string; onerror: (() => void) | null }[] = []
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      src = ''
      constructor() {
        images.push(this)
      }
    })
    // the tiles past 1000 s sit on a second sheet
    configure(async (_vod: string, offset: number) => ({ ...tileFor(offset), sheetUrl: SHEET(offset > 1000 ? 1 : 0) }))
    render(reel({ vodId: VOD, vodAlignSeconds: ALIGN }))
    await waitFor(() => expect(card(1).dataset.momentFrame).toBe('frame'))
    const hero = card(1)
    vi.spyOn(hero.querySelector<HTMLElement>('.msc-picture')!, 'getBoundingClientRect').mockReturnValue(PIC_RECT)
    fireEvent.pointerEnter(hero)
    fireEvent.pointerMove(hero, { clientX: 300 })
    await waitFor(() => expect(hero.querySelector('[data-moment-card-time]')!.textContent).toBe('about 0:20:50'))
    act(() => images.find((image) => image.src === SHEET(1))!.onerror?.())
    expect(hero.querySelector('[data-moment-card-time]')!.textContent).toBe('about 0:10:00')
    expect(hero.querySelector<HTMLElement>('[data-moment-card-frame]')!.style.backgroundImage).toContain(SHEET(0))
  })

  it('with no preview frame, a card shows a clip viewers made near its moment, labelled as one (1 Dec)', async () => {
    configure(async () => ({ reason: 'no_storyboard' }))
    // a clip 50 s after moment 1's middle (625 s on the VOD); nothing near #2 or #3
    const read = vi.fn(async () => ({ items: [{
      id: 'FakeClipOne', url: 'https://clips.twitch.tv/FakeClipOne', title: 'fake clip', videoId: VOD,
      thumbnailUrl: 'https://static-cdn.jtvnw.net/twitch-clips-thumbnails-prod/fakechan01/preview-480x272.jpg',
      vodOffsetSeconds: 660, durationSeconds: 30, viewCount: 10,
    }] }))
    configureMomentClipsReader(read)
    render(reel({ recap: { ...recapWith(6), login: 'FakeChan01' }, vodId: VOD, vodAlignSeconds: ALIGN }))
    await waitFor(() => expect(card(1).dataset.momentFrame).toBe('clip'))
    // one read for the channel, whatever the number of cards
    expect(read).toHaveBeenCalledTimes(1)
    expect(read.mock.calls[0]![0]).toBe('fakechan01')
    const img = card(1).querySelector<HTMLImageElement>('img[data-moment-card-clip]')!
    expect(img.getAttribute('src')).toContain('preview-480x272.jpg')
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(img.getAttribute('alt')).toBe('')
    expect(card(1).querySelector('.msc-picture')!.getAttribute('data-picture')).toBe('photo')
    expect(card(1).getAttribute('aria-label')).toMatch(/\. Picture: a clip viewers made, 1 min after it\.$/)
    // the chip names it a clip; its title gives the clip's own time on the stream's clock (660 s on the VOD is
    // 665 s into the stream) and where it sits against the moment
    const source = card(1).querySelector<HTMLElement>('.msc-source')!
    expect(source.textContent).toBe('Nearby clip')
    expect(source.title).toBe('A clip viewers made at 0:11:05, 1 min after it')
    expect(card(1).querySelector('[data-moment-card-time]')!.textContent).toBe('about 0:10:00')
    for (const n of [2, 3]) expect(card(n).dataset.momentFrame).toBe('fallback')
    expect(screen.getByText("Pictures are clips viewers made near each moment, not the moment itself. The others show the game's box art.")).toBeTruthy()
    // a clip picture that fails to load gives way to the card's own fallback
    fireEvent.error(img)
    await waitFor(() => expect(card(1).dataset.momentFrame).toBe('fallback'))
    expect(card(1).querySelector('img[data-moment-card-clip]')).toBeNull()
  })

  it('asks for no clips while the preview frames show, nor without a verified alignment', async () => {
    const read = vi.fn(async () => ({ items: [] }))
    configureMomentClipsReader(read)
    configure(vi.fn(async (_vod: string, offset: number) => tileFor(offset)))
    const { unmount } = render(reel({ recap: { ...recapWith(6), login: 'fakechan01' }, vodId: VOD, vodAlignSeconds: ALIGN }))
    await waitFor(() => expect(card(1).dataset.momentFrame).toBe('frame'))
    unmount()
    configure(async () => ({ reason: 'no_storyboard' }))
    render(reel({ recap: { ...recapWith(6), login: 'fakechan01' }, vodId: VOD }))
    await waitFor(() => expect(card(1).dataset.momentFrame).toBe('fallback'))
    expect(read).not.toHaveBeenCalled()
  })

  it('a small card names its emote once on the emote line, with the burst of that emote under it (R2, 1 Dec; ★ C1)', async () => {
    const LUL = 'https://static-cdn.jtvnw.net/emoticons/v2/425618/default/dark/1.0'
    const recap = recapWith(6)
    recap.topMoments![1] = { ...recap.topMoments![1]!, topEmotes: [{ code: 'LUL', count: 40, provider: 'twitch', id: '425618', imageUrl: LUL }] }
    const jc = [{ ...GAMES[0]!, gameName: 'Just Chatting', categoryId: '509658', boxArtUrl: 'https://static-cdn.jtvnw.net/ttv-boxart/509658-210x280.jpg' }]
    const { unmount } = render(reel({ recap: { ...recap, funniestEmoteBurst: { offsetSeconds: 1210, code: 'LUL', count: 40 } }, games: jc }))
    const two = card(2)
    // the burst is the line's own emote: one quiet line, no picture of its own
    expect(two.querySelectorAll('[data-moment-burst]')).toHaveLength(1)
    expect(two.querySelector('[data-moment-burst]')!.className).toBe('ssr-rc-burst')
    expect(two.querySelector('[data-moment-burst]')!.textContent).toBe('burst at 0:20:10')
    expect(two.querySelector('[data-moment-card-emotes-line]')!.textContent).toBe('LUL 40')
    // no minutes to draw: the picture is the emote itself, over the cover's wash (the Moments card's fallback)
    expect(two.querySelector('.msc-picture')!.getAttribute('data-picture')).toBe('emotes')
    expect(two.querySelector('[data-moment-card-line]')).toBeNull()
    expect(two.querySelectorAll('img[src*="425618"]')).toHaveLength(1)
    unmount()
    // a bigger burst than the line's count says its size
    render(reel({ recap: { ...recap, funniestEmoteBurst: { offsetSeconds: 1210, code: 'LUL', count: 90 } }, games: jc }))
    expect(card(2).querySelector('[data-moment-burst]')!.textContent).toBe('burst of 90 at 0:20:10')
  })

  it('row mode keeps rows (the reel is the strip mode only)', () => {
    render(reel({ lockMode: 'row' }))
    expect(cards()).toHaveLength(0)
    expect(document.querySelectorAll('.ssr-row')).toHaveLength(3)
  })

  it('one or two moments: the hero alone, or the hero and one card', () => {
    const { rerender } = render(reel({ recap: recapWith(1) }))
    expect(cards().map((c) => c.dataset.momentCard)).toEqual(['hero'])
    expect(document.querySelector('.ssr-reel-two')).toBeNull()
    rerender(reel({ recap: recapWith(2) }))
    expect(cards().map((c) => c.dataset.momentCard)).toEqual(['hero', 'small'])
    expect(document.querySelector('[data-moment-list-more]')).toBeNull()
  })

  it('no frame or clip means no photo: the bare card, or the cover\'s wash', async () => {
    const { unmount } = render(reel({ games: [] }))
    await waitFor(() => expect(cards()[0]!.dataset.momentFrame).toBe('fallback'))
    for (const card of cards()) {
      expect(card.querySelector('.msc-picture')!.getAttribute('data-picture')).toBe('none')
      expect(card.querySelector('.msc-photo, img[data-moment-card-art]')).toBeNull()
    }
    unmount()
    render(reel())
    await waitFor(() => expect(cards()[0]!.dataset.momentFrame).toBe('fallback'))
    for (const card of cards()) {
      expect(card.querySelector('.msc-picture')!.getAttribute('data-picture')).toBe('art')
      expect(card.querySelector('.msc-photo')).toBeNull()
    }
  })
})

describe('the line across each card (board stream-moment-cards ★ C1)', () => {
  const PEPE = 'https://cdn.7tv.app/emote/01PEPE/1x.webp'
  /** Twenty-one minutes around 0:10:00: chat rises to 715 at the moment's minute, emotes with it. */
  const ROLLUPS = Array.from({ length: 21 }, (_, i) => ({
    minuteTs: new Date(Date.parse(START) + (i + 0) * 60_000).toISOString(),
    chatCount: i === 10 ? 715 : 100 + i,
    totalEmoteCount: i === 10 ? 400 : 20,
  }))
  function lineRecap() {
    const recap = recapWith(6)
    recap.topMoments = recap.topMoments!.map((moment, i) => ({
      ...moment,
      topEmotes: [
        { code: 'xdd', count: 119 - i, provider: '7tv', id: '01XDD', imageUrl: 'https://cdn.7tv.app/emote/01XDD/1x.webp' },
        { code: 'LO', count: 107 - i, provider: '7tv', id: '01LO', imageUrl: 'https://cdn.7tv.app/emote/01LO/1x.webp' },
        { code: 'HOLY', count: 88 - i, provider: '7tv', id: '01HOLY', imageUrl: PEPE },
      ],
    }))
    return recap
  }

  it("draws the stream's own minutes, the dot on the moment's minute and its top emote on the dot", () => {
    render(reel({ recap: lineRecap(), rollups: ROLLUPS }))
    const hero = card(1)
    expect(hero.querySelector('.msc-picture')!.getAttribute('data-picture')).toBe('line')
    const line = hero.querySelector('[data-moment-card-line]')!
    expect(line.querySelector('path.msc-line')!.getAttribute('d')).toMatch(/^M/)
    // twenty-one measured minutes with emotes: a bar each
    expect(line.querySelectorAll('.msc-bars rect')).toHaveLength(21)
    expect(line.querySelector('circle.msc-dot')).not.toBeNull()
    expect(hero.querySelector('[data-moment-card-emote="xdd"] img')!.getAttribute('src')).toBe('https://cdn.7tv.app/emote/01XDD/1x.webp')
    // the line's key is in the title, never on the picture
    expect(hero.getAttribute('title')).toBe('Reaction score 90 in this stream. Line: chat per minute. Bars: emotes per minute.')
    // no usual line and no surge band (F8): nothing on this page measures the moment against its stream
    expect(line.querySelector('.msc-base, .msc-surge')).toBeNull()
    // #2 has its own window: its moment is 0:20:00, so the line holds the ten minutes before it
    expect(card(2).querySelector('[data-moment-card-line]')).not.toBeNull()
  })

  it('under the picture: chat a minute, then the top emotes, the first bold (#1 three, #2 and #3 two)', () => {
    render(reel({ recap: lineRecap(), rollups: ROLLUPS }))
    const sub = card(1).querySelector('[data-moment-card-emotes-line]')!
    expect(sub.textContent).toBe('xdd 119 · LO 107 · HOLY 88')
    expect(sub.querySelector('b')!.textContent).toBe('xdd')
    expect(card(2).querySelector('[data-moment-card-emotes-line]')!.textContent).toBe('xdd 118 · LO 106')
  })

  it('without a measured minute near the moment, no line', () => {
    const missing = ROLLUPS.map((rollup) => ({ ...rollup, missing: true }))
    render(reel({ recap: lineRecap(), rollups: missing }))
    expect(card(1).querySelector('[data-moment-card-line]')).toBeNull()
    expect(card(1).querySelector('.msc-picture')!.getAttribute('data-picture')).toBe('emotes')
  })

  it('puts only an allowlisted emote picture on the dot; any other payload URL leaves it bare', () => {
    const recap = lineRecap()
    recap.topMoments![0] = { ...recap.topMoments![0]!, topEmotes: [{ code: 'HUH', count: 56, imageUrl: 'https://evil.example/huh.webp' }] }
    render(reel({ recap, rollups: ROLLUPS }))
    expect(card(1).querySelector('[data-moment-card-line]')).not.toBeNull()
    expect(card(1).querySelector('[data-moment-card-emote]')).toBeNull()
    expect(document.querySelector('img[src*="evil.example"]')).toBeNull()
  })
})
