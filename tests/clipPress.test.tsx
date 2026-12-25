// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  centreClipEditor,
  CLIP_HOLD_MS,
  CLIP_NOTE_MISSING,
  CLIP_NOTE_OFF,
  CLIP_NOTE_PRESSED,
  CLIP_NOTE_SIGNED_OUT,
  createClipPresser,
  findTwitchClipButton,
  resolveTwitchClipTarget,
  pressTwitchClip,
} from '../src/content/clipPressCore.ts'
import type { ClipPressNote, ShowClipNote } from '../src/shared/clipPressContract.ts'
import { HOSTED_CHUNK_FILES } from '../src/background/injectChunk.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { PulseActionBar } from '../src/ui/PulseActionBar.tsx'
import { useClipPress } from '../src/ui/useClipPress.ts'
import { shadowStyles } from '../src/ui/theme.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * Clip button board (picked 10 Dec 2026): the bar's Clip button presses
 * Twitch's own Clip control on the viewer's click and says only what it did.
 */
const page = (html: string) => {
  document.body.innerHTML = html
  const clicks = { count: 0 }
  document.body.querySelector('button')?.addEventListener('click', () => { clicks.count += 1 })
  return clicks
}
const PLAYER = '<div data-a-target="video-player"><button data-a-target="player-clip-button" aria-label="Clip (alt+x)"></button></div>'

