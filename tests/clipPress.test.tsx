// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { centreClipEditor, createClipPresser } from '../src/content/clipPressCore.ts'
import { HOSTED_CHUNK_FILES } from '../src/background/injectChunk.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { PulseActionBar } from '../src/ui/PulseActionBar.tsx'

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
    createClipPresser(document)(document.querySelector('button')!)
    vi.advanceTimersByTime(5000)
    expect(editor.showPopover).not.toHaveBeenCalled()
    expect(editor.style.cssText).toBe('')
  })

  it('realigns after a Twitch layout transform and never adds the previous offset twice', () => {
    const clicks = page(PLAYER)
    const press = createClipPresser(document)
    press(document.querySelector('button')!)
    const unrelated = shell('Preferences')
    const editor = shell('<input data-a-target="clip-title-input">')
    vi.advanceTimersByTime(500)
    expect(editor.style.translate).toBe('-308px 114px')
    editor.getBoundingClientRect = () => {
      expect(editor.style.translate).toBe('')
      return new DOMRect(791, 120, 360, 300)
    }
    window.dispatchEvent(new Event('resize'))
    expect(editor.style.translate).toBe('-459px 114px')
    window.dispatchEvent(new Event('resize'))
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


describe('the selected replay is the only Twitch Clip entry point', () => {
  it('rejects retired footer and promotion injection messages', () => {
    for (const type of ['CLIP_PRESS_SCRIPT', 'CLIP_PAL_SCRIPT']) {
      expect(HOSTED_CHUNK_FILES).not.toHaveProperty(type)
      expect(parseBackgroundRequest({ type })).toBeNull()
    }
  })
  it.each([false, true])('never adds another Clip control or a promotion to the bar (chart %s)', hubInChart => {
    const html = renderToStaticMarkup(<PulseActionBar backendUrl="" onOpenSettings={() => undefined} onMoments={() => undefined} hubInChart={hubInChart} />)
    expect(html).not.toMatch(/clip|snip/i)
    expect(html).toContain('My Moments')
    expect(html.includes('pulse-analytics-hub-cta')).toBe(!hubInChart)
  })
  it('presses just the supplied connected, enabled control, once', () => {
    vi.useFakeTimers()
    const clicks = page(PLAYER)
    const button = document.querySelector('button')!
    const press = createClipPresser(document)
    press(document.createElement('button'))
    button.disabled = true
    press(button)
    button.disabled = false
    button.setAttribute('aria-disabled','true')
    press(button)
    expect(clicks.count).toBe(0)
    button.removeAttribute('aria-disabled')
    press(button)
    press(button)
    expect(clicks.count).toBe(1)
  })
})
