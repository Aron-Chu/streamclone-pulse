import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnalyticsMinuteRollup, PulseRecapMoment } from '../../apiTypes.ts'
import { configureAnalyticsApi, type AnalyticsApi } from '../../configureApi.ts'
import type { VodLinkState } from '../../utils/twitchVodUrl.ts'
import { resetVodFrameCache } from '../../utils/vodFrames.ts'
import { SelectedMomentCompactCard, stripSummary } from './SelectedMomentCompactCard.tsx'
import { CopyMomentLink } from './CopyMomentLink.tsx'
import { buildSessionBarStrip } from '../../utils/sessionBarStrip.ts'

const motion = vi.hoisted(() => ({ enabled: false }))
vi.mock('../../hooks/useConsoleMotion.ts', () => ({
  useConsoleMotion: () => ({ motionEnabled: motion.enabled }),
}))

// xqc 2026-10-14 (the mockup's capture): live 12:31:30 PM PDT, moment 1 at 0:50:54, VOD alignment -5 s
const STARTED = '2026-10-14T19:31:30.000Z'
const START_MS = Date.parse(STARTED)
const at = (off: number) => new Date(START_MS + off * 1000).toISOString()
const VOD = '2899924626'
const LINKED: VodLinkState = { status: 'linked', vodId: VOD, label: 'Jump to VOD', detail: '' } as VodLinkState
const ART = 'https://static-cdn.jtvnw.net/ttv-boxart/32982_IGDB-144x192.jpg'
const GAMES = [{ gameName: 'Grand Theft Auto V', categoryId: '32982', boxArtUrl: ART, offsetSeconds: 0, durationSeconds: 20000 }]

function minute(off: number, extra: Partial<AnalyticsMinuteRollup> = {}): AnalyticsMinuteRollup {
  return {
    minuteTs: at(off),
    viewerAvg: 19455,
    viewerMax: 19600,
    chatCount: 299,
    totalEmoteCount: 250,
    seventvEmoteCount: 218,
    emotes: { 'seventv:01HUH:HUH': 56, 'seventv:01LOL:LOL': 44, 'seventv:01LO:LO': 29, 'twitch:25:Kappa': 2 },
    ...extra,
  }
}
const moment = (offsetSeconds: number, score: number): PulseRecapMoment =>
  ({ offsetSeconds, score, reasons: ['emote_spike'] } as PulseRecapMoment)

const ROWS = [minute(2994), minute(3054), minute(3114)]
const getVodStoryboardThumb = vi.fn(async () => null)

