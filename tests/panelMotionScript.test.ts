// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PANEL_MOTION_KEY, PANEL_STILL_EVENT, storedPanelMotion } from '../src/shared/panelMotion'

type Changed = (items: Record<string, { newValue?: unknown }>, area: string) => void

/** What each animation was asked to move, in order. */
const moved: Array<{ element: Element; frames: Keyframe[]; options: KeyframeAnimationOptions }> = []
let changed: Changed
let reduced = false

const root = (html: string): ShadowRoot => {
  const host = document.body.appendChild(document.createElement('div'))
  const shadow = host.attachShadow({ mode: 'open' })
  shadow.innerHTML = html
  return shadow
}

async function start(stored: unknown) {
  vi.resetModules()
  Reflect.deleteProperty(globalThis, '__pulseMotion')
  Reflect.deleteProperty(globalThis, '__pulseStill')
  vi.stubGlobal('chrome', { storage: {
    sync: { get: vi.fn(async () => ({ [PANEL_MOTION_KEY]: stored })) },
    onChanged: { addListener: (listener: Changed) => { changed = listener } },
  } })
  await import('../src/content/motion')
  const tabs = root('<div class="pulse-sidebar-tabs"><button class="pulse-sidebar-tab active">Chat</button></div>')
  const panel = root('<section class="a"></section><section class="b"></section><div class="pulse-action-bar"><button>Clip</button></div><main><div class="pulse-sky"></div></main><b class="pulse-top-emote"></b>')
  globalThis.__pulseMotion!.attach(tabs, panel)
  await vi.waitFor(() => expect(globalThis.__pulseStill).toBeDefined())
  return { tabs, panel, islands: [...panel.querySelectorAll<HTMLElement>('section')] }
}

beforeEach(() => {
  document.body.replaceChildren()
  moved.length = 0
  reduced = false
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
  Element.prototype.animate = function (frames, options) {
    moved.push({ element: this, frames: frames as Keyframe[], options: options as KeyframeAnimationOptions })
    return { cancel: () => {} } as Animation
  }
})

describe('panel motion', () => {
  it('is Calm unless Lively or Still was picked', () => {
    for (const value of [undefined, null, 'calm', 'LIVELY', 1, {}]) expect(storedPanelMotion(value)).toBe('calm')
    expect(storedPanelMotion('lively')).toBe('lively')
    expect(storedPanelMotion('still')).toBe('still')
  })

  it('opens with the islands rising in turn, then lets go of them', async () => {
    const { islands } = await start(undefined)
    globalThis.__pulseMotion!.open(islands)
    const rises = moved.filter(run => islands.includes(run.element as HTMLElement))
    expect(rises.map(run => run.element)).toEqual(islands)
    expect(rises[1].options.delay).toBeGreaterThan(rises[0].options.delay as number)
    // Nothing is held after it ends, and nothing repeats: the panel is what React drew.
    for (const run of moved) {
      expect(run.options.fill).toBe('backwards')
      expect(run.options.iterations ?? 1).toBe(1)
      expect((run.options.delay ?? 0) + (run.options.duration as number)).toBeLessThan(5000)
    }
  })

  it('moves nothing when Still is picked, and says so to the panel', async () => {
    const { islands, panel } = await start('still')
    expect(globalThis.__pulseStill).toBe(true)
    expect(globalThis.__pulseMotion!.open(islands)).toEqual([])
    globalThis.__pulseMotion!.spike('https://cdn.example/emote.webp')
    expect(moved).toEqual([])
    expect(panel.querySelector('style:last-of-type')?.textContent).toContain('animation-duration:.01ms!important')
  })

  it('moves nothing when the computer asks for less motion, whatever is picked', async () => {
    reduced = true
    const { islands } = await start('lively')
    expect(globalThis.__pulseMotion!.open(islands)).toEqual([])
    globalThis.__pulseMotion!.spike('https://cdn.example/emote.webp')
    expect(moved).toEqual([])
  })

  it('floats emotes up on a spike only in Lively', async () => {
    const calm = await start('calm')
    globalThis.__pulseMotion!.spike('https://cdn.example/emote.webp')
    expect(moved.map(run => run.element.className)).toEqual(['pulse-top-emote'])
    expect(calm.panel.querySelector('img')).toBeNull()

    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(80)
    const lively = await start('lively')
    globalThis.__pulseMotion!.spike('https://cdn.example/emote.webp')
    const emotes = [...lively.panel.querySelectorAll('img')]
    expect(emotes).toHaveLength(6)
    expect(emotes[0].parentElement!.getAttribute('aria-hidden')).toBe('true')
  })

  it('follows a change made in Settings without a reload', async () => {
    const { islands } = await start('calm')
    const told = vi.fn()
    addEventListener(PANEL_STILL_EVENT, told)
    changed({ [PANEL_MOTION_KEY]: { newValue: 'still' } }, 'local')
    expect(globalThis.__pulseStill).toBe(false)
    changed({ [PANEL_MOTION_KEY]: { newValue: 'still' } }, 'sync')
    expect(globalThis.__pulseMotion!.open(islands)).toEqual([])
    changed({ [PANEL_MOTION_KEY]: { newValue: 'still' } }, 'sync')
    // A moving wallpaper stops with the panel (PulseWallpaper.tsx), told once.
    expect(told).toHaveBeenCalledTimes(1)
    changed({ [PANEL_MOTION_KEY]: {} }, 'sync')
    expect(told).toHaveBeenCalledTimes(2)
    removeEventListener(PANEL_STILL_EVENT, told)
    expect(globalThis.__pulseMotion!.open(islands).length).toBeGreaterThan(0)
  })
})
