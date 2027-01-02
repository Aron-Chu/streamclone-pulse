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

const LOUD = '🎈 BALLOONFEST 🎈 PEELED ORANGES 🎈 2026 HITS AND MISSES 🎈 KITEWATCH 🎈 COZY LANTERNS 🎈'

describe('session layout v2: the streams list', () => {
  const streams = [LOUD, 'Quiet pottery evening', 'Quiet pottery evening, part two'].map((title, i) => ({
    streamId: String(i + 1), login: 'harborlight', title, startedAt: `2026-12-0${9 - i}T18:42:00Z`,
    peakViewers: 22_700, category: 'Pottery', live: i === 0,
  })) as unknown as AnalyticsStream[]

  const renderList = (layoutV2: boolean) => render(
    <MemoryRouter>
      <StreamSidebar
        login="harborlight"
        streams={streams}
        activeID="1"
        layoutV2={layoutV2}
        buildSessionPath={(login, id) => `/analytics/${login}/${id}`}
        buildChannelPath={login => `/analytics/${login}`}
      />
    </MemoryRouter>,
  )

  it('shows each full title, with the date and the peak above it and the game under it', () => {
    const { container } = renderList(true)
    const rows = [...container.querySelectorAll<HTMLAnchorElement>('a[data-stream-row-id]')]
    expect(rows).toHaveLength(3)
    const titles = rows.map(row => row.querySelector<HTMLElement>('[data-stream-row-title]')!)
    titles.forEach((title, i) => {
      expect(title.title).toBe(streams[i]!.title)
      expect(title.textContent).toContain(streams[i]!.title)
      expect(rows[i]!.textContent).toContain(streams[i]!.title) // the link's name
    })
    expect([...rows[0]!.children].map(el => el.classList[0])).toEqual(['ssl-row-d', 'ssl-row-pk', 'ssl-row-t', 'ssl-row-b', 'ssl-row-g'])
    expect(rows[0]!.querySelector('.ssl-row-pk')!.textContent).toContain('peak 22.7K')
    expect(rows[0]!.querySelector('.ssl-row-g')!.textContent).toContain('Pottery') // one cover, its name for screen readers
    expect(rows[0]!.querySelectorAll('.ssl-row-g img').length).toBeLessThanOrEqual(1)
    // with no cover art, its initials are for the eye only
    expect(rows[0]!.querySelector('[data-game-cover="initials"]')!.getAttribute('aria-hidden')).toBe('true')
    expect(rows[0]!.getAttribute('aria-current')).toBe('page')
    expect(rows[1]!.hasAttribute('aria-current')).toBe(false)
    expect(screen.queryByRole('button', { name: /expand/i })).toBeNull()
  })

  it('renders the shipped rows without the flag', () => {
    const { container } = renderList(false)
    expect(container.querySelector('.ssl-row')).toBeNull()
    expect(container.querySelector('.sc-stream-row__title')!.textContent).toBe(LOUD)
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

  it.each([
    ['refused', { writeText: () => Promise.reject(new Error('denied')) }],
    ['missing', undefined],
  ])('clipboard %s: keeps the link on the card, says so once and leaves focus alone', async (_, clipboard) => {
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true })
    const { rerender } = render(<CopyMomentLink seconds={60} />)
    const button = screen.getByRole('button', { name: 'Copy link' })
    button.focus()
    await act(async () => { fireEvent.click(button) })
    expect(window.location.hash).toBe('#t=60')
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Couldn’t copy. Select this link instead' })
    expect(field.value).toBe(window.location.href)
    expect(field.readOnly).toBe(true)
    expect(screen.getByRole('status').textContent).toMatch(/^Couldn’t copy/)
    expect(document.activeElement).toBe(button)
    field.focus()
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, field.value.length])
    // the link belongs to that minute only
    rerender(<CopyMomentLink seconds={120} />)
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('a copy that works after one that did not takes the field away', async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new Error('denied')).mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<CopyMomentLink seconds={60} />)
    await act(async () => { fireEvent.click(screen.getByRole('button')) })
    expect(screen.getByRole('textbox')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button')) })
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('Link copied')
  })

  it('on a bar of several minutes, names the one minute its link opens', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<CopyMomentLink seconds={3 * 3600 + 43 * 60} barMinutes={2} />)
    const button = screen.getByRole('button', { name: 'Copy link to 3:43:00' })
    expect(button.textContent).toBe('Copy link to 3:43:00')
    expect(button.title).toBe('The numbers here average 2 minutes. The link opens one of them, 3:43:00.')
    await act(async () => { fireEvent.click(button) })
    expect(writeText.mock.lastCall![0]).toMatch(/#t=13380$/)
  })
})
