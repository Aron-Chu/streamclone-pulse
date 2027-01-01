import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { VodFrame } from '../../utils/vodFrames.ts'
import {
  frameChip,
  MomentVodPanel,
  twitchPlayerReady,
  VOD_PICTURE_SETTLE_MS,
  VOD_PLAYER_FAIL_MS,
} from './MomentVodPanel.tsx'
import { previewMissLine } from './MomentPreviewTile.tsx'

// L1, picture first (session motion board, 11 Dec). Made-up VOD and sheet only.
const VOD = '1234567890'
const sheet = (name: string, fromSec: number | null = null): VodFrame => ({
  sheetUrl: `https://sheets.example.test/${name}.jpg`,
  sheetWidth: 1600,
  sheetHeight: 900,
  cropX: 320,
  cropY: 180,
  cropW: 320,
  cropH: 180,
  fromSec,
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const panel = (props: Partial<Parameters<typeof MomentVodPanel>[0]> = {}) => (
  <MomentVodPanel
    vodId={VOD}
    playAt={3039}
    playVerb="Play from"
    frame={sheet('a')}
    subject="minute"
    hostname={() => 'localhost'}
    preview
    pictureFirst
    {...props}
  />
)

/** Lets the picture's decode promise settle. */
const settle = () => act(async () => {})
const advance = (ms: number) => act(() => {
  vi.advanceTimersByTime(ms)
})
const box = (c: HTMLElement) => c.querySelector('.mpl-box') as HTMLElement
const said = (c: HTMLElement) => c.querySelector('[aria-live]')?.textContent ?? null

function sayReady(c: HTMLElement, data: unknown = { eventName: 'ready', namespace: 'twitch-embed' }, origin = 'https://player.twitch.tv') {
  const source = (c.querySelector('iframe') as HTMLIFrameElement).contentWindow
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { origin, source, data }))
  })
}

