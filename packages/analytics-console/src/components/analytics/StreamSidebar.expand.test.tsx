import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnalyticsStream } from '../../apiTypes.ts'
import { StreamSidebar } from './StreamSidebar.tsx'

// Made-up streams: a shared start and end, and the words in the middle that change.
const MIDDLES = ['ALPHA RUN', 'BETA RAID NIGHT', 'GAMMA', 'DELTA DUNGEON DAY', 'EPSILON', 'ZETA QUEST', 'ETA', 'THETA TALK', 'IOTA', 'KAPPA CUP', 'LAMBDA', 'MU MARATHON']
const streams = MIDDLES.map((words, i) => ({
  streamId: String(9000 + i),
  login: 'testchan',
  title: `[TAG] HELLO ${words} SAME END FOR ALL`,
  startedAt: new Date(Date.parse('2026-11-30T18:00:00Z') - i * 86_400_000).toISOString(),
  peakViewers: 1000 + i * 10,
  category: 'Just Chatting',
})) as AnalyticsStream[]

const renderList = (props: Partial<Parameters<typeof StreamSidebar>[0]> = {}) => render(
  <MemoryRouter>
    <StreamSidebar
      login="testchan"
      streams={streams}
      activeID="9004"
      isLiveView={false}
      showLiveRow={false}
      compactRows
      buildSessionPath={(login, id) => `/analytics/${login}/${id}`}
      buildChannelPath={login => `/analytics/${login}`}
      {...props}
    />
  </MemoryRouter>,
)

// A small layout model for jsdom: both lists start 41 px down (under a 41 px header), list rows are 77 px, the
// panel's rows 97 px, and each list scrolls by its own scrollTop.
const HEADER = 41
const ROW = { list: 77, panel: 97 }
const scrollTops = new WeakMap<Element, number>()
const box = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 296, width: 296, x: 0, y: top, toJSON() {} }) as DOMRect

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollTop', {
    configurable: true,
    get(this: HTMLElement) { return scrollTops.get(this) ?? 0 },
    set(this: HTMLElement, value: number) { scrollTops.set(this, Math.max(0, value)) },
  })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.matches('.ssp-sl-sc, .ssl-xp-sc')) return box(HEADER, 600)
    if (this.dataset.streamRowId != null) {
      const list = this.closest<HTMLElement>('.ssp-sl-sc, .ssl-xp-sc')!
      const height = list.matches('.ssl-xp-sc') ? ROW.panel : ROW.list
      const index = [...list.querySelectorAll('[data-stream-row-id]')].indexOf(this)
      return box(HEADER + index * height - list.scrollTop, height)
    }
    return box(0, 0)
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  delete (HTMLElement.prototype as { scrollTop?: number }).scrollTop
  delete (window as { matchMedia?: unknown }).matchMedia
})

const list = (container: HTMLElement) => container.querySelector<HTMLElement>('.ssp-sl-sc')!
const panel = (container: HTMLElement) => container.querySelector<HTMLElement>('.ssl-xp')
const panelList = (container: HTMLElement) => container.querySelector<HTMLElement>('.ssl-xp-sc')!
const expandButton = () => screen.getByRole('button', { name: 'Expand streams' })
// The panel mounts at the list's width and opens on the next frame, so the clipped start is painted first.
const nextFrame = () => act(async () => { await new Promise<void>(done => requestAnimationFrame(() => done())) })
const reduceMotion = () => {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('reduce') || query.includes('min-width'),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia
}

