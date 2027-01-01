import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { StreamerChatStats, type StreamerChatStatsLive } from '../src/ui/components/StreamerChatStats'
import { prerenderPublicPage } from '../src/prerender'

afterEach(cleanup)

// The curated names, in the list's own order (alphabetical by name).
const LISTED = ['zackrawrr', 'auronplay', 'caedrel', 'caseoh_', 'cinna', 'hasanabi', 'ibai', 'ishowspeed', 'jasontheween',
  'jynxzi', 'kaicenat', 'lacy', 'marlon', 'ohnepixel', 'pokimane', 'rubius', 'stableronaldo', 'theburntpeanut', 'xqc']

// Made-up Hub rows: three listed names live (one by a different letter case), and two channels that are not in the list.
const LIVE: StreamerChatStatsLive[] = [
  { login: 'caedrel', category: 'League of Legends', viewers: 21_400 },
  { login: 'fakechan01', category: 'Just Chatting', viewers: 90_000 },
  { login: 'XQC', category: 'Just Chatting', viewers: 48_000, profileImageUrl: 'https://static-cdn.jtvnw.net/jtv_user_pictures/x-profile_image-300x300.png' },
  { login: 'lacy', viewers: 6_200 },
  { login: 'fakechan02', viewers: 120 },
]

const listLogins = (root: HTMLElement) => within(root.querySelector<HTMLElement>('.streamer-chat-stats__list')!)
  .getAllByRole('link').map((a) => a.getAttribute('href')!.replace('/analytics/', ''))

const marked = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>('.streamer-chat-stats__list li'))
  .filter((li) => li.querySelector('.streamer-chat-stats__ldot'))

describe('the front page streamer list marks who is live (front accuracy board N1)', () => {
  it('looks as it does today without live data: the Hub page and the guide pass nothing', () => {
    const { container } = render(<MemoryRouter><StreamerChatStats browse={false} /></MemoryRouter>)
    expect(container.querySelector('.streamer-chat-stats__ldot')).toBeNull()
    expect(container.querySelector('.streamer-chat-stats__cnt')).toBeNull()
    expect(container.textContent).not.toMatch(/live now|watching/i)
    expect(listLogins(container)).toEqual(LISTED)
  })

  it('marks the live ones in place, with a dot and the count at the end of the line, and adds no rows or headings', () => {
    const { container } = render(<MemoryRouter><StreamerChatStats live={LIVE} /></MemoryRouter>)
    expect(listLogins(container)).toEqual(LISTED)
    expect(container.querySelectorAll('.streamer-chat-stats__list li')).toHaveLength(LISTED.length)
    // no Live now cards, no Live now or All streamers heading
    expect(container.querySelectorAll('ul')).toHaveLength(1)
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Twitch chat stats by streamer'])
    expect(container.querySelector('img')).toBeNull()
    const rows = marked(container)
    expect(rows.map((li) => li.querySelector('a')!.getAttribute('href'))).toEqual(['/analytics/caedrel', '/analytics/lacy', '/analytics/xqc'])
    // the number only, after the name and before the arrow, like Twitch's sidebar
    expect(rows.map((li) => li.querySelector('.streamer-chat-stats__cnt')!.textContent)).toEqual(['21K', '6.2K', '48K'])
    for (const li of rows) {
      const link = li.querySelector('a')!
      const parts = Array.from(link.children).map((el) => el.className)
      expect(parts).toEqual(['streamer-chat-stats__name', 'streamer-chat-stats__cnt', 'streamer-chat-stats__arrow'])
      expect(li.querySelector('.streamer-chat-stats__ldot')!.getAttribute('aria-hidden')).toBe('true')
      expect(li.querySelector('.streamer-chat-stats__cnt')!.getAttribute('aria-hidden')).toBe('true')
    }
    // nothing outside the list, no category, and no "3 of 19", "3 live" or "offline"
    expect(container.textContent).not.toContain('fakechan')
    expect(container.textContent).not.toContain('Just Chatting')
    expect(container.textContent).not.toMatch(/\d+\s*(of|\/)\s*\d+|offline|not live|\d+ live/i)
  })

  it('gives a live link a name with its count, and leaves the others as they were', () => {
    const { container } = render(<MemoryRouter><StreamerChatStats live={LIVE} /></MemoryRouter>)
    const list = container.querySelector<HTMLElement>('.streamer-chat-stats__list')!
    expect(within(list).getByRole('link', { name: /^xQc\s*, live now, 48K watching$/ })).toBeTruthy()
    expect(within(list).getByRole('link', { name: /^Lacy\s*, live now, 6\.2K watching$/ })).toBeTruthy()
    expect(within(list).getByRole('link', { name: 'Ibai' })).toBeTruthy()
    expect(within(list).getByRole('link', { name: /^Asmongold/ })).toBeTruthy()
  })

  it('marks nothing when none of the listed names are live, or there is no Hub answer', () => {
    const { container, rerender } = render(<MemoryRouter><StreamerChatStats live={[{ login: 'fakechan01', viewers: 5 }]} /></MemoryRouter>)
    expect(container.querySelector('.streamer-chat-stats__ldot')).toBeNull()
    expect(container.querySelector('.streamer-chat-stats__cnt')).toBeNull()
    rerender(<MemoryRouter><StreamerChatStats live={[]} /></MemoryRouter>)
    expect(container.querySelector('.streamer-chat-stats__ldot')).toBeNull()
    rerender(<MemoryRouter><StreamerChatStats live={null} /></MemoryRouter>)
    expect(container.querySelector('.streamer-chat-stats__ldot')).toBeNull()
    expect(container.textContent).not.toMatch(/live now|watching/i)
    expect(listLogins(container)).toEqual(LISTED)
  })

  it('prerenders the front page with every listed link and no live marks', () => {
    const html = prerenderPublicPage('/')
    for (const login of LISTED) expect(html).toContain(`href="/analytics/${login}"`)
    expect(html).not.toContain('Live now')
    expect(html).not.toContain('streamer-chat-stats__ldot')
    expect(html).not.toContain('streamer-chat-stats__cnt')
  })
})
