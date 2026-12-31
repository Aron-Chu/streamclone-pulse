import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolvePageMetadata } from '../src/lib/pageMetadata'
import ApiReference from '../src/routes/public/docs/ApiReference'
import Connector from '../src/routes/public/docs/Connector'
import DocsHome from '../src/routes/public/docs/DocsHome'

const PAGES = [['/docs', DocsHome], ['/docs/api', ApiReference], ['/docs/connector', Connector]] as const
const show = (path: string, Page: () => React.JSX.Element) => render(<MemoryRouter initialEntries={[path]}><Page /></MemoryRouter>)

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers() })

describe('developer docs', () => {
  it.each(PAGES)('%s has one heading, its place in the menu and sections that exist', (path, Page) => {
    show(path, Page)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    const menu = screen.getByRole('navigation', { name: 'Help pages' })
    expect(menu.querySelector('[aria-current="page"]')!.getAttribute('href')).toBe(path)
    for (const link of document.querySelectorAll('.doc__rail > ol a')) {
      expect(document.getElementById(link.getAttribute('href')!.slice(1)), link.textContent!).toBeTruthy()
    }
  })

  it('lists the two finished pages in search and keeps the connector out until it opens', () => {
    expect(resolvePageMetadata('/docs')).toMatchObject({ canonicalPath: '/docs', robots: 'index,follow' })
    expect(resolvePageMetadata('/docs/api')).toMatchObject({ canonicalPath: '/docs/api', robots: 'index,follow' })
    expect(resolvePageMetadata('/docs/connector')).toMatchObject({ canonicalPath: '/docs/connector', robots: 'noindex,nofollow' })
    show('/docs/connector', Connector)
    expect(screen.getByText(/^Not open yet\./)).toBeTruthy()
  })

  it('names fields as the server sends them', () => {
    show('/docs/api', ApiReference)
    const names = [...document.querySelectorAll('.ref-table tbody th code')].map((name) => name.textContent)
    expect(names).toEqual(expect.arrayContaining(['activity.points[].hasChatRollup', 'liveChannels[].partlyCounted', 'peaks[].chatCount', 'minutes[].chatMissing', 'minutes[].totalEmoteCount']))
    // The server's word for 7TV, and a name every channel has: Kick channels send no displayName.
    expect(document.body.textContent).toContain('seventv')
    expect(document.querySelector('.ref-code pre')!.textContent).not.toContain('displayName')
  })

  it('switches the example’s language and copies what it shows', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    show('/docs/api', ApiReference)
    const sample = document.querySelector<HTMLElement>('.ref-code')!
    fireEvent.click(within(sample).getByRole('button', { name: 'Python' }))
    expect(within(sample).getByRole('button', { name: 'Python' }).getAttribute('aria-pressed')).toBe('true')
    const shown = sample.querySelector('pre')!.textContent
    expect(shown).toContain('import requests')
    await act(async () => { fireEvent.click(within(sample).getByRole('button', { name: 'Copy: Your first request' })) })
    expect(writeText).toHaveBeenCalledWith(shown)
    expect(within(sample).getByRole('button', { name: 'Copied' })).toBeTruthy()
  })

  it('does not say Copied when the browser refuses', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    show('/docs', DocsHome)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Copy the address/ })) })
    expect(screen.queryByRole('button', { name: 'Copied' })).toBeNull()
  })

  it('keeps the docs grey', () => {
    const css = readFileSync('src/routes/public/docs/docs-ref.css', 'utf8')
    for (const [hex, r, g, b] of css.matchAll(/#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})\b/g)) {
      const [x, y, z] = [r, g, b].map((part) => parseInt(part, 16))
      expect(Math.max(x, y, z) - Math.min(x, y, z), hex).toBeLessThanOrEqual(12)
    }
  })
})