describe('StreamSidebar v2 Expand (session motion ★A)', () => {
  it('has no Expand without the v2 layout, or with no rows yet', () => {
    const { unmount } = renderList({ compactRows: false })
    expect(screen.queryByRole('button', { name: /expand/i })).toBeNull()
    unmount()
    renderList({ streams: [], loading: true })
    expect(screen.queryByRole('button', { name: /expand/i })).toBeNull()
  })

  it('opens a panel of whole titles, shared words dimmed, and says so on the button', async () => {
    const { container } = renderList()
    const button = expandButton()
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(button.textContent).toContain('Expand')
    expect(panel(container)).toBeNull()

    fireEvent.click(button)
    const region = screen.getByRole('region', { name: 'Streams, expanded' })
    expect(region.getAttribute('data-xp')).toBe('mount')
    await nextFrame()
    expect(region.getAttribute('data-xp')).toBe('open')
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(button.getAttribute('aria-controls')).toBe(region.id)
    // the clipped start is the list's own width
    expect(region.style.getPropertyValue('--ssl-xp-from')).toMatch(/px$/)

    const rows = [...region.querySelectorAll<HTMLAnchorElement>('a[data-stream-row-full]')]
    expect(rows).toHaveLength(streams.length)
    expect(region.querySelectorAll('[data-stream-row-compact]')).toHaveLength(0)
    const title = rows[1]!.querySelector<HTMLElement>('[data-stream-row-title]')!
    expect(title.querySelector('.ssl-xp-m')!.textContent).toBe('BETA RAID NIGHT')
    expect([...title.querySelectorAll('.ssl-xp-sh')].map(el => el.textContent)).toEqual(['[TAG] HELLO ', ' SAME END FOR ALL'])
    expect(title.textContent).toContain(streams[1]!.title)
    // the stream you're on is marked in the panel too (its teal edge is CSS)
    expect(region.querySelector('[aria-current="page"]')!.getAttribute('data-stream-row-id')).toBe('9004')
    expect(region.querySelector('[aria-current="page"]')!.className).toContain('ssl-row-on')

    // focus moves into the panel, onto Collapse; the list under it leaves the tab order
    const collapse = screen.getByRole('button', { name: 'Collapse streams' })
    expect(document.activeElement).toBe(collapse)
    expect(collapse.getAttribute('aria-expanded')).toBe('true')
    expect((list(container) as HTMLElement & { inert?: boolean }).inert).toBe(true)
    expect((region as HTMLElement & { inert?: boolean }).inert).not.toBe(true)
  })

  it('keeps your place both ways: the first stream in view stays at the same offset', async () => {
    const { container } = renderList()
    // the list scrolled so the 4th stream (9003) is 20 px cut off at the top
    list(container).scrollTop = 3 * ROW.list + 20
    fireEvent.click(expandButton())
    expect(panelList(container).scrollTop).toBe(3 * ROW.panel + 20)
    await nextFrame()

    // in the panel, scroll so the 6th stream (9005) is 10 px cut off, then collapse
    panelList(container).scrollTop = 5 * ROW.panel + 10
    fireEvent.click(screen.getByRole('button', { name: 'Collapse streams' }))
    expect(list(container).scrollTop).toBe(5 * ROW.list + 10)
  })

  it('Escape closes it ahead of the page, and focus goes back to Expand', async () => {
    const { container } = renderList()
    const pageEscape = vi.fn()
    document.addEventListener('keydown', pageEscape)
    try {
      fireEvent.click(expandButton())
      await nextFrame()
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
      expect(pageEscape).not.toHaveBeenCalled()
      // the clip back plays, then the panel goes
      expect(panel(container)!.getAttribute('data-xp')).toBe('closing')
      expect(expandButton().getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(expandButton())
      expect((list(container) as HTMLElement & { inert?: boolean }).inert).toBe(false)
      await act(async () => { await new Promise(done => setTimeout(done, 320)) })
      expect(panel(container)).toBeNull()
    } finally {
      document.removeEventListener('keydown', pageEscape)
    }
  })

  it('with reduced motion it closes at once', async () => {
    reduceMotion()
    const { container } = renderList()
    fireEvent.click(expandButton())
    await nextFrame()
    expect(panel(container)!.getAttribute('data-xp')).toBe('open')
    fireEvent.click(screen.getByRole('button', { name: 'Collapse streams' }))
    expect(panel(container)).toBeNull()
    expect(document.activeElement).toBe(expandButton())
  })

  it('a press outside closes it; a press on the dimmed chart is taken by the panel alone', () => {
    reduceMotion()
    const { container } = render(
      <MemoryRouter>
        <div data-analytics-console-grid="">
          <section data-analytics-center-column=""><div data-testid="chart" /></section>
          <aside data-analytics-stream-column="">
            <StreamSidebar
              login="testchan"
              streams={streams}
              activeID="9004"
              isLiveView={false}
              showLiveRow={false}
              compactRows
              buildSessionPath={(login, id) => `/analytics/${login}/${id}`}
              buildChannelPath={login => `/analytics/${login}`}
            />
          </aside>
          <aside data-analytics-right-column=""><button type="button">Moment</button></aside>
        </div>
      </MemoryRouter>,
    )
    const pagePress = vi.fn((event: Event) => event.defaultPrevented)
    document.addEventListener('pointerdown', pagePress)
    try {
      fireEvent.click(expandButton())
      // inside the panel: stays open
      fireEvent.pointerDown(panelList(container))
      expect(panel(container)).not.toBeNull()
      // on the dimmed chart: closes, and the chart's own outside-press handler sees it as handled
      fireEvent.pointerDown(screen.getByTestId('chart'))
      expect(panel(container)).toBeNull()
      expect(pagePress).toHaveLastReturnedWith(true)
      // elsewhere (the Moments column): closes and goes through
      fireEvent.click(expandButton())
      fireEvent.pointerDown(screen.getByRole('button', { name: 'Moment' }))
      expect(panel(container)).toBeNull()
      expect(pagePress).toHaveLastReturnedWith(false)
    } finally {
      document.removeEventListener('pointerdown', pagePress)
    }
  })

  it('opening a stream from the panel closes it and puts focus on that stream in the list', () => {
    reduceMotion()
    const { container } = renderList()
    fireEvent.click(expandButton())
    const target = panel(container)!.querySelector<HTMLAnchorElement>('[data-stream-row-id="9007"]')!
    fireEvent.click(target, { button: 0 })
    expect(panel(container)).toBeNull()
    expect(document.activeElement).toBe(list(container).querySelector('[data-stream-row-id="9007"]'))
  })

  it('scopes every rule of its stylesheet under the v2 switch', () => {
    const cssPath = resolve(__dirname, '../../../../../streampulse-web/src/ui/charts/sp-session-streams-v2.css')
    if (!existsSync(cssPath)) return
    const css = readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const preludes = [...css.matchAll(/([^{}]+)\{/g)].map(match => match[1]!.trim()).filter(prelude => !prelude.startsWith('@'))
    expect(preludes.length).toBeGreaterThan(10)
    for (const prelude of preludes) {
      // split the selector list on commas outside parentheses
      const selectors: string[] = []
      let depth = 0
      let current = ''
      for (const ch of prelude) {
        if (ch === '(') depth += 1
        if (ch === ')') depth -= 1
        if (ch === ',' && depth === 0) {
          selectors.push(current.trim())
          current = ''
        } else current += ch
      }
      selectors.push(current.trim())
      for (const selector of selectors) expect(selector.startsWith('[data-session-layout="v2"]'), selector).toBe(true)
    }
  })
})
