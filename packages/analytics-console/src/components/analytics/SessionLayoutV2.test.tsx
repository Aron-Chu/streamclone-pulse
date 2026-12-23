import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AnalyticsStream, AnalyticsTopEmote } from '../../apiTypes.ts'
import { CopyMomentLink } from './CopyMomentLink.tsx'
import { StreamSidebar } from './StreamSidebar.tsx'
import { TopEmoteTable } from './TopEmoteTable.tsx'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const END = 'BIG DAY HUGE DRAMA NEW GAMES BIG NEWS !restedXP | @asmongold247'

describe('session layout v2: the streams list', () => {
  const streams = [
    ['1', 'GAME AWARDS FOREVER WOW', 47_300],
    ['2', 'FOREVER WOW RAID DAY', 40_100],
    ['3', 'MYTHIC PROG', 20_000],
  ].map(([streamId, words, peakViewers], i) => ({
    streamId, login: 'zackrawrr', title: `[DROPS ON] UNBANNED ${words} ${END}`, startedAt: `2026-12-0${9 - i}T18:42:00Z`,
    peakViewers, category: 'World of Warcraft',
  })) as AnalyticsStream[]

  const renderList = (compactRows: boolean) => render(
    <MemoryRouter>
      <StreamSidebar
        login="zackrawrr"
        streams={streams}
        activeID="1"
        compactRows={compactRows}
        buildSessionPath={(login, id) => `/analytics/${login}/${id}`}
        buildChannelPath={login => `/analytics/${login}`}
      />
    </MemoryRouter>,
  )

  it('shows one line of the words that differ, keeps the full title as the name, and draws the peak bar', () => {
    const { container } = renderList(true)
    const rows = [...container.querySelectorAll<HTMLAnchorElement>('a[data-stream-row-compact]')]
    expect(rows).toHaveLength(3)
    const titles = rows.map(row => row.querySelector<HTMLElement>('[data-stream-row-title]')!)
    // visible words: the hidden prefix and suffix are sr-only spans
    const shown = (el: HTMLElement) => [...el.childNodes].filter(node => node.nodeType === 3).map(node => node.textContent).join('')
    expect(titles.map(shown)).toEqual(['GAME AWARDS FOREVER WOW', 'FOREVER WOW RAID DAY', 'MYTHIC PROG'])
    expect(titles[0]!.title).toBe(streams[0]!.title)
    // read in full by a screen reader
    expect(titles[0]!.textContent).toContain(streams[0]!.title)
    expect(rows[0]!.getAttribute('aria-current')).toBe('page')
    expect(rows[0]!.querySelector<HTMLElement>('.ssl-row-pkb > i')!.style.width).toBe('100%')
    expect(rows[2]!.querySelector<HTMLElement>('.ssl-row-pkb > i')!.style.width).toBe('42.3%')
  })

  it('renders the shipped rows without the flag', () => {
    const { container } = renderList(false)
    expect(container.querySelectorAll('[data-stream-row-compact]')).toHaveLength(0)
    expect(container.querySelector('.sc-stream-row__title')!.textContent).toBe(streams[0]!.title)
  })
})

describe('session layout v2: the Emotes tab', () => {
  const emotes = [
    { key: 'seventv:abc123:LUL', name: 'LUL', count: 2_800, provider: 'seventv' },
    { key: 'bttv:9:catJAM', name: 'catJAM', count: 12, provider: 'bttv' },
  ] as AnalyticsTopEmote[]

  it('matches the chart key in another form (sameEmoteKey) and adds the map mark and the share', () => {
    const { container } = render(
      <TopEmoteTable emotes={emotes} selected={new Set(['seventv:LUL:LUL'])} plottedKeys={['seventv:LUL:LUL']} onSelect={vi.fn()} layout="v2" shareTotal={30_900} />,
    )
    const rows = [...container.querySelectorAll('button[data-emote-row]')]
    expect(rows[0]!.getAttribute('aria-pressed')).toBe('true')
    expect(rows[1]!.getAttribute('aria-pressed')).toBe('false')
    expect([...container.querySelectorAll('[data-emote-provider]')].map(el => el.getAttribute('data-field'))).toEqual(['seventv', 'bttv'])
    expect([...container.querySelectorAll('[data-emote-share]')].map(el => el.textContent)).toEqual([', 9% of emote uses', ', <1% of emote uses'])
    expect(screen.getByText('Share')).toBeTruthy()
  })

  it('without the flag only the exact key matches, as shipped', () => {
    const { container } = render(
      <TopEmoteTable emotes={emotes} selected={new Set(['seventv:LUL:LUL'])} plottedKeys={['seventv:LUL:LUL']} onSelect={vi.fn()} />,
    )
    expect(container.querySelector('button[data-emote-row]')!.getAttribute('aria-pressed')).toBe('false')
    expect(container.querySelector('[data-emote-share]')).toBeNull()
  })
})

describe('session layout v2: Copy link', () => {
  it('puts #t= in the address in place and copies it', async () => {
    window.history.pushState({ idx: 3 }, '', '/analytics/zackrawrr/1?returnTo=%2Fanalytics')
    const replace = vi.spyOn(window.history, 'replaceState')
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<CopyMomentLink seconds={4971.4} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /copy link/i }))
    })
    expect(replace).toHaveBeenCalledWith({ idx: 3 }, '', '/analytics/zackrawrr/1?returnTo=%2Fanalytics#t=4971')
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/analytics/zackrawrr/1?returnTo=%2Fanalytics#t=4971`)
    expect(screen.getByRole('button').textContent).toContain('Copied')
  })

  it('says the link is in the address bar when the clipboard is refused', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true })
    render(<CopyMomentLink seconds={60} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button'))
    })
    expect(screen.getByRole('button').textContent).toContain('Link in address bar')
    expect(window.location.hash).toBe('#t=60')
  })
})
