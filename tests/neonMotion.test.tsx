// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const motion = vi.hoisted(() => ({ reduce: false }))
vi.mock('../src/ui/motion/useReducedMotion.ts', () => ({
  prefersReducedMotion: () => motion.reduce,
  useReducedMotion: () => motion.reduce,
  REDUCED_MOTION_QUERY: '(prefers-reduced-motion: reduce)',
}))

import { FOLD_MS, useFoldHeight } from '../src/ui/motion/panelMotion.ts'
import { ReviewRequest } from '../src/ui/ReviewRequest.tsx'
import { StreamPulseTitleBlock } from '../src/ui/StreamPulseTitleBlock.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** jsdom lays nothing out: the list's height is whatever the test says, by how many rows it has. */
const ROW_PX = 30

function Fold({ measured = true }: { measured?: boolean }) {
  const [open, setOpen] = useState(false)
  const fold = useFoldHeight<HTMLDivElement>(open)
  const rows = open ? 6 : 2
  return (
    <>
      <div ref={fold.ref} data-list data-rows={rows}>{Array.from({ length: rows }, (_, i) => <p key={i}>Row {i}</p>)}</div>
      <button type="button" onClick={() => { if (measured) fold.measure(); setOpen(value => !value) }}>More</button>
    </>
  )
}

describe('Neon motion', () => {
  let host: HTMLDivElement
  let root: Root
  let animate: ReturnType<typeof vi.fn>
  const heightDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')

  beforeEach(() => {
    motion.reduce = false
    animate = vi.fn(() => ({ cancel: vi.fn() }))
    ;(HTMLElement.prototype as unknown as { animate: unknown }).animate = animate
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) { return Number(this.dataset.rows ?? 0) * ROW_PX },
    })
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate
    if (heightDescriptor) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', heightDescriptor)
  })

  const click = () => act(() => host.querySelector('button')!.click())

  it('a list that grows or shrinks on Show more eases its height over 180 ms, from where it was', () => {
    act(() => root.render(<Fold />))
    click()
    expect(animate).toHaveBeenCalledTimes(1)
    const [frames, timing] = animate.mock.calls[0]
    expect(frames).toEqual([{ height: '60px', overflow: 'hidden' }, { height: '180px', overflow: 'hidden' }])
    expect(timing).toMatchObject({ duration: FOLD_MS })
    expect(FOLD_MS).toBeLessThanOrEqual(240)
    click()
    expect(animate.mock.calls[1][0]).toEqual([{ height: '180px', overflow: 'hidden' }, { height: '60px', overflow: 'hidden' }])
  })

  it('moves nothing when the list changed without a click (a new stream folding it), or under reduced motion', () => {
    act(() => root.render(<Fold measured={false} />))
    click()
    expect(animate).not.toHaveBeenCalled()
    act(() => root.render(<Fold key="again" />))
    motion.reduce = true
    click()
    expect(animate).not.toHaveBeenCalled()
  })

  it('the review request fades out of the way as it is dismissed', () => {
    act(() => root.render(<ReviewRequest leaving onDismiss={() => undefined} />))
    const card = host.querySelector<HTMLElement>('.pulse-review-request')!
    expect(card.classList.contains('pulse-exit')).toBe(true)
    expect(card.getAttribute('aria-hidden')).toBe('true')
    expect(card.hasAttribute('inert')).toBe(true)
    act(() => root.render(<ReviewRequest onDismiss={() => undefined} />))
    expect(host.querySelector('.pulse-review-request')!.classList.contains('pulse-exit')).toBe(false)
  })

  it('the status pill eases its colours on a change, and never its width', () => {
    act(() => root.render(<StreamPulseTitleBlock statusLabel="Live" statusTone="live" />))
    const pill = host.querySelector<HTMLElement>('[aria-label="Live"]')!
    const transition = pill.style.transition
    expect(transition).toContain('background-color 160ms')
    expect(transition).toContain('border-color 160ms')
    expect(transition).toContain('color 160ms')
    expect(transition).not.toMatch(/width|all/)
  })
})
