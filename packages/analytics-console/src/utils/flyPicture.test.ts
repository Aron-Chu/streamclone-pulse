// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flyPicture } from './flyPicture.ts'

const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => null })
function at(rect: ReturnType<typeof box>) {
  const el = document.body.appendChild(document.createElement('div'))
  el.className = 'here'
  el.getBoundingClientRect = () => rect as DOMRect
  return el
}
const copy = () => document.querySelector<HTMLElement>('[data-flying-picture]')
let frames: FrameRequestCallback[] = []
let now = 0
const tick = (ms: number) => { now += ms; const due = frames; frames = []; due.forEach(f => f(now)) }

beforeEach(() => {
  now = 0
  frames = []
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f))
  vi.stubGlobal('cancelAnimationFrame', () => { frames = [] })
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = '' })

const player = (rect: ReturnType<typeof box>) => {
  const panel = at(rect)
  const picture = panel.appendChild(at(rect))
  return { panel, picture }
}

describe('flyPicture', () => {
  it('leaves once its words are gone, carries one unclickable copy to the player and takes it away', () => {
    const picture = at(box(100, 100, 400, 225))
    const to = player(box(50, 300, 800, 450))
    flyPicture(picture, picture, () => to.picture, { backgroundPosition: '10% 20%' })
    tick(16)
    // the player's own picture waits, and there is no second picture before the flight
    expect(to.panel.hasAttribute('data-landing')).toBe(true)
    expect(copy()).toBeNull()
    tick(90)
    expect(copy()!.getAttribute('aria-hidden')).toBe('true')
    expect(copy()!.style.pointerEvents).toBe('none')
    expect(copy()!.style.backgroundPosition).toBe('10% 20%')
    expect(copy()!.className).toBe('')
    expect(copy()!.style.transform).toContain('translate(100px, 100px) scale(1)')
    tick(559)
    expect(copy()).not.toBeNull()
    tick(1)
    expect(copy()).toBeNull()
    expect(to.panel.hasAttribute('data-landing')).toBe(false)
    expect(frames).toHaveLength(0)
  })

  it('gives up when the player never shows the picture', () => {
    const picture = at(box(100, 100, 400, 225))
    flyPicture(picture, picture, () => null)
    tick(16)
    tick(499)
    expect(frames).toHaveLength(1)
    tick(2)
    expect(copy()).toBeNull()
    expect(frames).toHaveLength(0)
  })

  it.each(['wheel', 'touchmove', 'resize'])('ends at once on %s, and the player has its picture', type => {
    const picture = at(box(100, 100, 400, 225))
    const to = player(box(50, 300, 800, 450))
    flyPicture(picture, picture, () => to.picture)
    tick(100)
    tick(100)
    expect(copy()).not.toBeNull()
    window.dispatchEvent(new Event(type))
    expect(copy()).toBeNull()
    expect(to.panel.hasAttribute('data-landing')).toBe(false)
    expect(frames).toHaveLength(0)
  })

  it('ends at once when asked, and never starts from a picture that is off the screen', () => {
    const picture = at(box(100, 100, 400, 225))
    flyPicture(picture, picture, () => null)()
    expect(frames).toHaveLength(0)
    const gone = at(box(100, -500, 400, 225))
    flyPicture(gone, gone, () => null)
    expect(frames).toHaveLength(0)
  })
})
