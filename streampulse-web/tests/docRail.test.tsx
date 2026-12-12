import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { DocRail } from '../src/ui/components/DocRail'

const ITEMS = [
  { id: 'intro', label: 'Intro' },
  { id: 'data', label: 'Data' },
  { id: 'changes', label: 'Changes' },
]

/** Lay out the three sections at the given heading tops and set the page's scroll metrics. */
function layout(tops: Record<string, number>, { scrollY, scrollHeight }: { scrollY: number; scrollHeight: number }) {
  for (const [id, top] of Object.entries(tops)) {
    const heading = document.createElement('h2')
    heading.id = id
    vi.spyOn(heading, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect)
    document.body.appendChild(heading)
  }
  Object.defineProperty(window, 'scrollY', { configurable: true, value: scrollY })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 600 })
  Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: scrollHeight })
}

function marked(): string | null {
  return screen.getByRole('navigation').querySelector('[aria-current="location"]')?.textContent ?? null
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('DocRail marked section', () => {
  it('reveals the complete chip on keyboard focus without moving the document', () => {
    render(<DocRail title="On this page" items={ITEMS} />)
    const link = screen.getByRole('link', { name: 'Changes' })
    const strip = link.closest('ol')!
    Object.defineProperties(strip, { clientWidth: { value: 366 }, scrollWidth: { value: 413 } })
    vi.spyOn(strip, 'getBoundingClientRect').mockReturnValue({ left: 12, right: 378 } as DOMRect)
    vi.spyOn(link, 'getBoundingClientRect').mockReturnValue({ left: 361, right: 425 } as DOMRect)
    const before = window.scrollY
    link.focus()
    expect(strip.scrollLeft).toBe(47)
    expect(window.scrollY).toBe(before)
  })

  it('marks the last section at the bottom of the page even when its heading stays below the read line', () => {
    layout({ intro: -900, data: 40, changes: 300 }, { scrollY: 1400, scrollHeight: 2000 })
    render(<DocRail title="On this page" items={ITEMS} />)
    expect(marked()).toBe('Changes')
  })

  it('keeps the section past the read line marked short of the bottom', () => {
    layout({ intro: -900, data: 40, changes: 300 }, { scrollY: 1000, scrollHeight: 2000 })
    render(<DocRail title="On this page" items={ITEMS} />)
    expect(marked()).toBe('Data')
  })

  it('keeps the first section marked on a page too short to scroll', () => {
    layout({ intro: 200, data: 320, changes: 440 }, { scrollY: 0, scrollHeight: 600 })
    render(<DocRail title="On this page" items={ITEMS} />)
    expect(marked()).toBe('Intro')
  })
})
