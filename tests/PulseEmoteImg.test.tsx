// @vitest-environment jsdom
import { act, createElement, useLayoutEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Model the real proxy contract: `peek` is synchronous and only answers for
// already-warm entries, `resolve` performs the round-trip and warms the cache.
const { warmCache } = vi.hoisted(() => ({ warmCache: new Map<string, string>() }))

vi.mock('../src/shared/emoteImageProxy.ts', () => ({
  peekProxiedEmoteSrc: (url: string | undefined) => (url ? warmCache.get(url) : undefined),
  resolveProxiedEmoteSrc: vi.fn(async (url: string | undefined) => {
    if (!url) return undefined
    warmCache.set(url, url)
    return url
  }),
}))

import { PulseEmoteImg, fallbackLabelLength } from '../src/ui/PulseEmoteImg.tsx'

const AWARE = {
  id: '01FFWH9WV80000JT8GHDKHJNZC',
  name: 'Aware',
  provider: '7TV',
  count: 42,
}

describe('PulseEmoteImg', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    warmCache.clear()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('renders a real 7TV image in the focusable hover preview', async () => {
    await act(async () => {
      root.render(createElement(PulseEmoteImg, {
        emote: AWARE,
        backendUrl: 'https://api.streampulse.stream',
        showHoverPreview: true,
        previewFocusable: true,
        width: 20,
        height: 20,
      }))
      await Promise.resolve()
    })

    const wrapper = container.querySelector('.pulse-emote-hover-wrap') as HTMLElement | null
    const images = [...container.querySelectorAll<HTMLImageElement>('img')]
    const preview = container.querySelector('[role="tooltip"]')

    expect(wrapper?.tabIndex).toBe(0)
    expect(wrapper?.getAttribute('aria-describedby')).toBe(preview?.id)
    expect(images).toHaveLength(2)
    // The 7TV file sharp for the 48px preview on a 2x screen, not the 4x one.
    expect(images[0]?.src).toContain('/emote/01FFWH9WV80000JT8GHDKHJNZC/3x.webp')
    expect(images[1]?.src).toContain('/emote/01FFWH9WV80000JT8GHDKHJNZC/3x.webp')
    expect(preview?.textContent).toContain('Aware')
    expect(preview?.textContent).toContain('42 uses')
  })

  // Regression: moving the pointer across chart buckets remounts the inspector
  // thumbnails. A remount that paints one placeholder frame before the resolved
  // src arrives reads as flicker, so a warm emote must paint an <img> on the
  // first frame.
  it('paints an <img> on first paint once the emote is warm, with no placeholder', async () => {
    const props = {
      emote: AWARE,
      backendUrl: 'https://api.streampulse.stream',
      eager: true,
      width: 18,
      height: 18,
    }

    // Cold mount: the placeholder is expected because nothing is cached yet.
    act(() => {
      root.render(createElement(PulseEmoteImg, props))
    })
    expect(container.querySelector('.pulse-emote-loading')).not.toBeNull()
    expect(container.querySelector('img')).toBeNull()

    // Let the round-trip settle so the cache is warm.
    await act(async () => {
      await Promise.resolve()
    })
    expect(container.querySelector('img')).not.toBeNull()

    // Second mount of the same emote — the flicker case.
    act(() => root.unmount())
    root = createRoot(container)
    act(() => {
      root.render(createElement(PulseEmoteImg, props))
    })

    const img = container.querySelector<HTMLImageElement>('img')
    expect(container.querySelector('.pulse-emote-loading')).toBeNull()
    expect(img).not.toBeNull()
    expect(img?.getAttribute('loading')).toBe('eager')
  })

  it('lazy-loads by default and eager-loads only when asked', async () => {
    await act(async () => {
      root.render(createElement(PulseEmoteImg, {
        emote: AWARE,
        backendUrl: 'https://api.streampulse.stream',
      }))
      await Promise.resolve()
    })

    expect(container.querySelector('img')?.getAttribute('loading')).toBe('lazy')
  })

  // Aron 5 Dec: plotted chips showed empty boxes. An in-view picture that never draws moves on to
  // the next file and ends on the name's letters; a lazy one may just be off screen, so it waits.
  it('turns an in-view picture that never draws into the name letters, and leaves lazy ones alone', async () => {
    vi.useFakeTimers()
    try {
      await act(async () => {
        root.render(createElement(PulseEmoteImg, { emote: AWARE, backendUrl: 'https://api.streampulse.stream', eager: true }))
        await Promise.resolve()
      })
      expect(container.querySelector('img')).not.toBeNull()
      for (let i = 0; i < 8 && !container.querySelector('.pulse-emote-fallback'); i++) {
        await act(async () => {
          vi.advanceTimersByTime(8000)
          await Promise.resolve()
          await Promise.resolve()
        })
      }
      expect(container.querySelector('img')).toBeNull()
      expect(container.querySelector('.pulse-emote-fallback')?.textContent).toBe(AWARE.name.slice(0, fallbackLabelLength(28)))

      await act(async () => {
        root.render(createElement(PulseEmoteImg, { emote: { ...AWARE, id: '01GB4CK01800090V9B3D8CGEEX', name: 'Based' }, backendUrl: 'https://api.streampulse.stream' }))
        await Promise.resolve()
      })
      await act(async () => {
        vi.advanceTimersByTime(60_000)
        await Promise.resolve()
      })
      expect(container.querySelector('img')?.getAttribute('loading')).toBe('lazy')
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps an in-view picture that has drawn', async () => {
    vi.useFakeTimers()
    try {
      await act(async () => {
        root.render(createElement(PulseEmoteImg, { emote: AWARE, backendUrl: 'https://api.streampulse.stream', eager: true }))
        await Promise.resolve()
      })
      const img = container.querySelector('img') as HTMLImageElement
      Object.defineProperty(img, 'complete', { configurable: true, get: () => true })
      Object.defineProperty(img, 'naturalWidth', { configurable: true, get: () => 64 })
      const src = img.getAttribute('src')
      await act(async () => {
        vi.advanceTimersByTime(30_000)
        await Promise.resolve()
      })
      expect(container.querySelector('img')).toBe(img)
      expect(img.getAttribute('src')).toBe(src)
      expect(container.querySelector('.pulse-emote-fallback')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  // The chart readout keys its three chips by place, so one node shows a new
  // emote as the pointer moves. Its first committed frame must be the new
  // picture (or the loading box), never the old emote's.
  it('shows a new emote in the same node on its first frame, never the old picture', async () => {
    const BASED = { id: '01GB4CK01800090V9B3D8CGEEX', name: 'Based', provider: '7TV', count: 9 }
    const COLD = { id: '01HZZZ8KQ3N9V4Z7T6X2B5C8DE', name: 'Cold', provider: '7TV', count: 2 }
    const frames: Array<{ src: string | null; img: Element | null }> = []
    function Probe({ emote }: { emote: typeof AWARE }) {
      useLayoutEffect(() => {
        const img = container.querySelector('img')
        frames.push({ src: img?.getAttribute('src') ?? null, img })
      })
      return createElement(PulseEmoteImg, { emote, backendUrl: 'https://api.streampulse.stream', eager: true, width: 16, height: 16 })
    }
    // Warm both pictures first.
    for (const emote of [BASED, AWARE]) {
      await act(async () => {
        root.render(createElement(Probe, { emote }))
        await Promise.resolve()
      })
    }
    const awareImg = container.querySelector('img')
    expect(awareImg?.getAttribute('src')).toContain(AWARE.id)

    frames.length = 0
    act(() => { root.render(createElement(Probe, { emote: BASED })) })
    expect(frames[0]?.src).toContain(BASED.id)
    expect(frames[0]?.img).toBe(awareImg)

    frames.length = 0
    act(() => { root.render(createElement(Probe, { emote: COLD })) })
    expect(frames[0]?.img).toBeNull()
    expect(container.querySelector('.pulse-emote-loading')).not.toBeNull()
    await act(async () => { await Promise.resolve() })
    expect(container.querySelector('img')?.getAttribute('src')).toContain(COLD.id)
  })

  it('tries a picture that failed again for the next moment, and not on a plain redraw', async () => {
    const show = (retryKey: string) => act(async () => {
      root.render(createElement(PulseEmoteImg, { emote: AWARE, backendUrl: 'https://api.streampulse.stream', eager: true, retryKey }))
      await Promise.resolve()
    })
    await show('first')
    for (let tries = 0; container.querySelector('img') && tries < 10; tries++) {
      await act(async () => { container.querySelector('img')!.dispatchEvent(new Event('error')); await Promise.resolve() })
    }
    expect(container.querySelector('img')).toBeNull()
    await show('first')
    expect(container.querySelector('img')).toBeNull()
    await show('second')
    expect(container.querySelector('img')?.getAttribute('src')).toContain(AWARE.id)
  })
})

describe('fallbackLabelLength', () => {
  it('keeps a failed emote label inside its box instead of spilling over the count', () => {
    expect(fallbackLabelLength(20)).toBe(2)
    expect(fallbackLabelLength(22)).toBe(2)
    expect(fallbackLabelLength(28)).toBe(3)
    expect(fallbackLabelLength(48)).toBe(6)
    expect(fallbackLabelLength(8)).toBe(1)
  })
})
