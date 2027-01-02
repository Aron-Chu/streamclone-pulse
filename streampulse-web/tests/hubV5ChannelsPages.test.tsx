import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { normalizePublicHub, type HubLiveChannel } from '../src/lib/publicHub'
import { HubV5Channels } from '../src/ui/components/hub/v5/HubV5Channels'
import { hubChannelPages } from '../src/ui/components/hub/v5/hubV5Model'

const hub = normalizePublicHub(JSON.parse(readFileSync(resolve(__dirname, 'fixtures/hub_screener_down_20261030.json'), 'utf8')))
/** `count` made-up channels, the most watched first. */
const channels = (count: number): HubLiveChannel[] => Array.from({ length: count }, (_, i) => ({
  ...hub.liveChannels[0]!, login: `channel${i + 1}`, displayName: `Channel${i + 1}`, streamId: `s${i + 1}`, viewers: 100_000 - i, category: i < 30 ? 'Chess' : 'Art',
}))
const list = (live: readonly HubLiveChannel[], game: string | null = null, placeKey?: string) => (
  <HubV5Channels live={live} poolSize={500} nowMs={Date.parse(hub.generatedAt)} game={game} onClearGame={() => {}} windowKey="24h" placeKey={placeKey} />
)
const logins = () => Array.from(document.querySelectorAll<HTMLElement>('.hp-ch > li[data-login]')).map((li) => li.dataset.login)
const pager = () => screen.getByRole('navigation', { name: 'Channel pages' })
const go = (name: string) => fireEvent.click(within(pager()).getByRole('button', { name }))
const current = () => pager().querySelector('[aria-current="page"]')?.textContent

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Channels: 24 rows a page with page numbers (small ideas board, 31 Dec, pick 6A; sides 2, 1 Jan)', () => {
  Element.prototype.scrollIntoView = vi.fn()

  it('draws the ends, this page and its neighbours, and never a gap for one number', () => {
    const line = (page: number, pages: number) => hubChannelPages(page, pages).map((p) => p ?? '…').join(' ')
    expect(line(1, 20)).toBe('1 2 3 4 … 20')
    expect(line(3, 20)).toBe('1 2 3 4 … 20')
    expect(line(4, 20)).toBe('1 2 3 4 5 … 20')
    expect(line(10, 20)).toBe('1 … 9 10 11 … 20')
    expect(line(17, 20)).toBe('1 … 16 17 18 19 20')
    expect(line(20, 20)).toBe('1 … 17 18 19 20')
    expect(line(1, 2)).toBe('1 2')
    expect(line(3, 5)).toBe('1 2 3 4 5')
    for (let pages = 1; pages <= 30; pages += 1) for (let page = 1; page <= pages; page += 1) {
      const drawn = hubChannelPages(page, pages)
      expect(drawn.length).toBeLessThanOrEqual(7)
      expect(drawn).toContain(page)
      expect(drawn.at(-1)).toBe(pages)
    }
  })

  it('opens on the first 24, jumps ahead and goes back, from the heading over the rows', () => {
    render(<MemoryRouter>{list(channels(487))}</MemoryRouter>)
    expect(logins()).toHaveLength(24)
    expect(pager().textContent).toContain('1–24 of 487')
    expect(within(pager()).getByRole('button', { name: 'Previous page' }).getAttribute('aria-disabled')).toBe('true')
    go('Page 4')
    expect(logins()[0]).toBe('channel73')
    expect(pager().textContent).toContain('73–96 of 487')
    expect(current()).toBe('4')
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Channels' }))
    expect(screen.getByText('Page 4 of 21').getAttribute('role')).toBe('status')
    go('Previous page')
    expect(logins()[0]).toBe('channel49')
    go('Page 21')
    expect(logins()).toHaveLength(7)
    expect(pager().textContent).toContain('481–487 of 487')
    go('Next page')
    expect(current()).toBe('21')
  })

  it('has shorter pages where the rows are in one column, and shorter again on a phone', () => {
    const at = (width: number) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: width <= Number(/max-width: (\d+)px/.exec(q)?.[1] ?? 0), media: q, addEventListener() {}, removeEventListener() {} }))
    for (const [width, rows] of [[1100, 24], [1099, 12], [720, 12], [719, 8]] as const) {
      at(width)
      render(<MemoryRouter>{list(channels(60))}</MemoryRouter>)
      expect(logins(), `${width} px`).toHaveLength(rows)
      cleanup()
    }
  })

  it('has no page numbers for one page, and a sort, a filter or a game starts at the first page', () => {
    const live = channels(60)
    const { rerender } = render(<MemoryRouter>{list(live)}</MemoryRouter>)
    go('Page 3')
    fireEvent.click(screen.getByRole('button', { name: 'Most chat' }))
    expect(current()).toBe('1')
    go('Page 2')
    fireEvent.change(screen.getByRole('textbox', { name: 'Filter channels or games' }), { target: { value: 'channel1' } })
    expect(logins()).toHaveLength(11)
    expect(screen.queryByRole('navigation', { name: 'Channel pages' })).toBeNull()
    fireEvent.change(screen.getByRole('textbox', { name: 'Filter channels or games' }), { target: { value: '' } })
    go('Page 2')
    rerender(<MemoryRouter>{list(live, 'Chess')}</MemoryRouter>)
    expect(current()).toBe('1')
    expect(pager().textContent).toContain('of 30')
  })

  it('keeps the page through a new read, and ends on the last page when the list gets shorter', () => {
    const { rerender } = render(<MemoryRouter>{list(channels(60))}</MemoryRouter>)
    go('Page 3')
    rerender(<MemoryRouter>{list(channels(61))}</MemoryRouter>)
    expect(current()).toBe('3')
    rerender(<MemoryRouter>{list(channels(40))}</MemoryRouter>)
    expect(current()).toBe('2')
    expect(logins()).toHaveLength(16)
  })

  it('opens the same page again when the reader comes back from a stream', () => {
    const Stream = () => {
      const navigate = useNavigate()
      return <><button type="button" onClick={() => navigate(-1)}>Back</button><Link to="/analytics">Hub</Link></>
    }
    const live = channels(60)
    const Hub = () => list(live, null, useLocation().key)
    render(
      <MemoryRouter initialEntries={['/analytics']}>
        <Routes><Route path="/analytics" element={<Hub />} /><Route path="*" element={<Stream />} /></Routes>
      </MemoryRouter>,
    )
    go('Page 2')
    fireEvent.click(screen.getByRole('link', { name: /Channel30/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(current()).toBe('2')
    // a fresh visit starts at the top
    fireEvent.click(screen.getByRole('link', { name: /Channel30/ }))
    fireEvent.click(screen.getByRole('link', { name: 'Hub' }))
    expect(current()).toBe('1')
  })
})
