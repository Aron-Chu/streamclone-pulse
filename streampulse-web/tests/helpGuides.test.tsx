import { existsSync, readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { GROWTH_PAGES } from '../src/lib/growthPages'
import { GUIDES, GUIDES_PATH } from '../src/routes/public/guides/guideList'
import GuidesIndex from '../src/routes/public/guides/GuidesIndex'
import SaveTwitchStreamsGuide from '../src/routes/public/guides/SaveTwitchStreamsGuide'
import WatchOldTwitchStreamsGuide from '../src/routes/public/guides/WatchOldTwitchStreamsGuide'
import RewindTwitchStreamGuide from '../src/routes/public/guides/RewindTwitchStreamGuide'
import TwitchChatHistoryGuide from '../src/routes/public/guides/TwitchChatHistoryGuide'

const PAGES = [
  ['/guides/save-twitch-streams', SaveTwitchStreamsGuide],
  ['/guides/watch-old-twitch-streams', WatchOldTwitchStreamsGuide],
  ['/guides/rewind-twitch-stream', RewindTwitchStreamGuide],
  ['/guides/twitch-chat-history', TwitchChatHistoryGuide],
] as const
function show(path: string, Page: () => React.JSX.Element) {
  render(<MemoryRouter initialEntries={[path]}><Routes><Route path={path} element={<Page />} /></Routes></MemoryRouter>)
}
afterEach(() => cleanup())

describe('guides', () => {
  it('lists every guide on /guides, and gives each a page, a sitemap line and a search title', () => {
    show(GUIDES_PATH, GuidesIndex)
    const listed = [...document.querySelectorAll('.docs-rows a')].map((link) => link.getAttribute('href'))
    expect(listed).toEqual(GUIDES.map((guide) => guide.path))
    const sitemap = readFileSync('public/sitemap.xml', 'utf8')
    for (const path of [GUIDES_PATH, ...listed]) {
      expect(sitemap, path!).toContain(`<loc>https://streampulse.stream${path}</loc>`)
      expect(GROWTH_PAGES.some((page) => page.canonicalPath === path && page.robots === 'index,follow'), path!).toBe(true)
    }
  })

  it.each(PAGES)('%s answers first, names its sections and says when it was checked', (path, Page) => {
    show(path, Page)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(document.querySelector('.doc__lede')!.textContent!.length).toBeGreaterThan(40)
    for (const link of document.querySelectorAll('.doc__rail > ol a')) expect(document.getElementById(link.getAttribute('href')!.slice(1)), link.textContent!).toBeTruthy()
    expect(document.querySelector('.doc__meta')!.textContent).toMatch(/^Checked December 29, 2026 against .*Twitch/)
    const menu = screen.getByRole('navigation', { name: 'Help pages' })
    expect(menu.querySelector('[aria-current="page"]')!.getAttribute('href')).toBe(path)
  })

  it('opens the page list on a phone and closes it with Escape', () => {
    show('/guides/rewind-twitch-stream', RewindTwitchStreamGuide)
    const menu = screen.getByRole('navigation', { name: 'Help pages' })
    const button = within(menu).getByRole('button')
    expect(button.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(button)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    fireEvent.keyDown(button, { key: 'Escape' })
    expect(button.getAttribute('aria-expanded')).toBe('false')
  })

  it('keeps the help pages grey', () => {
    expect(existsSync('src/routes/public/guides/help-shell.css')).toBe(true)
    const css = readFileSync('src/routes/public/guides/help-shell.css', 'utf8')
    for (const [hex, r, g, b] of css.matchAll(/#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})\b/g)) {
      const [x, y, z] = [r, g, b].map((part) => parseInt(part, 16))
      expect(Math.max(x, y, z) - Math.min(x, y, z), hex).toBeLessThanOrEqual(12)
    }
  })
})
