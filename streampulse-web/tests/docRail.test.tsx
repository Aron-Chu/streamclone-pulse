import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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
  return screen.getByRole('navigation').querySelector(':scope > ol [aria-current="location"]')?.textContent ?? null
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('DocRail marked section', () => {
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

// Phones and tablets have no room for the rail: the same list sits in a closed disclosure at the top.
describe('DocRail list on narrow screens', () => {
  const list = () => document.querySelector<HTMLDetailsElement>('details.doc__toc')!
  function openList() {
    render(<><DocRail title="Sections" items={ITEMS} /><button type="button">After</button></>)
    list().open = true
    return within(list())
  }

  it('starts closed, names itself, and holds every section in order', () => {
    render(<DocRail title="Sections" items={ITEMS} />)
    expect(list().open).toBe(false)
    expect(list().querySelector('summary')!.textContent).toBe('On this page')
    expect([...list().querySelectorAll('a')].map(link => link.getAttribute('href'))).toEqual(['#intro', '#data', '#changes'])
  })

  it('closes once a section is picked', () => {
    fireEvent.click(openList().getByText('Data'))
    expect(list().open).toBe(false)
  })

  it('closes on Escape and gives focus back to its button', () => {
    const link = openList().getByText('Changes')
    link.focus()
    fireEvent.keyDown(link, { key: 'Escape' })
    expect(list().open).toBe(false)
    expect(document.activeElement).toBe(list().querySelector('summary'))
  })

  it('closes when keyboard focus moves past it, so it never covers the focused control', () => {
    openList().getByText('Changes').focus()
    screen.getByRole('button', { name: 'After' }).focus()
    expect(list().open).toBe(false)
  })
})