beforeEach(() => {
  motion.enabled = false
  resetVodFrameCache()
  getVodStoryboardThumb.mockClear()
  configureAnalyticsApi({ getVodStoryboardThumb } as unknown as AnalyticsApi)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderStrip(props: Partial<Parameters<typeof SelectedMomentCompactCard>[0]> = {}) {
  return render(stripEl(props))
}

function stripEl(props: Partial<Parameters<typeof SelectedMomentCompactCard>[0]> = {}) {
  return (
    <SelectedMomentCompactCard
      rollup={ROWS[1]!}
      rollups={ROWS}
      startedAt={STARTED}
      vodLinkState={LINKED}
      vodId={VOD}
      vodAlignSeconds={-5}
      vodDurationSeconds={20000}
      games={GAMES}
      barSpan={{ startMs: START_MS + 3054_000, endMs: START_MS + 3114_000, levelMinutes: 1 }}
      barMoments={[{ rank: 1, moment: moment(3054, 56) }]}
      lockedMomentOffsetSeconds={3054}
      onClear={() => {}}
      {...props}
    />
  )
}

describe('SelectedMomentCompactCard (bar strip)', () => {
  it("renders the mockup's strip for the bar that holds moment 1", async () => {
    const { container } = renderStrip()
    await act(async () => {})
    const region = screen.getByRole('region', { name: 'Bucket selected: 0:50:54, 1 min' })
    expect(region.className).toContain('bkc--below')
    expect(container.querySelector('[data-selected-moment-card]')).not.toBeNull()
    expect(container.querySelector('.bkc-s')?.textContent).toBe('Bucket selected · 1 min')
    expect(container.querySelector('.bkc-cat')?.textContent).toBe('Grand Theft Auto V')
    // the 36x48 cover, asked at 2x (candidate, 10-30, PIC-2)
    expect(container.querySelector('img.bkc-art')?.getAttribute('src')).toBe('https://static-cdn.jtvnw.net/ttv-boxart/32982_IGDB-72x96.jpg')
    expect([...container.querySelectorAll('.bkc-fig')].map((el) => [
      el.querySelector('.bkc-n')?.textContent, el.querySelector('.bkc-fl')?.textContent,
    ])).toEqual([['19,455', 'viewers'], ['299', 'chat/min'], ['250', 'emotes/min']])
    expect([...container.querySelectorAll('.bkc-el li')].map((li) => [
      li.querySelector('.bkc-en')?.textContent, li.querySelector('.bkc-ec')?.textContent,
    ])).toEqual([['HUH', '56'], ['LOL', '44'], ['LO', '29']])
    // the provider split, one quiet line under the top emotes
    expect(container.querySelector('.bkc-emo .bkc-pv')?.textContent).toBe('7TV 218 · other 32 per min')
    // the locked moment is marked
    const row = container.querySelector('[data-strip-moment="3054"]')
    expect(row?.className).toBe('bkc-mr lk')
    expect(row?.getAttribute('aria-current')).toBe('true')
    // Play with the 10 seconds before (alignment verified), and the timed VOD link
    expect(screen.getByRole('button', { name: 'Play VOD from 0:50:39' })).toBeTruthy()
    const link = screen.getByRole('link', { name: 'Open on Twitch at 0:50:39' })
    expect(link.getAttribute('href')).toBe('https://www.twitch.tv/videos/2899924626?t=50m39s')
    expect(link.getAttribute('target')).toBe('_blank')
    // no "× usual" anywhere (F8)
    expect(container.textContent).not.toMatch(/usual/)
    // asked once for the frame of the moment's minute (VOD clock)
    expect(getVodStoryboardThumb).toHaveBeenCalledWith(VOD, 3079)
  })

  it('shows a plain box with the reason when there is no frame, and loads nothing from Twitch before Play', async () => {
    const { container } = renderStrip()
    await act(async () => {})
    expect(container.querySelector('.mpl-box')?.className).toBe('mpl-box nofr')
    // (candidate, 10-30, PIC-2) no blurred art in the box; the sharp cover stays by the title
    expect(container.querySelector('.mpl-box img')).toBeNull()
    expect(container.querySelector('img.bkc-art')).not.toBeNull()
    // (fix, 10-30, PIC-3) the reel's line
    expect(container.querySelector('.mpl-note')?.textContent)
      .toContain("Preview frames aren't available right now. Pictures are the game's box art.")
    expect(container.querySelector('iframe')).toBeNull()
    expect(container.innerHTML).not.toContain('player.twitch.tv')
    fireEvent.click(screen.getByRole('button', { name: 'Play VOD from 0:50:39' }))
    const frame = container.querySelector('iframe')
    expect(frame?.getAttribute('src')).toBe(`https://player.twitch.tv/?video=v${VOD}&time=50m39s&parent=localhost&autoplay=true`)
  })

  it('says the VOD is recording for a live archive', async () => {
    const { container } = renderStrip({ vodLinkState: { ...LINKED, label: 'Jump to VOD (live archive)' } as VodLinkState })
    await act(async () => {})
    // the picture's absence needs no line while the stream is on; the player's own line stays
    expect(container.querySelector('.mpl-note')?.textContent).toBe("Twitch's player loads only when you press play.")
  })

  it('claims box art only while the cover shows (fix, 10-30, PIC-3)', async () => {
    const { container } = renderStrip()
    await act(async () => {})
    fireEvent.error(container.querySelector('img.bkc-art')!)
    expect(container.querySelector('img.bkc-art')).toBeNull()
    expect(container.querySelector('.mpl-note span:first-child')?.textContent).toBe("Preview frames aren't available right now.")
  })

  it('plays from the bar start without lead-in when the bar holds no moment', async () => {
    renderStrip({
      rollup: ROWS[0]!,
      barSpan: { startMs: START_MS + 2994_000, endMs: START_MS + 3054_000, levelMinutes: 1 },
      barMoments: [],
      lockedMomentOffsetSeconds: null,
    })
    await act(async () => {})
    expect(screen.getByRole('button', { name: 'Play from 0:49:49' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open on Twitch at 0:49:49' })).toBeTruthy()
    expect(document.querySelector('.bkc-mom .r')?.textContent).toBe('none')
    expect(document.querySelector('.mpl-cap')).toBeNull()
  })

  it('shows the nearest moment as a row when the minute holds none, and jumps there (A1, 11-30)', async () => {
    const onLockMoment = vi.fn()
    const far = moment(2274, 48)
    renderStrip({
      rollup: ROWS[0]!,
      barSpan: { startMs: START_MS + 2994_000, endMs: START_MS + 3054_000, levelMinutes: 1 },
      barMoments: [],
      nearestMoment: { rank: 8, moment: far, gapSec: 720, side: 'before' },
      lockedMomentOffsetSeconds: null,
      onLockMoment,
    })
    await act(async () => {})
    expect(document.querySelector('.bkc-mom .r')?.textContent).toBe('none in this minute')
    const row = screen.getByRole('button', { name: /^Moment 8 at .*, Nearest · 12 min before, / })
    expect(row.querySelector('.rk')?.textContent).toBe('8')
    expect(row.querySelector('.lb')?.textContent).toBe('Nearest · 12 min before')
    expect(row.hasAttribute('data-strip-moment-nearest')).toBe(true)
    fireEvent.click(row)
    expect(onLockMoment).toHaveBeenCalledWith(2274)
  })

  it('drops the nearest row when the bar holds a moment of its own', async () => {
    renderStrip({ nearestMoment: { rank: 9, moment: moment(9000, 10), gapSec: 600, side: 'after' } })
    await act(async () => {})
    expect(document.querySelector('[data-strip-moment-nearest]')).toBeNull()
  })

  it('offers no Play and no timed link when the VOD alignment is not verified', async () => {
    renderStrip({ vodAlignSeconds: null })
    await act(async () => {})
    expect(screen.queryByRole('button', { name: /^Play/ })).toBeNull()
    expect(screen.getByText("We can't open Twitch at this exact minute yet.")).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open full VOD' }).getAttribute('href')).toBe(`https://www.twitch.tv/videos/${VOD}`)
    expect(getVodStoryboardThumb).not.toHaveBeenCalled()
  })

  it('says there is no VOD yet while live', async () => {
    renderStrip({ vodId: null, vodLinkState: { status: 'live', label: 'Live', detail: '' } as VodLinkState })
    await act(async () => {})
    expect(screen.getByText('No VOD linked yet.')).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('locks a moment row, clears from the X, and shows more only with a handler', async () => {
    const onLockMoment = vi.fn()
    const onClear = vi.fn()
    const onShowMoreMoments = vi.fn()
    const many = [moment(3054, 56), moment(3060, 50), moment(3070, 40), moment(3080, 30)].map((m, i) => ({ rank: i + 1, moment: m }))
    const { rerender } = renderStrip({ barMoments: many, onLockMoment, onClear, onShowMoreMoments })
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Moment 2 at about 0:51:00, Emote spike · score 50' }))
    expect(onLockMoment).toHaveBeenCalledWith(3060)
    fireEvent.click(screen.getByRole('button', { name: '1 more' }))
    expect(onShowMoreMoments).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Clear selected moment' }))
    expect(onClear).toHaveBeenCalledTimes(1)
    rerender(
      <SelectedMomentCompactCard rollup={ROWS[1]!} rollups={ROWS} startedAt={STARTED} vodLinkState={LINKED} vodId={VOD}
        vodAlignSeconds={-5} barMoments={many} lockedMomentOffsetSeconds={3054} />,
    )
    expect(screen.queryByRole('button', { name: '1 more' })).toBeNull()
    expect(screen.getByText('1 more')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Moment 2/ })).toBeNull()
  })

  it('with quietScore (session layout v2) a moment row shows its reason alone and keeps the score in its name and tooltip', async () => {
    const onLockMoment = vi.fn()
    const many = [moment(3054, 56), moment(3060, 50)].map((m, i) => ({ rank: i + 1, moment: m }))
    const { rerender } = renderStrip({ barMoments: many, onLockMoment, quietScore: true })
    await act(async () => {})
    const row = screen.getByRole('button', { name: 'Moment 2 at about 0:51:00, Emote spike · score 50' })
    expect(row.querySelector('.lb')!.textContent).toBe('Emote spike')
    expect(row.querySelector('.lb')!.getAttribute('title')).toBe('Emote spike · score 50')
    expect(row.textContent).not.toMatch(/score/)
    // off, as shipped: the score shows
    rerender(stripEl({ barMoments: many, onLockMoment }))
    expect(screen.getByRole('button', { name: 'Moment 2 at about 0:51:00, Emote spike · score 50' }).querySelector('.lb')!.textContent)
      .toBe('Emote spike · score 50')
  })

  it("falls back to today's matched recap moment when no bar moments are passed", async () => {
    const { container } = renderStrip({ barMoments: undefined, lockedMomentOffsetSeconds: undefined, recapMoment: moment(3054, 56) })
    await act(async () => {})
    expect(container.querySelector('[data-strip-moment="3054"]')?.className).toContain('lk')
    expect(screen.getByRole('button', { name: 'Play VOD from 0:50:39' })).toBeTruthy()
  })

  it('a bar with no measured minute says "Not measured" and shows no figures or actions', async () => {
    const { container } = renderStrip({
      rollups: [minute(3054, { missing: true })],
      rollup: minute(3054, { missing: true }),
      barMoments: [],
      lockedMomentOffsetSeconds: null,
    })
    await act(async () => {})
    expect(container.querySelector('.bkc-gt')?.textContent).toBe('Not measured')
    expect(container.querySelector('.bkc-s')?.textContent).toBe('Bucket selected')
    expect(screen.getByRole('heading', { level: 2 }).textContent).toContain('Bucket selected: 0:50:54–0:51:54')
    expect(screen.getByRole('region', { name: 'Bucket selected: 0:50:54–0:51:54' })).toBeTruthy()
    expect(container.querySelector('.bkc-fig')).toBeNull()
    expect(container.querySelector('.bkc-hact')).toBeNull()
    expect(container.querySelector('[data-strip-vod-link]')).toBeNull()
    expect(container.querySelector('.bkc-mom')).toBeNull()
    expect(container.querySelector('.mpl')).toBeNull()
  })

  it('says the names are missing, not that chat named none, when the minute counted emote uses (pick 12S, 10-30)', async () => {
    const counted = minute(3054, { emotes: {} })
    const { container } = renderStrip({ rollups: [counted], rollup: counted })
    await act(async () => {})
    expect(container.querySelector('.bkc-emo .bkc-sl')?.textContent).toBe('Top emotesnames not in this update')
    cleanup()
    const none = minute(3054, { totalEmoteCount: 0, seventvEmoteCount: 0, emotes: {} })
    const second = renderStrip({ rollups: [none], rollup: none })
    await act(async () => {})
    expect(second.container.querySelector('.bkc-emo .bkc-sl')?.textContent).toBe('Top emotesnone named in this minute')
  })

  it('shows Zoom to bucket only with a hook', async () => {
    const onZoomToBar = vi.fn()
    renderStrip({ onZoomToBar })
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Zoom to bucket' }))
    expect(onZoomToBar).toHaveBeenCalledTimes(1)
    cleanup()
    renderStrip()
    expect(screen.queryByRole('button', { name: 'Zoom to bucket' })).toBeNull()
  })

  it('says "Bucket selected" and the bucket length once to screen readers: the heading names the region, the state line is hidden', async () => {
    const { container } = renderStrip()
    await act(async () => {})
    expect(container.querySelector('.bkc-s')?.getAttribute('aria-hidden')).toBe('true')
    // one hidden line carries the whole name (no space before the comma); the visible time is not read twice
    expect(screen.getByRole('heading', { level: 2, name: 'Bucket selected: 0:50:54, 1 min' })).toBeTruthy()
    expect(container.querySelector('[data-selected-moment-time]')?.getAttribute('aria-hidden')).toBe('true')
    expect(screen.getByRole('region', { name: 'Bucket selected: 0:50:54, 1 min' })).toBeTruthy()
  })

  it("puts the host's actions in the header row, after Zoom and before close", async () => {
    const onZoomToBar = vi.fn()
    const { container } = renderStrip({ onZoomToBar, actions: <button type="button">Save</button> })
    await act(async () => {})
    const top = container.querySelector('header.bkc-h .bkc-top')!
    expect([...top.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? b.textContent))
      .toEqual(['Zoom to bucket', 'Save', 'Clear selected moment'])
    expect(top.querySelector('.bkc-hact')?.contains(screen.getByRole('button', { name: 'Save' }))).toBe(true)
  })

  it("shows the VOD link as 'Open on Twitch' beside Play (Play already says the time); its name keeps the time", async () => {
    const { container } = renderStrip()
    await act(async () => {})
    const link = screen.getByRole('link', { name: 'Open on Twitch at 0:50:39' })
    expect(link.closest('.mpl-link')?.parentElement?.className).toBe('mpl')
    expect(link.firstChild?.textContent).toBe('Open on Twitch')
    expect(link.querySelector('.sr-only')?.textContent).toBe('at 0:50:39')
    // one footer less: the link is the VOD panel's, not a separate row of actions
    expect(container.querySelector('.bkc-act')).toBeNull()
  })

  it('keeps the time and the figures in the body, then the picture, then the emotes and the moments as rows of their own', async () => {
    const { container } = renderStrip()
    await act(async () => {})
    const body = container.querySelector('.bkc-body')!
    expect([...body.children].map((el) => el.className)).toEqual(['bkc-id', 'bkc-fg'])
    expect([...container.querySelector('.bkc-in')!.children].map((el) => el.className))
      .toEqual(['bkc-h', 'bkc-body', 'bkc-pvw', 'bkc-emo', 'bkc-mom'])
    // the provider split sits on the emotes' label line, for the whole row
    expect(container.querySelector('.bkc-emo > .bkc-eh > .bkc-pv')).not.toBeNull()
  })

  // B1 (11-13, SESSION-MOMENTS-1): what opened the details gets focus back when they close
  function opener(offset?: string) {
    const button = document.createElement('button')
    button.textContent = 'Moment 1 card'
    if (offset) button.setAttribute('data-moment-offset', offset)
    document.body.appendChild(button)
    button.focus()
    return button
  }

  it('B1: gives focus back to the card that opened the details when they close', async () => {
    const card = opener()
    const { unmount } = renderStrip()
    await act(async () => {})
    // details in view (jsdom lays nothing out): focus stays on the card (J1)
    expect(document.activeElement).toBe(card)
    screen.getByRole('button', { name: 'Clear selected moment' }).focus()
    unmount()
    expect(document.activeElement).toBe(card)
    card.remove()
  })

  it('B1: falls back to the Moments row for the same moment when the opener is gone', async () => {
    const card = opener('3054')
    const { unmount } = renderStrip()
    await act(async () => {})
    card.remove()
    const row = document.createElement('button')
    row.setAttribute('data-moment-row', '')
    row.setAttribute('data-moment-offset', '3054')
    document.body.appendChild(row)
    unmount()
    expect(document.activeElement).toBe(row)
    row.remove()
  })

  it('B1: leaves focus alone when it already moved on outside the details', async () => {
    const card = opener()
    const { unmount } = renderStrip()
    await act(async () => {})
    const elsewhere = document.createElement('input')
    document.body.appendChild(elsewhere)
    elsewhere.focus()
    unmount()
    expect(document.activeElement).toBe(elsewhere)
    card.remove()
    elsewhere.remove()
  })

  it('J1: details that open fully off the screen scroll into view and take focus (SESSION-MOMENTS-2)', async () => {
    const scrollBy = vi.fn()
    window.scrollBy = scrollBy as unknown as typeof window.scrollBy
    const below = window.innerHeight + 400
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const r = (top: number, height: number) =>
        ({ top, height, bottom: top + height, left: 0, right: 300, width: 300, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
      return this.classList.contains('bkc--below') ? r(below, 300) : r(0, 0)
    })
    const card = opener()
    const { container } = renderStrip()
    await act(async () => {})
    expect(scrollBy).toHaveBeenCalledWith({ top: below - 8, behavior: 'auto' })
    expect(document.activeElement).toBe(container.querySelector('.bkc--below'))
    card.remove()
  })

  it("G1: a card's Play starts the details player at the moment's lead-in, only for the locked moment (SESSION-MOMENTS-3)", async () => {
    const { container, rerender } = renderStrip({ playRequest: { offsetSeconds: 3060, token: 1 } })
    await act(async () => {})
    expect(container.querySelector('iframe')).toBeNull()
    rerender(stripEl({ playRequest: { offsetSeconds: 3054, token: 2 } }))
    await act(async () => {})
    expect(container.querySelectorAll('iframe')).toHaveLength(1)
    expect(container.querySelector('iframe')?.getAttribute('src'))
      .toBe(`https://player.twitch.tv/?video=v${VOD}&time=50m39s&parent=localhost&autoplay=true`)
  })

  it('plays a picked minute that holds no moment, for Watch it on the busiest one, and no other', async () => {
    const plain = { barMoments: [], lockedMomentOffsetSeconds: null }
    const { container, rerender } = renderStrip({ ...plain, playRequest: { offsetSeconds: 3120, token: 1 } })
    await act(async () => {})
    expect(container.querySelector('iframe')).toBeNull()
    rerender(stripEl({ ...plain, playRequest: { offsetSeconds: 3054, token: 2 } }))
    await act(async () => {})
    expect(container.querySelectorAll('iframe')).toHaveLength(1)
  })

  it('enters with motion only, and scrolls only so far that the plot stays in view', async () => {
    const scrollBy = vi.fn()
    vi.stubGlobal('scrollBy', scrollBy)
    window.scrollBy = scrollBy as unknown as typeof window.scrollBy
    motion.enabled = true
    const { container } = renderStrip()
    expect(container.querySelector('.bkc--below')?.className).toContain('bkc-enter')
    await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))) })
    expect(container.querySelector('.bkc--below')?.className).not.toContain('bkc-enter')
    // jsdom lays nothing out (all rects 0), so nothing to scroll
    expect(scrollBy).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('scrolls only when it opens from the plot, and never past the plot top', () => {
    const scrollBy = vi.fn()
    window.scrollBy = scrollBy as unknown as typeof window.scrollBy
    const rect = (top: number, height: number) =>
      ({ top, height, bottom: top + height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.classList.contains('spc-svg')) return rect(100, 300)
      if (this.classList.contains('bkc--below')) return rect(700, 300)
      return rect(0, 0)
    })
    const page = (strip: boolean) => <div><svg className="spc-svg" />{strip ? stripEl() : null}</div>
    // a Moments-list pick or a #t= link: no plot gesture, no scroll
    const first = render(page(true))
    expect(scrollBy).not.toHaveBeenCalled()
    first.unmount()
    // a click on the plot: scroll toward the strip, stopping 8 px before the plot's top leaves the window
    const { container, rerender } = render(page(false))
    fireEvent.pointerDown(container.querySelector('.spc-svg')!)
    rerender(page(true))
    expect(scrollBy).toHaveBeenCalledTimes(1)
    expect(scrollBy).toHaveBeenCalledWith({ top: 92, behavior: 'auto' })
  })

  it('announces a summary without "× usual"', () => {
    const m = buildSessionBarStrip({
      span: { startSec: 3054, endSec: 3114, levelMinutes: 1 }, rollups: ROWS, startedAt: STARTED, vodLinkState: LINKED,
      moments: [{ rank: 1, moment: moment(3054, 56) }],
    })
    expect(stripSummary(m)).toBe('Bucket selected, 0:50:54. Viewers 19,455. Chat 299 per minute. Emotes 250 per minute. 1 moment.')
  })
})

describe('SelectedMomentCompactCard (session layout v2)', () => {
  it('is named "Selected minute" (call 33): the heading, the region and the summary', async () => {
    const { container } = renderStrip({ layoutV2: true })
    await act(async () => {})
    // the name is said once, inside the heading; the time shows on its own
    expect(container.querySelector('h2 .bkc-s')?.textContent).toBe('Selected minute')
    expect(screen.getByRole('heading', { level: 2, name: 'Selected minute: 0:50:54' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Selected minute: 0:50:54' })).toBeTruthy()
    expect(container.textContent).not.toMatch(/Bucket selected/)
    const m = buildSessionBarStrip({
      span: { startSec: 3054, endSec: 3114, levelMinutes: 1 }, rollups: ROWS, startedAt: STARTED, vodLinkState: LINKED,
      moments: [{ rank: 1, moment: moment(3054, 56) }],
    })
    expect(stripSummary(m, true)).toBe('Selected minute, 0:50:54. Viewers 19,455. Chat 299 per minute. Emotes 250 per minute. Moment #1 is in this minute.')
    const near = buildSessionBarStrip({
      span: { startSec: 2994, endSec: 3054, levelMinutes: 1 }, rollups: ROWS, startedAt: STARTED, vodLinkState: LINKED,
      moments: [], nearestMoment: { rank: 8, moment: moment(2274, 48), gapSec: 720, side: 'before' },
    })
    expect(stripSummary(near, true)).toBe('Selected minute, 0:49:54. Viewers 19,455. Chat 299 per minute. Emotes 250 per minute. No moment in this minute. Nearest: moment #8, 12 min earlier.')
  })

  it('names its zoom in the selection’s words (call 41): "Zoom in to this minute", "Zoom in to these 5 minutes"', async () => {
    const onZoomToBar = vi.fn()
    renderStrip({ layoutV2: true, onZoomToBar })
    await act(async () => {})
    const zoom = screen.getByRole('button', { name: 'Zoom in to this minute' })
    expect(zoom.getAttribute('title')).toBe('Zoom to this minute')
    fireEvent.click(zoom)
    expect(onZoomToBar).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Zoom to bucket' })).toBeNull()
    cleanup()
    renderStrip({ layoutV2: true, onZoomToBar, barSpan: { startMs: START_MS + 3000_000, endMs: START_MS + 3300_000, levelMinutes: 5 } })
    await act(async () => {})
    expect(screen.getByRole('button', { name: 'Zoom in to these 5 minutes' })).toBeTruthy()
  })

  it('a wider bar is "Selected 5 minutes", and a bar with no measured minute keeps the name', async () => {
    const { container } = renderStrip({
      layoutV2: true,
      barSpan: { startMs: START_MS + 3000_000, endMs: START_MS + 3300_000, levelMinutes: 5 },
    })
    await act(async () => {})
    expect(container.querySelector('.bkc-s')?.textContent).toBe('Selected 5 minutes')
    expect(screen.getByRole('heading', { level: 2 }).textContent).toMatch(/^Selected 5 minutes: /)
    cleanup()
    const gap = renderStrip({
      layoutV2: true,
      rollups: [minute(3054, { missing: true })],
      rollup: minute(3054, { missing: true }),
      barMoments: [],
      lockedMomentOffsetSeconds: null,
    })
    await act(async () => {})
    expect(gap.container.querySelector('.bkc-s')?.textContent).toBe('Selected minute')
    expect(screen.getByRole('region', { name: 'Selected minute: 0:50:54' })).toBeTruthy()
  })

  it('prints a minute-only moment at h:mm with no "about" (session review ★A); off keeps "about h:mm:ss"', async () => {
    const many = [moment(3054, 56), moment(3060, 50)].map((m, i) => ({ rank: i + 1, moment: m }))
    const wide = { startMs: START_MS + 3000_000, endMs: START_MS + 3300_000, levelMinutes: 5 }
    const { rerender } = renderStrip({ barMoments: many, barSpan: wide, layoutV2: true, onLockMoment: vi.fn() })
    await act(async () => {})
    const row = screen.getByRole('button', { name: 'Moment 2 at 0:51, Emote spike · score 50' })
    expect(row.textContent).not.toMatch(/about/)
    expect(row.textContent).toContain('0:51')
    expect(row.textContent).not.toContain('0:51:00')
    rerender(stripEl({ barMoments: many, barSpan: wide, onLockMoment: vi.fn() }))
    expect(screen.getByRole('button', { name: 'Moment 2 at about 0:51:00, Emote spike · score 50' }).textContent).toMatch(/about/)
  })
})

describe('SelectedMomentCompactCard ★C2 (session motion, 11 Dec)', () => {
  it('lays the locked minute out in one column: the time row, the band, the moment line, the picture, then its foot', async () => {
    const onClear = vi.fn()
    const { container } = renderStrip({ layoutV2: true, onClear })
    await act(async () => {})
    const card = container.querySelector('[data-selected-moment-card]')!
    expect(card.getAttribute('data-card')).toBe('c2')
    expect(container.querySelector('.bkc--below')).toBeNull()
    expect(container.querySelector('[data-c2-square]')).not.toBeNull()
    expect([...container.querySelectorAll('.c2-fig')].map((el) => [
      el.querySelector('.c2-fl')?.textContent, el.querySelector('.c2-fn')?.textContent,
    ])).toEqual([['Viewers', '19,455'], ['Chat/min', '299'], ['Emotes/min', '250']])
    // the top three of this minute's own emotes
    expect([...container.querySelectorAll('.c2-e')].map((li) => [li.querySelector('.c2-en')?.textContent, li.querySelector('.c2-ec')?.textContent]))
      .toEqual([['HUH', '56/min'], ['LOL', '44/min'], ['LO', '29/min']])
    expect(container.querySelector('[data-c2-moment-line]')?.textContent).toBe('Moment #1 is in this minute')
    // the locked moment plays from its 10 seconds before: the foot says when, and how much lead-in
    expect(container.querySelector('[data-c2-starts]')?.textContent).toBe('Starts 0:50:39 · 10 seconds before')
    expect(container.querySelector('.c2-ld')?.textContent).toBe(' · 10 seconds before')
    expect(screen.getByRole('link', { name: 'Open on Twitch at 0:50:39' })).toBeTruthy()
    // the parts come in order
    const order = ['.c2-h', '.c2-band', '[data-c2-moment-line]', '.c2-pvw', '.c2-pvf']
      .map((sel) => container.querySelector(sel)!)
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    fireEvent.click(screen.getByRole('button', { name: 'Unpin minute' }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })

  it('says no moment is in the minute and offers the nearest as a button that moves the lock; no lead-in words', async () => {
    const onLockMoment = vi.fn()
    const { container } = renderStrip({
      layoutV2: true,
      rollup: ROWS[0]!,
      barSpan: { startMs: START_MS + 2994_000, endMs: START_MS + 3054_000, levelMinutes: 1 },
      barMoments: [],
      nearestMoment: { rank: 8, moment: moment(2274, 48), gapSec: 720, side: 'before' },
      lockedMomentOffsetSeconds: null,
      onLockMoment,
    })
    await act(async () => {})
    const near = container.querySelector<HTMLButtonElement>('button.c2-near')!
    expect(near.textContent).toBe('No moment in this minute · Nearest: #8, 12 min earlier')
    fireEvent.click(near)
    expect(onLockMoment).toHaveBeenCalledWith(2274)
    // a minute plays from its start, VOD clock, with no lead-in
    expect(container.querySelector('[data-c2-starts]')?.textContent).toBe('Starts 0:49:49')
    expect(container.querySelector('.c2-ld')).toBeNull()
  })

  it('names the stream’s busiest minute when no moment is in it, and no other minute (31 Dec, pick 9A)', async () => {
    const props = {
      layoutV2: true, rollup: ROWS[0]!,
      barSpan: { startMs: START_MS + 2994_000, endMs: START_MS + 3054_000, levelMinutes: 1 },
      barMoments: [],
      nearestMoment: { rank: 8, moment: moment(2274, 48), gapSec: 720, side: 'before' as const },
      lockedMomentOffsetSeconds: null, onLockMoment: vi.fn(),
    }
    const line = (view: ReturnType<typeof renderStrip>) => view.container.querySelector('.c2-near')?.textContent
    const view = renderStrip({ ...props, busiestOffsetSeconds: 2994 })
    await act(async () => {})
    expect(line(view)).toBe('Busiest minute of the stream · Nearest: #8, 12 min earlier')
    expect(view.container.textContent).toContain('Busiest minute of the stream. Nearest: moment #8, 12 min earlier.')
    view.unmount()
    // a stream still on can have a busier minute yet
    const live = renderStrip({ ...props, busiestOffsetSeconds: 2994, vodRecording: true })
    await act(async () => {})
    expect(line(live)).toBe('Busiest minute of the stream so far · Nearest: #8, 12 min earlier')
    live.unmount()
    expect(line(renderStrip({ ...props, busiestOffsetSeconds: 3054 }))).toBe('No moment in this minute · Nearest: #8, 12 min earlier')
  })

  it('shows one plain line when the minute names no emotes, and never borrows the nearest moment’s', async () => {
    const counted = minute(2994, { emotes: {} })
    const borrowed = { ...moment(2274, 48), topEmotes: [{ code: 'OMEGALUL', count: 90 }] } as PulseRecapMoment
    const { container } = renderStrip({
      layoutV2: true, rollups: [counted], rollup: counted,
      barSpan: { startMs: START_MS + 2994_000, endMs: START_MS + 3054_000, levelMinutes: 1 },
      barMoments: [], lockedMomentOffsetSeconds: null,
      nearestMoment: { rank: 8, moment: borrowed, gapSec: 720, side: 'before' },
    })
    await act(async () => {})
    expect(container.querySelector('[data-c2-no-emotes]')?.textContent).toBe("Emote names for this minute aren't in this update")
    expect(container.querySelector('.c2-e')).toBeNull()
    expect(container.textContent).not.toMatch(/OMEGALUL/)
    cleanup()
    const none = minute(3054, { totalEmoteCount: 0, seventvEmoteCount: 0, emotes: {} })
    const second = renderStrip({ layoutV2: true, rollups: [none], rollup: none })
    await act(async () => {})
    expect(second.container.querySelector('[data-c2-no-emotes]')?.textContent).toBe('No emotes named in this minute')
  })

  it('a wider bar says its average once, by the time ("5-min avg"); the labels stay short and the summary says "Average"', async () => {
    const { container } = renderStrip({ layoutV2: true, barSpan: { startMs: START_MS + 3000_000, endMs: START_MS + 3300_000, levelMinutes: 5 } })
    await act(async () => {})
    expect(container.querySelector('[data-c2-avg]')?.textContent).toBe('5-min avg')
    expect([...container.querySelectorAll('.c2-fl')].map((el) => el.textContent)).toEqual(['Viewers', 'Chat/min', 'Emotes/min'])
    const m = buildSessionBarStrip({
      span: { startSec: 3000, endSec: 3300, levelMinutes: 5 }, rollups: ROWS, startedAt: STARTED, vodLinkState: LINKED,
      moments: [], averageLabels: true,
    })
    expect(stripSummary(m, true)).toMatch(/Average viewers [\d,]+\. Average chat [\d,]+ per minute\. Average emotes [\d,]+ per minute\./)
    expect(stripSummary(m)).not.toMatch(/Average/)
  })

  it('in the exact minute (no bar) names the ranked moment and still plays it from its lead-in', async () => {
    const { container } = renderStrip({
      layoutV2: true, barSpan: undefined, lockedMomentOffsetSeconds: null,
      barMoments: [{ rank: 4, moment: moment(3054, 56) }], recapMoment: moment(3054, 56),
    })
    await act(async () => {})
    expect(container.querySelector('[data-c2-moment-line]')?.textContent).toBe('Moment #4 is in this minute')
    expect(container.querySelector('[data-c2-starts]')?.textContent).toBe('Starts 0:50:39 · 10 seconds before')
  })

  it('marks the picture busy while its frame loads', async () => {
    let answer: (value: null) => void = () => {}
    getVodStoryboardThumb.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve }))
    const { container } = renderStrip({ layoutV2: true })
    await act(async () => {})
    expect(container.querySelector('.c2-pvw')?.getAttribute('aria-busy')).toBe('true')
    await act(async () => { answer(null) })
    expect(container.querySelector('.c2-pvw')?.hasAttribute('aria-busy')).toBe(false)
  })

  it('keeps the shipped card with the switch off', async () => {
    const { container } = renderStrip()
    await act(async () => {})
    expect(container.querySelector('[data-card="c2"]')).toBeNull()
    expect(container.querySelector('.bkc--below')).not.toBeNull()
  })

  describe('reveal after a pick (audit, 11 Dec)', () => {
    const rect = (top: number, height: number) =>
      ({ top, height, bottom: top + height, left: 0, right: 300, width: 300, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
    let scrollBy: ReturnType<typeof vi.fn>
    let scrollTo: ReturnType<typeof vi.fn>
    // the card's heading at 1200 and its player under it; the page can scroll 5,000 px
    let openerTop = 1000
    const layout = (top: number) => { openerTop = top }
    function railCard(replay?: { name: string; end: number }[]) {
      const button = document.createElement('button')
      button.setAttribute('data-test-opener', '')
      if (replay) {
        button.className = 'ssr-rc'
        ;(button as unknown as { getAnimations: () => unknown[] }).getAnimations = () => replay.map(({ name, end }) => ({
          animationName: name, playState: 'running', currentTime: 0, effect: { getComputedTiming: () => ({ endTime: end }) },
        }))
      }
      document.body.appendChild(button)
      button.focus()
      return button
    }
    beforeEach(() => {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        if (this.tagName === 'H2' && this.closest('.bkc--c2')) return rect(1200, 30)
        if (this.hasAttribute('data-moment-vod-panel')) return rect(1240, 300)
        if (this.hasAttribute('data-test-opener')) return rect(openerTop, 100)
        return rect(0, 0)
      })
      // well past the other tests' plot presses (a press on the plot in the last second scrolls another way)
      const now = performance.now.bind(performance)
      vi.spyOn(performance, 'now').mockImplementation(() => now() + 60_000)
      // Instant scrolling updates the opener rectangle before focus is checked.
      scrollBy = vi.fn(({ top, behavior }: ScrollToOptions) => {
        if (behavior === 'auto') openerTop -= top ?? 0
      })
      scrollTo = vi.fn()
      window.scrollBy = scrollBy as unknown as typeof window.scrollBy
      window.scrollTo = scrollTo as unknown as typeof window.scrollTo
      Object.defineProperty(document.documentElement, 'scrollHeight', { value: 5000, configurable: true })
    })
    afterEach(() => {
      Reflect.deleteProperty(document.documentElement, 'scrollHeight')
      document.querySelectorAll('[data-test-opener]').forEach((el) => el.remove())
      vi.useRealTimers()
    })

    it('moves focus to the card when the scroll takes the opener off the screen, and keeps it on an opener that stays', async () => {
      layout(600)
      const gone = railCard()
      const first = renderStrip({ layoutV2: true, revealPlayer: true })
      await act(async () => {})
      // the least scroll that shows the heading and the player: the player's foot to 8 px above the window's foot
      expect(scrollBy).toHaveBeenCalledWith({ top: 1540 - (window.innerHeight - 8), behavior: 'auto' })
      expect(document.activeElement).toBe(first.container.querySelector('.bkc--c2'))
      first.unmount()
      gone.remove()
      layout(1000)
      const stays = railCard()
      renderStrip({ layoutV2: true, revealPlayer: true })
      await act(async () => {})
      expect(document.activeElement).toBe(stays)
    })

    it("waits for a rail card's replay (not its ping) before the page moves, and Esc in the wait cancels the move", async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }) // only the timers: a faked clock would start at 0, before an earlier test's plot press
      motion.enabled = true
      layout(300) // on the screen: a card pushed off it has nothing to watch, so it doesn't wait
      railCard([{ name: 'sspk-draw', end: 560 }, { name: 'sspk-fade', end: 820 }, { name: 'sspk-ping', end: 1140 }])
      const first = renderStrip({ layoutV2: true, revealPlayer: true })
      await act(async () => {})
      await act(async () => { vi.advanceTimersByTime(810) })
      expect(scrollBy).not.toHaveBeenCalled()
      await act(async () => { vi.advanceTimersByTime(20) })
      expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'smooth' }))
      first.unmount()
      scrollBy.mockClear()
      document.querySelectorAll('[data-test-opener]').forEach((el) => el.remove())
      railCard([{ name: 'sspk-draw', end: 560 }])
      renderStrip({ layoutV2: true, revealPlayer: true })
      await act(async () => {})
      fireEvent.keyDown(window, { key: 'Escape' })
      await act(async () => { vi.advanceTimersByTime(1000) })
      expect(scrollBy).not.toHaveBeenCalled()
    })

    it('reveals at once with reduced motion, and a key during the smooth scroll stops it where it is', async () => {
      layout(1000)
      railCard([{ name: 'sspk-draw', end: 560 }])
      const first = renderStrip({ layoutV2: true, revealPlayer: true })
      await act(async () => {})
      expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto' }))
      first.unmount()
      scrollBy.mockClear()
      motion.enabled = true
      document.querySelectorAll('[data-test-opener]').forEach((el) => el.remove())
      railCard() // not a rail card: no wait
      renderStrip({ layoutV2: true, revealPlayer: true })
      await act(async () => {})
      expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'smooth' }))
      fireEvent.keyDown(window, { key: 'Escape' })
      expect(scrollTo).toHaveBeenCalledWith({ top: window.scrollY, behavior: 'instant' })
    })
  })

  it('Copy link shows a check while the link is copied', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<CopyMomentLink seconds={3054} />)
    const button = screen.getByRole('button', { name: 'Copy link' })
    expect(button.querySelector('[data-copy-icon]')?.getAttribute('data-copy-icon')).toBe('link')
    await act(async () => { fireEvent.click(button) })
    expect(button.textContent).toBe('Copied')
    expect(button.querySelector('[data-copy-icon]')?.getAttribute('data-copy-icon')).toBe('check')
    expect(window.location.hash).toBe('#t=3054')
  })
})