// jsdom does not lay out buttons. Model a rendered control by default and
// mark collapsed copies explicitly. Real layout is covered in Chromium.
beforeEach(() => {
  for (const prop of ['offsetWidth', 'offsetHeight'] as const) {
    vi.spyOn(HTMLButtonElement.prototype, prop, 'get').mockImplementation(function (this: HTMLButtonElement) {
      return this.dataset.collapsed ? 0 : 30
    })
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe("pressing Twitch's own Clip control", () => {
  it('presses the player Clip button once and says only that it pressed', () => {
    const clicks = page(PLAYER)
    expect(pressTwitchClip(document, resolveTwitchClipTarget(document))).toEqual({ text: CLIP_NOTE_PRESSED })
    expect(clicks.count).toBe(1)
    expect(CLIP_NOTE_PRESSED).toBe("Pressed Twitch's Clip button")
  })

  it('finds a button named Clip inside the player when Twitch drops its target', () => {
    const clicks = page('<div class="video-player"><button aria-label="Clip (alt+x)"></button></div>')
    expect(pressTwitchClip(document, resolveTwitchClipTarget(document)).text).toBe(CLIP_NOTE_PRESSED)
    expect(clicks.count).toBe(1)
  })

  it('ignores a stale player and non-button targets without mistaking Clip settings for Clip', () => {
    page('<div data-a-target="player-clip-button"></div><section hidden>' + PLAYER + '</section>'
      + '<div class="video-player"><button aria-label="Clip settings"></button></div>' + PLAYER)
    const active = document.body.lastElementChild!.querySelector('button')!
    expect(findTwitchClipButton(document)).toBe(active)
    active.remove()
    expect(findTwitchClipButton(document)).toBeNull()
    page(PLAYER + PLAYER)
    expect(findTwitchClipButton(document)).toBeNull()
  })

  it('ignores a collapsed duplicate while Twitch fades the usable controls', () => {
    page(PLAYER)
    const real = document.querySelector('button')!
    real.style.opacity = '0'
    real.setAttribute('aria-hidden', 'true')
    const copy = real.cloneNode() as HTMLButtonElement
    copy.dataset.collapsed = 'yes'
    real.before(copy)
    expect(findTwitchClipButton(document)).toBe(real)
    real.remove()
    expect(findTwitchClipButton(document)).toBeNull()
  })

  it('never presses a Clip-named button outside the player', () => {
    const clicks = page('<nav><button aria-label="Clips"></button></nav>')
    expect(findTwitchClipButton(document)).toBeNull()
    expect(pressTwitchClip(document, resolveTwitchClipTarget(document))).toEqual({ text: CLIP_NOTE_MISSING, warn: true, stay: true })
    expect(clicks.count).toBe(0)
  })

  it.each([
    ['disabled', '<button data-a-target="player-clip-button" disabled></button>'],
    ['aria-disabled', '<button data-a-target="player-clip-button" aria-disabled="true"></button>'],
  ])('does not press a button that is off (%s) and does not say Pressed', (_name, html) => {
    const clicks = page('<div class="video-player">' + html + '</div>')
    expect(pressTwitchClip(document, resolveTwitchClipTarget(document))).toEqual({ text: CLIP_NOTE_OFF, warn: true })
    expect(clicks.count).toBe(0)
  })

  it('names the shortcut when the button is not on the page, and that line stays', () => {
    page('<div data-a-target="video-player"></div>')
    expect(pressTwitchClip(document, resolveTwitchClipTarget(document))).toEqual({ text: "Couldn't find Twitch's Clip button. Press Alt+X in the player.", warn: true, stay: true })
  })

  it('tells a signed-out viewer to sign in, since Twitch draws no Clip button and Alt+X needs sign-in too', () => {
    const clicks = page('<nav><button data-a-target="login-button">Log In</button></nav><div data-a-target="video-player"></div>')
    expect(pressTwitchClip(document, resolveTwitchClipTarget(document))).toEqual({ text: 'Sign in to Twitch to clip', warn: true, stay: true })
    expect(CLIP_NOTE_SIGNED_OUT).toBe('Sign in to Twitch to clip')
    expect(clicks.count).toBe(0)
  })

  it('presses Twitch\'s Clip button when one is there, whatever the top bar says', () => {
    document.body.innerHTML = `<nav><button data-a-target="login-button">Log In</button></nav>${PLAYER}`
    let pressed = 0
    document.querySelector('[data-a-target="player-clip-button"]')?.addEventListener('click', () => { pressed += 1 })
    expect(pressTwitchClip(document, resolveTwitchClipTarget(document))).toEqual({ text: CLIP_NOTE_PRESSED })
    expect(pressed).toBe(1)
  })
})

describe('one press at a time', () => {
  beforeEach(() => { vi.useFakeTimers() })

  it('presses once per five seconds and clears its note after five', () => {
    const clicks = page(PLAYER)
    const shown: Array<ClipPressNote | null> = []
    const press = createClipPresser(document)
    press(note => shown.push(note), resolveTwitchClipTarget(document))
    expect(clicks.count).toBe(1)
    expect(shown).toEqual([{ text: CLIP_NOTE_PRESSED }])

    // An impatient second press inside the five seconds is ignored and the note stays.
    vi.advanceTimersByTime(CLIP_HOLD_MS - 1000)
    press(note => shown.push(note), resolveTwitchClipTarget(document))
    expect(clicks.count).toBe(1)
    expect(shown).toHaveLength(1)

    vi.advanceTimersByTime(1000)
    expect(shown).toEqual([{ text: CLIP_NOTE_PRESSED }, null])
    press(note => shown.push(note), resolveTwitchClipTarget(document))
    expect(clicks.count).toBe(2)
  })

  it('keeps a line that asks the viewer to act until the next press', () => {
    page('<div data-a-target="video-player"></div>')
    const shown: Array<ClipPressNote | null> = []
    const press = createClipPresser(document)
    press(note => shown.push(note), resolveTwitchClipTarget(document))
    vi.advanceTimersByTime(CLIP_HOLD_MS * 3)
    expect(shown).toEqual([{ text: CLIP_NOTE_MISSING, warn: true, stay: true }])
    document.body.innerHTML = PLAYER
    press(note => shown.push(note), resolveTwitchClipTarget(document))
    expect(shown.at(-1)).toEqual({ text: CLIP_NOTE_PRESSED })
  })
})

describe("Twitch's clip editor", () => {
  beforeEach(() => { vi.useFakeTimers() })
  function shell(html: string) {
    const el = document.createElement('div')
    el.setAttribute('role', 'dialog')
    el.innerHTML = html
    el.showPopover = vi.fn()
    Object.defineProperty(el, 'offsetWidth', { get: () => el.hidden ? 0 : 360 })
    el.getBoundingClientRect = () => new DOMRect(640, 120, 360, 300)
    document.body.append(el)
    return el
  }

  it('waits past unrelated dialogs and centers the visible editor in the viewport', () => {
    const other = shell('Preferences<input placeholder="Add a title">')
    const editor = shell('<input placeholder="Add a title (required)">')
    editor.hidden = true
    centreClipEditor(document)
    vi.advanceTimersByTime(800)
    expect(editor.showPopover).not.toHaveBeenCalled()
    editor.hidden = false
    vi.advanceTimersByTime(200)
    expect(other.showPopover).not.toHaveBeenCalled()
    expect(editor.popover).toBe('manual')
    expect(editor.showPopover).toHaveBeenCalledOnce()
    expect(editor.style.translate).toBe('-308px 114px')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('leaves an already open or dragged editor in place on a second request', () => {
    centreClipEditor(document)
    const editor = shell('')
    editor.setAttribute('aria-label', 'Create Clip')
    vi.advanceTimersByTime(200)
    editor.style.transform = 'translate(-200px, 90px)'
    centreClipEditor(document)
    vi.advanceTimersByTime(200)
    expect(editor.showPopover).toHaveBeenCalledOnce()
    expect(editor.style.transform).toBe('translate(-200px, 90px)')
  })

  it('never lifts a visible Twitch editor that predates the Pulse press', () => {
    page(PLAYER)
    const editor = shell('<input data-a-target="clip-title-input">')
    pressTwitchClip(document, resolveTwitchClipTarget(document))
    vi.advanceTimersByTime(5000)
    expect(editor.showPopover).not.toHaveBeenCalled()
    expect(editor.style.cssText).toBe('')
  })

  it('realigns after a Twitch layout transform and never adds the previous offset twice', () => {
    const clicks = page(PLAYER)
    const press = createClipPresser(document)
    press(() => {}, resolveTwitchClipTarget(document))
    const unrelated = shell('Preferences')
    const editor = shell('<input data-a-target="clip-title-input">')
    vi.advanceTimersByTime(500)
    expect(editor.style.translate).toBe('-308px 114px')
    editor.getBoundingClientRect = () => {
      expect(editor.style.translate).toBe('')
      return new DOMRect(791, 120, 360, 300)
    }
    press()
    expect(editor.style.translate).toBe('-459px 114px')
    press()
    expect(editor.style.translate).toBe('-459px 114px')
    expect(unrelated.showPopover).not.toHaveBeenCalled()
    expect(editor.showPopover).toHaveBeenCalledOnce()
    expect(clicks.count).toBe(1)
  })

  it('centers a late editor throughout the eight-second replay handoff', () => {
    centreClipEditor(document)
    vi.advanceTimersByTime(7400)
    const editor = shell('<input data-a-target="clip-title-input">')
    vi.advanceTimersByTime(200)
    expect(editor.showPopover).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not move an unrelated clip editor after leaving the requested route', () => {
    const path = location.pathname
    try {
      centreClipEditor(document)
      history.pushState({}, '', '/unrelated')
      const editor = shell('<input data-a-target="clip-title-input">')
      vi.advanceTimersByTime(200)
      expect(editor.showPopover).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      history.replaceState({}, '', path)
    }
  })

  it('stops looking after eight seconds when no editor appears', () => {
    centreClipEditor(document)
    vi.advanceTimersByTime(8000)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('the Clip press script', () => {
  it('is a fixed file the worker injects on an exact, empty message', () => {
    expect(HOSTED_CHUNK_FILES.CLIP_PRESS_SCRIPT).toBe('content/clip-press.js')
    expect(parseBackgroundRequest({ type: 'CLIP_PRESS_SCRIPT' })).toEqual({ type: 'CLIP_PRESS_SCRIPT' })
    expect(parseBackgroundRequest({ type: 'CLIP_PRESS_SCRIPT', file: 'content/other.js' })).toBeNull()
  })
})

describe('the Clip button in the bar', () => {
  const clipOf = (note: ClipPressNote | null) => ({ note, press: () => undefined, intent: () => undefined })
  const bar = (props: Record<string, unknown>) =>
    renderToStaticMarkup(createElement(PulseActionBar, { backendUrl: 'https://api.streampulse.stream', onOpenSettings: () => undefined, ...props }))

  it('is not drawn without a press handler, and the Hub stays', () => {
    const html = bar({})
    expect(html).not.toContain('pulse-bar-clip')
    expect(html).not.toContain('pulse-clip-note')
    expect(html).toContain('data-pulse-hub-cta="true"')
  })

  it('sits right before the Hub button where the live chart is not shown, so the stylesheet draws it as an icon', () => {
    const html = bar({ clip: clipOf(null) })
    expect(html).toContain('class="pulse-icon-btn pulse-bar-clip" aria-label="Clip the last moment on Twitch" title="Clip the last moment on Twitch · Alt+X" aria-disabled="false"><span>Clip</span></button></span><a class="pulse-primary-btn pulse-analytics-hub-cta"')
    // Its line is a polite status region, empty until a press.
    expect(html).toContain('<p class="pulse-clip-note" role="status"></p>')
    expect(shadowStyles).toContain('.pulse-clip-wrap:has(+ .pulse-analytics-hub-cta) > .pulse-bar-clip > span { display: none; }')
  })

  it('carries its word and the bar drops the Hub once the header carries it', () => {
    const html = bar({ clip: clipOf(null), hubInChart: true })
    expect(html).toContain('<span>Clip</span></button></span><p class="pulse-clip-note"')
    expect(html).not.toContain('data-pulse-hub-cta')
    expect(html).not.toContain('pulse-analytics-hub-cta')
  })

  it('shows off and says why when the channel is known to be offline (2D)', () => {
    const html = bar({ clip: clipOf({ text: 'stale', warn: true }), clipOff: true })
    expect(html).toContain('aria-disabled="true"')
    expect(html).toContain('<p class="pulse-clip-note" role="status" title="No live stream to clip">No live stream to clip</p>')
  })

  it('shows a press result in the note, amber for a failure', () => {
    expect(bar({ clip: clipOf({ text: CLIP_NOTE_PRESSED }) }))
      .toContain('<p class="pulse-clip-note" role="status" title="Pressed Twitch&#x27;s Clip button">Pressed Twitch&#x27;s Clip button</p>')
    expect(bar({ clip: clipOf({ text: CLIP_NOTE_OFF, warn: true }) }))
      .toContain('<p class="pulse-clip-note pulse-note-warn" role="status"')
  })

  it('draws the clapperboard and the note from the stylesheet, with a 160 ms fade that reduced motion drops', () => {
    expect(shadowStyles).toMatch(/\.pulse-bar-clip::before \{ background: currentColor; content: ""; flex: none; height: 17px; -webkit-mask: url\("data:image\/svg\+xml,/)
    expect(shadowStyles).toContain('.pulse-clip-wrap > .pulse-bar-clip { font-size: 13px; font-weight: 600; gap: 7px; padding: 0 12px; width: auto; }')
    expect(shadowStyles).toContain('.pulse-clip-note { animation: pulse-clip-note-in 160ms ease-out;')
    expect(shadowStyles).toContain('.pulse-clip-note:empty { display: none; }')
    expect(shadowStyles).toContain('@media (prefers-reduced-motion: reduce) { .pulse-clip-note { animation: none; } }')
  })
})

describe('useClipPress', () => {
  let root: Root
  let api: ReturnType<typeof useClipPress>
  const mount = (load: () => Promise<((show?: ShowClipNote) => void) | null>) => {
    function Probe() {
      api = useClipPress(load)
      return null
    }
    act(() => { root.render(createElement(Probe)) })
  }
  const press = async () => {
    await act(async () => { api.press(); await Promise.resolve() })
  }

  beforeEach(() => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => { root.unmount() })
  })

  it('loads on intent, runs the script on a press and keeps its line', async () => {
    const run = vi.fn((show?: ShowClipNote) => show?.({ text: CLIP_NOTE_PRESSED }))
    const load = vi.fn(async () => run)
    mount(load)
    act(() => { void api.intent() })
    expect(load).toHaveBeenCalledTimes(1)
    expect(run).not.toHaveBeenCalled()
    await press()
    expect(run).toHaveBeenCalledTimes(1)
    expect(api.note).toEqual({ text: CLIP_NOTE_PRESSED })
  })

  it('abandons a delayed press if the viewer moves to a different channel', async () => {
    const run = vi.fn()
    mount(async () => run)
    const here = location.href
    try {
      await act(async () => { api.press(); history.pushState({}, '', '/another-channel'); await Promise.resolve() })
      expect(run).not.toHaveBeenCalled()
    } finally { history.replaceState({}, '', here) }
  })

  it('leaves native Clip and Alt+X to Twitch without loading a script', async () => {
    const run = vi.fn()
    const load = vi.fn(async () => run)
    mount(load)
    document.body.insertAdjacentHTML('beforeend', PLAYER)
    document.body.click()
    document.querySelector('button')!.click()
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX', altKey: true }))
    await Promise.resolve()
    expect(load).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
  })

  it('waits for resize to settle, then uses the existing script without another press', () => {
    vi.useFakeTimers()
    const run = vi.fn()
    const load = vi.fn(async () => run)
    vi.stubGlobal('__pulseClipPress', run)
    try {
      mount(load)
      window.dispatchEvent(new Event('resize'))
      vi.advanceTimersByTime(100)
      window.dispatchEvent(new Event('resize'))
      vi.advanceTimersByTime(100)
      expect(run).not.toHaveBeenCalled()
      vi.advanceTimersByTime(50)
      expect(run.mock.calls).toEqual([[]])
      expect(load).not.toHaveBeenCalled()
      window.dispatchEvent(new Event('resize'))
      act(() => root.render(null))
      vi.advanceTimersByTime(500)
      expect(run).toHaveBeenCalledOnce()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('names the shortcut when the script cannot load', async () => {
    mount(async () => null)
    await press()
    expect(api.note).toEqual({ text: 'Press Alt+X to clip', warn: true })
  })
})
