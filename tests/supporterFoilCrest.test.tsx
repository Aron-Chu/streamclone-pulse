// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SupporterFoilCrest } from '../src/options/SupporterFoilCrest.tsx'
import { SUPPORTER_CREST_GEMS } from '../src/shared/supporterPaint.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The foil crest on Your Supporter card: CSS and one SVG, no WebGL. It is the
 * same crest chat shows, named for screen readers, and it moves only when the
 * pointer does or the card opens.
 */
async function render(element: React.ReactElement) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(element))
  return {
    host,
    crest: () => host.querySelector<HTMLElement>('[data-foil-crest]')!,
    rerender: (next: React.ReactElement) => act(async () => root.render(next)),
    cleanup: () => { act(() => root.unmount()); host.remove() },
  }
}

const pointer = (type: string, x: number, y: number) => new PointerEvent(type, { bubbles: true, clientX: x, clientY: y })

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('the foil crest', () => {
  it.each(Object.keys(SUPPORTER_CREST_GEMS) as Array<keyof typeof SUPPORTER_CREST_GEMS>)('draws the %s crest chat shows, as one named image with no canvas', async tenure => {
    const view = await render(<SupporterFoilCrest tenure={tenure} label="Six months" />)
    try {
      const crest = view.crest()
      expect(crest.dataset.foilCrest).toBe(tenure)
      expect(crest.getAttribute('role')).toBe('img')
      expect(crest.getAttribute('aria-label')).toBe('Tenure crest, Six months')
      expect(crest.querySelector('polygon')?.getAttribute('points')).toBe(SUPPORTER_CREST_GEMS[tenure].points)
      expect(crest.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
      expect(crest.querySelectorAll('path').length).toBe(SUPPORTER_CREST_GEMS[tenure].crown ? 3 : 2)
      expect(crest.style.getPropertyValue('--clip')).toMatch(/^polygon\(/)
      expect(view.host.querySelector('canvas')).toBeNull()
      // Two crests on one page never share a gradient id.
      const second = await render(<SupporterFoilCrest tenure={tenure} label="Six months" />)
      try {
        expect(second.crest().querySelector('linearGradient')!.id).not.toBe(crest.querySelector('linearGradient')!.id)
      } finally { second.cleanup() }
    } finally { view.cleanup() }
  })

  it('tilts toward the pointer and rests when it leaves', async () => {
    const view = await render(<SupporterFoilCrest tenure="12m" label="One year" />)
    try {
      const crest = view.crest()
      vi.spyOn(crest, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) })
      await act(async () => { crest.dispatchEvent(pointer('pointermove', 100, 0)) })
      expect(crest.style.getPropertyValue('--ry')).toBe('15.0deg')
      expect(crest.style.getPropertyValue('--rx')).toBe('13.0deg')
      expect(crest.style.getPropertyValue('--mx')).toBe('100%')
      await act(async () => { crest.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: document.body })) })
      await act(async () => { crest.dispatchEvent(new PointerEvent('pointerleave', { bubbles: false })) })
      expect(crest.style.getPropertyValue('--ry')).toBe('0deg')
      expect(crest.style.getPropertyValue('--mx')).toBe('50%')
    } finally { view.cleanup() }
  })

  it('stays flat with reduced motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query }))
    const view = await render(<SupporterFoilCrest tenure="new" label="New" />)
    try {
      const crest = view.crest()
      vi.spyOn(crest, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) })
      await act(async () => { crest.dispatchEvent(pointer('pointermove', 100, 0)) })
      // Nothing is set, so the crest keeps its resting CSS.
      expect(crest.style.getPropertyValue('--ry')).toBe('')
      expect(crest.style.getPropertyValue('--mx')).toBe('')
    } finally { view.cleanup() }
  })

  // The sweep's end (animationend) is a browser event jsdom does not map; the rendered check covers it.
  it('sweeps each time the card opens, never on first draw', async () => {
    const view = await render(<SupporterFoilCrest tenure="3m" label="Three months" sweep={0} />)
    try {
      expect(view.crest().classList.contains('is-sweeping')).toBe(false)
      await view.rerender(<SupporterFoilCrest tenure="3m" label="Three months" sweep={1} />)
      expect(view.crest().classList.contains('is-sweeping')).toBe(true)
    } finally { view.cleanup() }
  })
})
