/**
 * P3 (14 Dec), on the Emotes page's map: a provider's long tail is one "+N more" tile, a button that names what it
 * holds; Enter (or a tap) zooms into it, opens it and puts focus on its first emote. Only a phone folds (call 2C);
 * desktop and the Hub's map draw every emote.
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HubActivityPoint } from '../src/lib/publicHub'
import { HubV5EmoteMap } from '../src/ui/components/hub/v5/HubV5EmoteMap'
import { emoteTileLimit } from '../src/ui/components/hub/v5/hubV5EmoteMapModel'

vi.mock('../src/lib/prefetchHubBucketMoments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/prefetchHubBucketMoments')>()),
  requestHubBucketMoments: vi.fn(() => new Promise(() => {})),
}))

const MIN = 60_000
const BM = 6
const T0 = Date.UTC(2026, 11, 13, 12, 0)
const T1 = T0 + 239 * BM * MIN
const MAP_W = 900
const MAP_H = 450

/** 400 Twitch and 400 7TV emotes, five of each in every interval's top 10, the low numbers used most. */
function points(): HubActivityPoint[] {
  return Array.from({ length: 240 }, (_, i) => ({
    t: T0 + i * BM * MIN,
    bucketComplete: i < 239,
    emotes: 5000,
    topEmotes: Array.from({ length: 5 }, (_, j) => {
      const k = (i * 5 + j) % 400
      return [
        { name: `Tw${k}`, provider: 'twitch', count: 2000 - k * 4 },
        { name: `Sv${k}`, provider: 'seventv', count: 1900 - k * 4 },
      ]
    }).flat(),
  })) as unknown as HubActivityPoint[]
}

/** A phone is a max-width: 719px match (HubV5EmoteMap's useMatchMedia). */
function stubPhone(on: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: on && query.includes('max-width: 719px'), media: query, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }))
}

function renderMap(providerSplit: boolean) {
  return render(
    <MemoryRouter>
      <HubV5EmoteMap points={points()} bucketMinutes={BM} moments={[]} avatars={new Map()} nowMs={T1 + MIN} intervalWindow="24h" providerSplit={providerSplit} />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      if (!target.classList.contains('hv5-em-map')) return
      this.callback([{ target, contentRect: new DOMRect(0, 0, MAP_W, MAP_H) } as ResizeObserverEntry], this as unknown as ResizeObserver)
    }
    disconnect() {}
    unobserve() {}
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const folds = () => [...document.querySelectorAll<HTMLButtonElement>('button.hv5-em-mo')]
const tiles = () => [...document.querySelectorAll<HTMLButtonElement>('button.hv5-em-t')]

describe('the "+N more" tile on the Emotes page (P3)', () => {
  it('draws at most the tile limit at rest and folds each provider’s tail into a button that says what it holds', () => {
    stubPhone(true)
    renderMap(true)
    expect(tiles().length).toBeGreaterThan(0)
    expect(tiles().length).toBeLessThanOrEqual(emoteTileLimit(MAP_W, MAP_H))
    const keys = folds().map((b) => b.dataset.more)
    expect(keys).toEqual(expect.arrayContaining(['twitch/1', 'seventv/1']))
    const tw = folds().find((b) => b.dataset.more === 'twitch/1')!
    expect(tw.getAttribute('aria-label')).toMatch(/^[\d,]+ more Twitch emotes, [\d,]+ counted uses .+\. Zooms in to show them\.$/)
    // one tab stop for the whole map, the folds reached with the arrow keys
    expect([...tiles(), ...folds()].filter((b) => b.tabIndex === 0)).toHaveLength(1)
  })

  it('Enter zooms into the fold, opens it and focuses its first emote', () => {
    vi.useFakeTimers()
    stubPhone(true)
    renderMap(true)
    const before = tiles().length
    const tw = folds().find((b) => b.dataset.more === 'twitch/1')!
    tw.focus()
    // a button's Enter is a click with no pointer (detail 0)
    fireEvent.click(tw, { detail: 0 })
    act(() => { vi.advanceTimersByTime(1000) })
    expect(folds().some((b) => b.dataset.more === 'twitch/1')).toBe(false)
    expect(document.querySelector('.hv5-em-mf[data-more="twitch/1"]')).not.toBeNull()
    expect(tiles().length).toBeGreaterThan(before)
    expect(document.activeElement?.classList.contains('hv5-em-t')).toBe(true)
    const cam = document.querySelector<HTMLElement>('.hv5-em-map [style*="transform"]')
    expect(cam?.style.transform).toMatch(/scale\((?!1\))/)
  })

  it('returns focus to the map after an hour step closes the focused fold', () => {
    vi.useFakeTimers()
    stubPhone(true)
    const view = renderMap(true)
    const fold = folds().find(b => b.dataset.more === 'twitch/1')!
    fold.focus()
    fireEvent.click(fold, { detail: 0 })
    act(() => { vi.advanceTimersByTime(1000) })
    const tile = document.activeElement!
    expect(tile.classList.contains('hv5-em-t')).toBe(true)
    view.rerender(<MemoryRouter>
      <HubV5EmoteMap points={points()} bucketMinutes={BM} moments={[]} avatars={new Map()} nowMs={T1 + MIN}
        intervalWindow="24h" providerSplit reflow range={{ from: T0, to: T1 - BM * MIN, label: 'Earlier' }} />
    </MemoryRouter>)
    act(() => { vi.advanceTimersByTime(1000) })
    expect(tile.isConnected).toBe(false)
    expect([...tiles(), ...folds()]).toContain(document.activeElement)
  })

  it('never folds on the Hub', () => {
    stubPhone(true)
    renderMap(false)
    expect(folds()).toHaveLength(0)
  })

  it('never folds on desktop: every emote gets its tile (call 2C)', () => {
    stubPhone(false)
    renderMap(true)
    expect(folds()).toHaveLength(0)
    expect(tiles().length).toBeGreaterThan(emoteTileLimit(MAP_W, MAP_H))
  })
})
