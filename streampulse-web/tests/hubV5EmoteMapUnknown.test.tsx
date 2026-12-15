/**
 * P5 (14 Dec, Aron's ★) in Most used: an emote in a top 10 in half the window's intervals or fewer has too little
 * history for a pace, so its mark is a plain "—" (not a chip), and the note under the list says what "—" means,
 * only when one shows.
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

/** A day of intervals: Steady in every top 10; Patchy (when asked) in the first 20 and the last hour's, 30 of 239. */
function points(patchy: boolean): HubActivityPoint[] {
  return Array.from({ length: 240 }, (_, i) => ({
    t: T0 + i * BM * MIN,
    bucketComplete: i < 239,
    emotes: 5000,
    topEmotes: [
      { name: 'Steady', provider: 'twitch', count: 1000 },
      { name: 'Other', provider: 'seventv', count: 400 },
      ...(patchy && (i < 20 || i >= 229) ? [{ name: 'Patchy', provider: 'twitch', count: 3000 }] : []),
    ],
  })) as unknown as HubActivityPoint[]
}

function renderMap(patchy: boolean) {
  render(
    <MemoryRouter>
      <HubV5EmoteMap points={points(patchy)} bucketMinutes={BM} moments={[]} avatars={new Map()} nowMs={T1 + MIN} intervalWindow="24h" providerSplit />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      if (!target.classList.contains('hv5-em-map')) return
      this.callback([{ target, contentRect: new DOMRect(0, 0, 900, 450) } as ResizeObserverEntry], this as unknown as ResizeObserver)
    }
    disconnect() {}
    unobserve() {}
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const row = (name: string) => [...document.querySelectorAll<HTMLElement>('.hv5-el-r')].find((r) => r.querySelector('.hv5-el-n')?.firstChild?.textContent === name)
const note = () => document.querySelector('.hv5-el-note')?.textContent ?? ''

describe('Most used marks too little history with a plain "—" (P5)', () => {
  it('shows "—" for the patchy emote, a percent for the steady one, and says what "—" means under the list', () => {
    renderMap(true)
    const patchy = row('Patchy')!.querySelector<HTMLElement>('.hv5-chg')!
    expect(patchy.textContent).toBe('—')
    expect(patchy.hasAttribute('data-unk')).toBe(true)
    expect(patchy.title).toBe('too little history to compare')
    const steady = row('Steady')!.querySelector<HTMLElement>('.hv5-chg')!
    expect(steady.textContent).toMatch(/%$/)
    expect(steady.hasAttribute('data-unk')).toBe(false)
    expect(note()).toMatch(/% = share of what was counted\. —: too little history to compare\.$/)
  })

  it('leaves the note as it was when no row shows "—"', () => {
    renderMap(false)
    expect(document.querySelector('.hv5-chg[data-unk]')).toBeNull()
    expect(note()).toMatch(/% = share of what was counted\.$/)
  })
})