describe('MomentVodPanel pictureFirst (L1)', () => {
  it('is off by default: the box stays as shipped', () => {
    vi.useFakeTimers()
    const { container } = render(panel({ pictureFirst: undefined, frame: null }))
    expect(container.querySelector('.mpl-pf')).toBeNull()
    expect(container.querySelector('[data-preview-tile="waiting"]')).not.toBeNull()
  })

  it('shows the picture at once with its chip and Play, then prepares the paused player once the pick holds still', async () => {
    vi.useFakeTimers()
    const before = document.activeElement
    const { container } = render(panel())
    await settle()
    const pic = container.querySelector('.mpl-pf-pic.on') as HTMLElement
    expect(pic.style.backgroundImage).toContain('sheets.example.test/a.jpg')
    expect(container.querySelector('[data-preview-chip]')?.textContent).toBe('Preview frame')
    expect(screen.getByRole('button', { name: 'Play from 0:50:39' })).toBeTruthy()
    expect(container.querySelector('iframe')).toBeNull()
    expect(box(container).getAttribute('aria-busy')).toBe('true')
    expect(box(container).getAttribute('data-player-state')).toBe('idle')
    advance(VOD_PICTURE_SETTLE_MS - 1)
    expect(container.querySelector('iframe')).toBeNull()
    advance(1)
    const frame = container.querySelector('iframe')
    expect(frame?.getAttribute('src')).toBe('https://player.twitch.tv/?video=v1234567890&time=50m39s&parent=localhost&autoplay=false')
    expect(frame?.getAttribute('data-vod-player')).toBe('preview')
    expect(frame?.getAttribute('data-vod-player-mounted')).toBe('true')
    expect(container.querySelector('.mpl-pf-spin.small')).not.toBeNull()
    expect(container.querySelector('.mpl-pf-ply.on')).toBeNull()
    expect(screen.getByRole('button', { name: 'Play from 0:50:39' })).toBeTruthy()
    expect(document.activeElement).toBe(before)
  })

  it('a newer pick cancels the wait, and keeps the old picture until the new one is in', async () => {
    vi.useFakeTimers()
    const { container, rerender } = render(panel())
    await settle()
    advance(VOD_PICTURE_SETTLE_MS - 100)
    rerender(panel({ playAt: 3099, frame: null, loading: true }))
    await settle()
    expect((container.querySelector('.mpl-pf-pic.on') as HTMLElement).style.backgroundImage).toContain('a.jpg')
    expect(container.querySelector('[data-preview-chip]')).not.toBeNull()
    advance(VOD_PICTURE_SETTLE_MS - 1)
    expect(container.querySelector('iframe')).toBeNull()
    rerender(panel({ playAt: 3099, frame: sheet('b') }))
    await settle()
    expect((container.querySelector('.mpl-pf-pic.on') as HTMLElement).style.backgroundImage).toContain('b.jpg')
    advance(1)
    expect(container.querySelector('iframe')?.getAttribute('src')).toContain('time=51m39s')
  })

  it('a move to another minute fades the showing player out over the picture, then drops it', async () => {
    vi.useFakeTimers()
    const { container, rerender } = render(panel())
    await settle()
    advance(VOD_PICTURE_SETTLE_MS)
    sayReady(container)
    expect(box(container).getAttribute('data-player-state')).toBe('ready')
    rerender(panel({ playAt: 3099 }))
    await settle()
    // still mounted, as it was (same src), but hidden, inert and no longer the box's player
    const leaving = container.querySelector('iframe')
    expect(leaving?.getAttribute('data-vod-player')).toBe('leaving')
    expect(leaving?.getAttribute('src')).toContain('time=50m39s')
    expect(leaving?.hasAttribute('data-vod-player-mounted')).toBe(false)
    expect(container.querySelector('.mpl-pf-ply.on')).toBeNull()
    expect(box(container).getAttribute('data-player-state')).toBe('idle')
    expect(container.querySelector('.mpl-pf-pic.on')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Play from 0:51:39' })).toBeTruthy()
    advance(120)
    expect(container.querySelector('iframe')).toBeNull()
  })

  it('dims the last minute\'s picture while this minute\'s is asked for and decoded, never for the same picture', async () => {
    vi.useFakeTimers()
    const { container, rerender } = render(panel())
    await settle()
    const pic = () => container.querySelector('.mpl-pf-pic') as HTMLElement
    expect(pic().classList.contains('held')).toBe(false)
    rerender(panel({ playAt: 3099, frame: null, loading: true }))
    expect(pic().classList.contains('held')).toBe(true)
    expect(pic().classList.contains('on')).toBe(true)
    rerender(panel({ playAt: 3099, frame: sheet('c') }))
    expect(pic().classList.contains('held')).toBe(true)
    await settle()
    expect(pic().classList.contains('held')).toBe(false)
    expect(pic().style.backgroundImage).toContain('c.jpg')
    rerender(panel({ playAt: 3159, frame: sheet('c') }))
    expect(pic().classList.contains('held')).toBe(false)
  })

  it('moves focus to the box when Play goes away on its own as the prepared player shows', () => {
    vi.useFakeTimers()
    const { container } = render(panel())
    advance(VOD_PICTURE_SETTLE_MS)
    const play = screen.getByRole('button', { name: 'Play from 0:50:39' })
    play.focus()
    expect(document.activeElement).toBe(play)
    sayReady(container)
    expect(screen.queryByRole('button', { name: /Play from/ })).toBeNull()
    expect(document.activeElement).toBe(box(container))
  })

  it('moves focus to Retry when Play goes away because the player didn\'t load', () => {
    vi.useFakeTimers()
    const { container } = render(panel())
    advance(VOD_PICTURE_SETTLE_MS)
    screen.getByRole('button', { name: 'Play from 0:50:39' }).focus()
    advance(VOD_PLAYER_FAIL_MS)
    expect(box(container).getAttribute('data-player-state')).toBe('failed')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Retry' }))
  })

  it('leaves focus alone when Play goes away without it', () => {
    vi.useFakeTimers()
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    const { container } = render(panel())
    advance(VOD_PICTURE_SETTLE_MS)
    sayReady(container)
    expect(document.activeElement).toBe(outside)
    outside.remove()
  })

  it('fades the player in only when Twitch\'s player says it is ready, then hands over to its controls', () => {
    vi.useFakeTimers()
    const { container } = render(panel())
    advance(VOD_PICTURE_SETTLE_MS)
    sayReady(container, { eventName: 'ready' }, 'https://evil.example.test')
    sayReady(container, { eventName: 'UPDATE_STATE', params: { playback: 'Idle' } })
    expect(box(container).getAttribute('data-player-state')).toBe('loading')
    sayReady(container, JSON.stringify({ eventName: 'UPDATE_STATE', params: { playback: 'Ready' } }))
    expect(box(container).getAttribute('data-player-state')).toBe('ready')
    expect(box(container).getAttribute('data-preview-tile')).toBe('preview')
    expect(box(container).getAttribute('aria-busy')).toBe('false')
    expect(container.querySelector('.mpl-pf-ply.on')).not.toBeNull()
    expect(container.querySelector('.mpl-pf-spin')).toBeNull()
    expect(screen.queryByRole('button', { name: /Play from/ })).toBeNull()
  })

  it('Play starts the playing player at once with the spinner in the middle and focus in the box', async () => {
    vi.useFakeTimers()
    const { container } = render(panel({ preview: false }))
    await settle()
    advance(VOD_PICTURE_SETTLE_MS * 4)
    expect(container.querySelector('iframe')).toBeNull()
    expect(box(container).getAttribute('aria-busy')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'Play from 0:50:39' }))
    const frame = container.querySelector('iframe')
    expect(frame?.getAttribute('src')).toBe('https://player.twitch.tv/?video=v1234567890&time=50m39s&parent=localhost&autoplay=true')
    expect(frame?.getAttribute('data-vod-player')).toBe('playing')
    expect(container.querySelector('.mpl-pf-spin')?.classList.contains('small')).toBe(false)
    expect(box(container).getAttribute('aria-busy')).toBe('true')
    expect(screen.queryByRole('button', { name: /Play from/ })).toBeNull()
    expect(document.activeElement).toBe(box(container))
    sayReady(container)
    expect(box(container).getAttribute('data-preview-tile')).toBe('playing')
    expect(said(container)).toBe('Playing from 0:50:39.')
  })

  it('a player that never says ready leaves the picture with "The player didn\'t load" and Retry', async () => {
    vi.useFakeTimers()
    const { container } = render(panel({ preview: false }))
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Play from 0:50:39' }))
    const first = container.querySelector('iframe')
    advance(VOD_PLAYER_FAIL_MS)
    expect(box(container).getAttribute('data-player-state')).toBe('failed')
    expect(box(container).getAttribute('aria-busy')).toBe('false')
    expect(container.querySelector('[data-player-failed]')?.textContent).toContain("The player didn't load")
    expect(container.querySelector('.mpl-pf-pic.on')).not.toBeNull()
    expect(said(container)).toBe("The player didn't load. Retry.")
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    const second = container.querySelector('iframe')
    expect(second).not.toBe(first)
    expect(second?.getAttribute('src')).toContain('autoplay=true')
    expect(box(container).getAttribute('data-player-state')).toBe('loading')
    expect(said(container)).toBe('')
  })

  it('names Open on Twitch in the failure line when the link is there, and a late ready still brings the player in', () => {
    vi.useFakeTimers()
    const { container } = render(panel({ link: <a href="https://www.twitch.tv/videos/1234567890">Open on Twitch</a> }))
    advance(VOD_PICTURE_SETTLE_MS)
    advance(VOD_PLAYER_FAIL_MS)
    expect(said(container)).toBe("The player didn't load. Retry, or use Open on Twitch.")
    screen.getByRole('button', { name: 'Retry' }).focus()
    sayReady(container)
    advance(32)
    expect(document.activeElement).toBe(box(container))
    expect(box(container).getAttribute('data-player-state')).toBe('ready')
  })

  it('a moment card\'s Play (autoPlayToken) starts it playing without the wait', () => {
    vi.useFakeTimers()
    const { container, rerender } = render(panel())
    rerender(panel({ autoPlayToken: 1 }))
    const frame = container.querySelector('iframe')
    expect(frame?.getAttribute('data-vod-player')).toBe('playing')
    expect(frame?.getAttribute('src')).toContain('autoplay=true')
  })

  it('opens the VOD in a new tab without a hostname, and prepares nothing', () => {
    vi.useFakeTimers()
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const { container } = render(panel({ hostname: () => '' }))
    advance(VOD_PICTURE_SETTLE_MS * 4)
    expect(container.querySelector('iframe')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Play from 0:50:39' }))
    expect(open).toHaveBeenCalledWith('https://www.twitch.tv/videos/1234567890?t=50m39s', '_blank', 'noopener')
    expect(container.querySelector('iframe')).toBeNull()
  })

  it('with no picture, a plain box with the reason, never a black one', async () => {
    const { container, rerender } = render(panel({ frame: null, recording: false }))
    await settle()
    expect(container.querySelector('.mpl-pf-pic.on.none')).not.toBeNull()
    expect(container.querySelector('[data-preview-chip]')?.textContent).toBe(previewMissLine({ recording: false }))
    // while the stream is on there is no picture to expect, so no reason either
    rerender(panel({ frame: null, recording: true }))
    expect(container.querySelector('.mpl-pf-pic.on.none')).not.toBeNull()
    expect(container.querySelector('[data-preview-chip]')).toBeNull()
  })

  it('without a VOD time it falls back to the shipped tile and its message', () => {
    render(panel({ playAt: null, message: "This minute isn't in the VOD yet." }))
    expect(document.querySelector('.mpl-pf')).toBeNull()
    expect(screen.getByText("This minute isn't in the VOD yet.")).toBeTruthy()
  })
})

describe('pictureFirst helpers', () => {
  it('reads Twitch player messages as ready only past Idle', () => {
    expect(twitchPlayerReady({ eventName: 'ready', namespace: 'twitch-embed' })).toBe(true)
    expect(twitchPlayerReady({ eventName: 'video.ready' })).toBe(true)
    expect(twitchPlayerReady(JSON.stringify({ eventName: 'UPDATE_STATE', params: { playback: 'Playing' } }))).toBe(true)
    expect(twitchPlayerReady({ eventName: 'UPDATE_STATE', params: { playback: 'Idle' } })).toBe(false)
    expect(twitchPlayerReady({ eventName: 'seek' })).toBe(false)
    expect(twitchPlayerReady('not json')).toBe(false)
    expect(twitchPlayerReady(null)).toBe(false)
  })

  it('gives the chip the frame\'s own time when the answer says it', () => {
    expect(frameChip(sheet('a'))).toBe('Preview frame')
    expect(frameChip(sheet('a', 3030.6))).toBe('Preview frame · 0:50:30')
  })
})
