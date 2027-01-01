import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

// Synthetic entries in recapIndex's shape (scripts/recap-pilot.mjs).
const list = vi.hoisted(() => [] as Record<string, unknown>[])
vi.mock('../src/generated/recap-page-list.json', () => ({ default: list }))
vi.mock('../src/hooks/useMomentProfiles', () => ({ useMomentProfiles: (faces: unknown[]) => faces }))

const base = { heading: 'x', kind: 'channel', moments: [{ offsetSeconds: 1202 }], strip: { lengthSeconds: 7200, recordedSeconds: 7259 } }
const newest = { ...base, path: '/analytics/otherchan', login: 'otherchan', name: 'Other', startedAt: '2026-12-10T10:00:00Z' }
const watchable = { ...base, path: '/analytics/fixturechan', login: 'fixturechan', name: 'Fixture Chan', startedAt: '2026-12-08T10:00:00Z',
  avatarUrl: 'https://static-cdn.jtvnw.net/jtv_user_pictures/fixture-profile_image-300x300.png',
  cover: { code: 'KEKW', imageUrl: 'https://cdn.7tv.app/emote/1/4x.webp', of: 'minute' },
  replay: { url: 'https://www.twitch.tv/videos/1?t=595s', vodSeconds: 595 } }
const stream = { ...base, path: '/analytics/zackrawrr/123', kind: 'stream', login: 'zackrawrr', name: 'zackrawrr', heading: 'Asmongold Twitch chat recap, Oct 1, 2026', startedAt: '2026-10-01T10:00:00Z',
  strip: { lengthSeconds: 1800, recordedSeconds: null } }

/** The page sorts its list once, when it loads, so each fixture loads it again. */
async function page(...entries: Record<string, unknown>[]) {
  list.splice(0, list.length, ...entries)
  vi.resetModules()
  const { default: Recaps } = await import('../src/routes/public/Recaps')
  const { MemoryRouter: Router } = await import('react-router-dom')
  render(<Router><Recaps /></Router>)
  return [...document.querySelectorAll<HTMLElement>('.recap-poster')]
}
afterEach(() => cleanup())

describe('/recaps', () => {
  it('leads with the streams you can still watch, then the newest, each a full page load', async () => {
    const posters = await page(newest, stream, watchable)
    expect(posters.map((poster) => within(poster).getByRole('heading', { level: 2 }).textContent)).toEqual([
      'Fixture Chan Twitch chat recap, Dec 8, 2026', 'Other Twitch chat recap, Dec 10, 2026', 'Asmongold Twitch chat recap, Oct 1, 2026',
    ])
    const links = posters.map((poster) => poster.querySelector('h2 a')!)
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/analytics/fixturechan', '/analytics/otherchan', '/analytics/zackrawrr/123'])
    // Plain anchors, not router links: the reviewed summary ships only in the recap's own document.
    for (const link of links) expect(link.hasAttribute('data-discover')).toBe(false)
    expect(screen.getByText(/One is still up to watch\./)).toBeTruthy()
  })

  it('shows the emote, the top minute and how long the stream ran', async () => {
    const [poster, plain, short] = await page(watchable, newest, stream)
    expect(within(poster).getByAltText('KEKW emote').getAttribute('src')).toBe('https://cdn.7tv.app/emote/1/4x.webp')
    expect(poster.querySelector('.recap-poster__time')!.textContent).toBe('Top moment at 0:20:02')
    expect(poster.querySelector('p')!.textContent).toBe('Dec 8, 2026 · 2h 1m')
    expect(plain.querySelector('.recap-picture__initials')!.textContent).toBe('OT')
    // With no recorded length, the last measured minute stands in for it.
    expect(short.querySelector('p')!.textContent).toBe('Oct 1, 2026 · 30m')
  })

  it('falls back to initials when a picture will not load', async () => {
    const [poster] = await page(watchable)
    fireEvent.error(within(poster).getByAltText('KEKW emote'))
    fireEvent.error(poster.querySelector('img.recap-poster__face')!)
    expect(poster.querySelector('img')).toBeNull()
    expect(poster.querySelector('.recap-picture__initials')!.textContent).toBe('FC')
  })

  it('shows the stream at its top minute with the emote in the corner, and the emote alone once the recording is gone', async () => {
    const [poster] = await page({ ...watchable, frame: { sheet: 'https://example.cloudfront.net/a_1/storyboards/1-high-0.jpg', tile: 38 } })
    const still = poster.querySelector<HTMLImageElement>('.recap-picture__frame img')!
    // Frame 38 of a sheet five across: the fourth in the eighth row.
    expect([still.style.left, still.style.top]).toEqual(['-300%', '-700%'])
    expect(within(poster).getByAltText('KEKW emote').className).toBe('recap-picture__badge')
    fireEvent.error(still)
    expect(poster.querySelector('.recap-picture__frame')).toBeNull()
    expect(within(poster).getByAltText('KEKW emote').className).toBe('recap-picture__emote')
  })

  it('offers Watch only where the replay was checked, at its own time', async () => {
    const [poster, plain] = await page(watchable, newest)
    const watch = within(poster).getByRole('link', { name: 'Watch Fixture Chan on Twitch at 0:09:55' })
    expect(watch.getAttribute('href')).toBe('https://www.twitch.tv/videos/1?t=595s')
    expect(within(plain).getAllByRole('link')).toHaveLength(1)
  })

  it('says so when there is nothing reviewed', async () => {
    expect(await page()).toHaveLength(0)
    expect(screen.getByText('No reviewed recaps yet.')).toBeTruthy()
    expect(screen.queryByText('How we count')).toBeNull()
  })
})
