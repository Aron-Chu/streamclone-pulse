/**
 * P4 (14 Dec), the Emotes page's map on a phone: one control row (window menu, Find emote, Filters); + and − on the
 * map's top right, outside the map (which clips) so they sit on the frames' top line; a top field's label gives way to
 * them; and no touch handling on the map, so a pinch stays the browser's page zoom.
 */
import { cleanup, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HubActivityPoint } from '../src/lib/publicHub'
import { HubV5EmoteMap } from '../src/ui/components/hub/v5/HubV5EmoteMap'

vi.mock('../src/lib/prefetchHubBucketMoments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/prefetchHubBucketMoments')>()),
  requestHubBucketMoments: vi.fn(() => new Promise(() => {})),
}))

const MIN = 60_000
const BM = 6
const T0 = Date.UTC(2026, 11, 13, 12, 0)
const T1 = T0 + 239 * BM * MIN

/** Twitch holds most uses; 7TV a thin column on the right, under + and −. */
function points(): HubActivityPoint[] {
  return Array.from({ length: 240 }, (_, i) => ({
    t: T0 + i * BM * MIN,
    bucketComplete: i < 239,
    emotes: 5000,
    topEmotes: [
      ...Array.from({ length: 8 }, (_, j) => ({ name: `Tw${(i * 8 + j) % 60}`, provider: 'twitch', count: 900 - ((i * 8 + j) % 60) * 10 })),
      { name: `Sv${i % 6}`, provider: 'seventv', count: 30 },
    ],
  })) as unknown as HubActivityPoint[]
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('max-width: 719px'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      if (!target.classList.contains('hv5-em-map')) return
      this.callback([{ target, contentRect: new DOMRect(0, 0, 358, 322) } as ResizeObserverEntry], this as unknown as ResizeObserver)
    }
    disconnect() {}
    unobserve() {}
  })
  render(
    <MemoryRouter>
      <HubV5EmoteMap points={points()} bucketMinutes={BM} moments={[]} avatars={new Map()} nowMs={T1 + MIN} intervalWindow="24h" providerSplit />
    </MemoryRouter>,
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the Emotes page map on a phone (P4)', () => {
  it('puts the window menu, Find emote and Filters on one row', () => {
    const row = document.querySelector('.hv5-emotes[data-compact] .hv5-em-rh .hv5-end')!
    const kids = [...row.children].map((el) => (el.matches('.hv5-emp-win') ? 'window' : el.matches('.hv5-em-find') ? 'find' : el.textContent?.trim()))
    expect(kids).toEqual(['window', 'find', 'Filters'])
  })

  it('hangs + and − just before the map, outside its clip, and leaves touch to the browser', () => {
    const map = document.querySelector<HTMLElement>('.hv5-em-map')!
    const zoom = document.querySelector('[role="group"][aria-label="Map zoom"]')!
    expect(map.contains(zoom)).toBe(false)
    expect(map.previousElementSibling).toBe(zoom)
    expect([...zoom.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Zoom in', 'Zoom out'])
    expect(map.style.touchAction).toBe('')
  })

  it('drops the label of a top field that runs under + and −, and keeps the others', () => {
    const label = (field: string) => document.querySelector<HTMLElement>(`.hv5-em-fl[data-field="${field}"]`)
    expect(label('seventv')?.dataset.fit).toBe('none')
    expect(label('twitch')).not.toBeNull()
    expect(label('twitch')?.dataset.fit).not.toBe('none')
  })
})
