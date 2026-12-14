// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { isSenderAuthorizedForMessage } from '../src/background/pulseBroadcastTargets.ts'
import { openReplayClip, pressAtReplay } from '../src/background/vodClip.ts'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  document.body.replaceChildren()
})

describe('Clip via VOD', () => {
  it('accepts a replay and integer time, never a caller-provided destination', () => {
    const message = { type: 'CLIP_REPLAY', login: 'fixturechan', vodId: '123', seconds: 0 }
    expect(parseBackgroundRequest(message)).toEqual(message)
    for (const bad of [{ url: 'https://example.com' }, { seconds: -1 }, { seconds: 1.5 }, { seconds: NaN }, { vodId: '123/x' }, { login: '' }]) {
      expect(parseBackgroundRequest({ ...message, ...bad })).toBeNull()
    }
  })

  it('binds the source channel or replay to a top-frame request', () => {
    const can = (path: string, frameId = 0) => isSenderAuthorizedForMessage('CLIP_REPLAY', 'fixturechan',
      { id: 'ext', frameId, tab: { url: 'https://www.twitch.tv/' + path } }, 'ext', '123')
    expect(can('fixturechan')).toBe(true)
    expect(can('videos/123')).toBe(true)
    expect(can('videos/456')).toBe(false)
    expect(can('fixturechan', 1)).toBe(false)
    expect(can('other')).toBe(false)
  })

  it('does not inject on a redirect', async () => {
    const executeScript = vi.fn()
    vi.stubGlobal('chrome', {
      tabs: { create: async () => ({ id: 4 }), get: async () => ({ url: 'https://www.twitch.tv/videos/456' }) },
      scripting: { executeScript },
    })
    const first = openReplayClip('123', 82)
    expect(openReplayClip('123', 82)).toBe(first)
    expect(await first).toBe(false)
    const retry = openReplayClip('123', 82)
    expect(retry).not.toBe(first)
    expect(await retry).toBe(false)
    expect(executeScript).not.toHaveBeenCalled()
  })

  it.each(['disabled', 'ad', 'signed out', 'changed replay', 'already editing', 'wrong time', 'seeking', 'foreign player', 'ambiguous players', 'settings only', 'collapsed button', 'nonfinite time'])('does not press when %s', async state => {
    vi.useFakeTimers()
    vi.stubGlobal('location', { origin: 'https://www.twitch.tv', pathname: '/videos/123' })
    const press = vi.fn()
    vi.stubGlobal('__pulseClipPress', press)
    document.body.innerHTML = '<div class="video-player"><video></video><button aria-label="Clip (alt+x)">Clip</button></div>'
    const video = document.querySelector('video')!
    const control = document.querySelector('button')!
    Object.defineProperties(video, { offsetWidth: { value: 640 }, offsetHeight: { value: 360 },
      duration: { value: 3600 }, readyState: { value: 4 }, seeking: { value: state === 'seeking' }, currentTime: { value: state === 'wrong time' ? 990 : state === 'nonfinite time' ? NaN : 100 } })
    Object.defineProperties(control, { offsetWidth: { value: 80 }, offsetHeight: { value: state === 'collapsed button' ? 0 : 26 } })
    if (state === 'foreign player') {
      const other = document.createElement('button')
      other.dataset.aTarget = 'player-clip-button'
      document.body.prepend(other)
      control.remove()
    }
    if (state === 'ambiguous players') {
      const other = video.cloneNode() as HTMLVideoElement
      Object.defineProperties(other, { offsetWidth: { value: 320 }, offsetHeight: { value: 180 } })
      video.after(other)
    }
    if (state === 'settings only') control.setAttribute('aria-label', 'Clip settings')
    if (state === 'disabled') control.disabled = true
    if (state === 'ad') control.dataset.aTarget = 'video-ad-label'
    if (state === 'already editing') control.dataset.aTarget = 'clip-title-input'
    if (state === 'signed out') { control.dataset.aTarget = 'login-button'; control.removeAttribute('aria-label') }
    const pending = pressAtReplay(state === 'changed replay' ? '456' : '123', 100)
    await vi.advanceTimersByTimeAsync(state === 'disabled' || state === 'signed out' ? 4000 : 26000)
    expect(await pending).toBe(false)
    expect(press).not.toHaveBeenCalled()
    if (state === 'disabled') expect(document.body.textContent).toContain('disabled')
    if (state === 'signed out') expect(document.body.textContent).toContain('Sign in')
  })

  it('waits for a temporarily disabled button and reports success only after the editor is visible', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('location', { origin: 'https://www.twitch.tv', pathname: '/videos/123' })
    document.body.innerHTML = '<div class="video-player"><video></video><button aria-label="Clip (alt+x)" disabled>Clip</button></div>'
    const v = document.querySelector('video')!
    const b = document.querySelector('button')!
    Object.defineProperties(v, { offsetWidth: { value: 640 }, offsetHeight: { value: 360 },
      duration: { value: 3600 }, readyState: { value: 4 }, currentTime: { value: 100 } })
    Object.defineProperties(b, { offsetWidth: { value: 80 }, offsetHeight: { value: 26 } })
    const press = vi.fn()
    vi.stubGlobal('__pulseClipPress', press)
    const result = pressAtReplay('123', 100)
    await vi.advanceTimersByTimeAsync(1100)
    expect(press).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('0:01:40')
    b.disabled = false
    const stale = document.createElement('button')
    stale.dataset.aTarget = 'player-clip-button'
    stale.hidden = true
    document.body.prepend(stale)
    await vi.advanceTimersByTimeAsync(600)
    expect(press).toHaveBeenCalledTimes(1)
    expect(press).toHaveBeenCalledWith(expect.any(Function), b)
    const close = document.createElement('button')
    close.setAttribute('aria-label', 'Close Clip Editor Popup')
    Object.defineProperty(close, 'offsetWidth', { value: 32 })
    document.body.append(close)
    await vi.advanceTimersByTimeAsync(200)
    expect(await result).toBe(true)
    expect(press).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[role=status]')).toBeNull()
  })

  it('shows help if Twitch ignores the press, with no automatic second press', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('location', { origin: 'https://www.twitch.tv', pathname: '/videos/123' })
    document.body.innerHTML = '<div class="video-player"><video></video><button data-a-target="player-clip-button">Clip</button></div>'
    Object.defineProperties(document.querySelector('video')!, {
      offsetWidth: { value: 640 }, offsetHeight: { value: 360 }, duration: { value: 3600 },
      readyState: { value: 4 }, currentTime: { value: 100 },
    })
    Object.defineProperties(document.querySelector('button')!, { offsetWidth: { value: 80 }, offsetHeight: { value: 26 } })
    const press = vi.fn()
    vi.stubGlobal('__pulseClipPress', press)
    const result = pressAtReplay('123', 100)
    await vi.advanceTimersByTimeAsync(8300)
    expect(await result).toBe(false)
    expect(press).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[role=status]')?.textContent).toContain('0:01:40 and press Alt+X')
    await vi.advanceTimersByTimeAsync(10000)
    expect(document.querySelector('[role=status]')).toBeNull()
    expect(press).toHaveBeenCalledTimes(1)
  })
})
