// @vitest-environment jsdom
import { act, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LINE_RESHAPE_IN_MS, LINE_RESHAPE_OUT_MS, pathMorph, useLineReshape } from '../src/ui/chartLineReshape.ts'

const REST = 'M 0.0 40.0 C 3.5 40.0, 6.5 30.0, 10.0 30.0 C 13.5 30.0, 16.5 30.0, 20.0 30.0'
const DETAIL = 'M 0.0 50.0 C 3.5 50.0, 6.5 10.0, 10.0 10.0 C 13.5 10.0, 16.5 50.0, 20.0 50.0'

describe('pathMorph', () => {
  it('tweens the numbers of two same-shape paths and lands exactly on both ends', () => {
    const morph = pathMorph(REST, DETAIL)
    expect(morph).not.toBeNull()
    expect(morph!(0)).toBe(REST)
    expect(morph!(1)).toBe(DETAIL)
    expect(morph!(0.5)).toBe('M 0.0 45.0 C 3.5 45.0, 6.5 20.0, 10.0 20.0 C 13.5 20.0, 16.5 40.0, 20.0 40.0')
  })

  it('refuses paths whose commands or number counts differ', () => {
    expect(pathMorph(REST, 'M 0.0 50.0 L 10.0 10.0')).toBeNull()
    expect(pathMorph('M 0.0 1.0 L 2.0 3.0', 'M 0.0 1.0 C 2.0 3.0, 4.0 5.0, 6.0 7.0')).toBeNull()
    expect(pathMorph('', DETAIL)).toBeNull()
  })
})

function Lanes({ active, motion, restD = REST, detailD = DETAIL }: { active: boolean; motion: boolean; restD?: string; detailD?: string }) {
  const rest = useRef<SVGPathElement | null>(null)
  const detail = useRef<SVGPathElement | null>(null)
  useLineReshape(active, motion, [{ rest, detail, bottom: 60 }])
  return (
    <svg>
      <path ref={rest} data-line="rest" d={restD} opacity={active ? 0 : 0.58} />
      <path ref={detail} data-line="detail" d={detailD} opacity={active ? 0.86 : 0} />
    </svg>
  )
}

describe('useLineReshape', () => {
  let container: HTMLDivElement
  let root: Root
  let now = 0
  let nextId = 1
  let frames = new Map<number, FrameRequestCallback>()

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    now = 0
    nextId = 1
    frames = new Map()
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      const id = nextId++
      frames.set(id, callback)
      return id
    })
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id) })
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const render = (props: Parameters<typeof Lanes>[0]) => act(() => { root.render(<Lanes {...props} />) })
  const line = (which: 'rest' | 'detail') => container.querySelector(`[data-line="${which}"]`)!
  const advance = (ms: number) => act(() => {
    now += ms
    const due = [...frames.values()]
    frames = new Map()
    for (const callback of due) callback(now)
  })

  it('reshapes the resting line into the minute line over 200 ms, then leaves React its values', () => {
    render({ active: false, motion: true })
    render({ active: true, motion: true })
    // First frame, before paint: the minute line starts on the resting shape and strength.
    expect(line('detail').getAttribute('d')).toBe(REST)
    expect(line('detail').getAttribute('opacity')).toBe('0.580')
    expect(line('rest').getAttribute('opacity')).toBe('0')

    advance(LINE_RESHAPE_IN_MS / 2)
    const mid = line('detail').getAttribute('d')
    expect(mid).not.toBe(REST)
    expect(mid).not.toBe(DETAIL)

    advance(LINE_RESHAPE_IN_MS)
    expect(line('detail').getAttribute('d')).toBe(DETAIL)
    expect(line('detail').getAttribute('opacity')).toBe('0.86')
    expect(frames.size).toBe(0)
  })

  it('reshapes back over 160 ms and starts from where a half-done reshape was', () => {
    render({ active: false, motion: true })
    render({ active: true, motion: true })
    advance(LINE_RESHAPE_IN_MS / 2)
    const mid = line('detail').getAttribute('d')
    render({ active: false, motion: true })
    expect(line('rest').getAttribute('d')).toBe(mid)
    // The minute line it left is handed back to React: its shape, hidden.
    expect(line('detail').getAttribute('d')).toBe(DETAIL)
    expect(line('detail').getAttribute('opacity')).toBe('0')

    advance(LINE_RESHAPE_OUT_MS - 1)
    expect(frames.size).toBe(1)
    advance(1)
    expect(frames.size).toBe(0)
    expect(line('rest').getAttribute('d')).toBe(REST)
    expect(line('rest').getAttribute('opacity')).toBe('0.58')
  })

  it('keeps the instant swap with motion off or when the shapes differ', () => {
    render({ active: false, motion: false })
    render({ active: true, motion: false })
    expect(line('detail').getAttribute('d')).toBe(DETAIL)
    expect(frames.size).toBe(0)

    const other = 'M 0.0 50.0 L 20.0 10.0'
    render({ active: false, motion: true, detailD: other })
    render({ active: true, motion: true, detailD: other })
    expect(line('detail').getAttribute('d')).toBe(other)
    expect(frames.size).toBe(0)
  })

  it('ends a reshape on React values when new data redraws the moving line', () => {
    render({ active: false, motion: true })
    render({ active: true, motion: true })
    advance(LINE_RESHAPE_IN_MS / 2)
    const next = 'M 0.0 55.0 C 3.5 55.0, 6.5 5.0, 10.0 5.0 C 13.5 5.0, 16.5 55.0, 20.0 55.0'
    render({ active: true, motion: true, detailD: next })
    expect(line('detail').getAttribute('d')).toBe(next)
    expect(line('detail').getAttribute('opacity')).toBe('0.86')
    expect(frames.size).toBe(0)
  })

  it('lets an unrelated re-render pass without cutting the reshape short', () => {
    render({ active: false, motion: true })
    render({ active: true, motion: true })
    advance(LINE_RESHAPE_IN_MS / 4)
    render({ active: true, motion: true })
    expect(frames.size).toBe(1)
    advance(LINE_RESHAPE_IN_MS)
    expect(line('detail').getAttribute('d')).toBe(DETAIL)
  })
})
