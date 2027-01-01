import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { useEffect } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hub = vi.hoisted(() => ({ usePublicHubData: vi.fn() }))
vi.mock('../src/hooks/usePublicHubData', () => ({ usePublicHubData: hub.usePublicHubData }))

import { AnalyticsFigmaShell } from '../src/ui/components/analytics/AnalyticsFigmaShell'
import { ENGLISH_CHROME, SiteChromeContext } from '../src/lib/siteChrome'
import { PublicLayout } from '../src/ui/components/PublicLayout'
import { HUB_SEARCH_LABEL, HUB_SEARCH_PLACEHOLDER } from '../src/ui/components/hub/v5/HubV5SearchBox'

const live = [{ login: 'harborlight', displayName: 'Harborlight', viewers: 20_700, category: 'Music' }, { login: 'riverbank', displayName: 'Riverbank', viewers: 90, category: 'Chess' }]
let where = ''
let moves: string[] = []
function Where() {
  const { pathname } = useLocation()
  useEffect(() => { where = pathname; moves.push(pathname) }, [pathname])
  return null
}
const ctrlK = () => fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true })

function renderShell(dock?: React.ReactNode) {
  return render(
    <MemoryRouter initialEntries={['/analytics/harborlight']}>
      <Where />
      <AnalyticsFigmaShell topNavDock={dock}>
        <div>page body</div>
      </AnalyticsFigmaShell>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  where = ''
  moves = []
  vi.stubEnv('VITE_PUBLIC_SESSION_LAYOUT', 'on')
  hub.usePublicHubData.mockReset().mockReturnValue({ data: { liveChannels: live, livePulseMoments: [], topEmotes: [] } })
})
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

describe('header search on a stream, Moments and Emotes', () => {
  it('is a button with the Hub field’s own words, and reads no channels until it is used', () => {
    renderShell()
    const button = screen.getByRole('button', { name: HUB_SEARCH_LABEL })
    expect(button.textContent).toContain(HUB_SEARCH_PLACEHOLDER)
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(hub.usePublicHubData).not.toHaveBeenCalled()
  })

  it('puts the cursor in the real field on a press, with the live channels in its list', async () => {
    renderShell()
    fireEvent.click(screen.getByRole('button', { name: HUB_SEARCH_LABEL }))
    const field = await screen.findByRole('combobox', { name: HUB_SEARCH_LABEL })
    expect(document.activeElement).toBe(field)
    expect(screen.getByRole('option', { name: /Harborlight/ })).toBeTruthy()
    // One read, no polling: the page keeps its own refresh.
    expect(hub.usePublicHubData.mock.calls[0]![0]).toMatchObject({ pollMs: 0 })
  })

  it('opens with Ctrl+K, and again after the cursor has left', async () => {
    renderShell()
    expect(ctrlK()).toBe(false) // the browser's own Ctrl+K is taken
    const field = await screen.findByRole('combobox', { name: HUB_SEARCH_LABEL })
    expect(document.activeElement).toBe(field)
    field.blur()
    ctrlK()
    expect(document.activeElement).toBe(field)
  })

  it('keeps what is typed, and an Enter, while the field is still loading', async () => {
    renderShell()
    const button = screen.getByRole('button', { name: HUB_SEARCH_LABEL })
    fireEvent.click(button)
    expect(document.activeElement).toBe(button)
    for (const key of 'har xx') fireEvent.keyDown(button, { key })
    for (let i = 0; i < 3; i += 1) fireEvent.keyDown(button, { key: 'Backspace' })
    fireEvent.keyDown(button, { key: 'b' })
    expect(button.textContent).toContain('harb')
    const field = await screen.findByRole<HTMLInputElement>('combobox', { name: HUB_SEARCH_LABEL })
    expect(field.value).toBe('harb')
    expect(document.activeElement).toBe(field)
    expect([field.selectionStart, field.selectionEnd]).toEqual([4, 4])
    expect(where).toBe('/analytics/harborlight') // no Enter, no move
  })

  it('opens the live channel an early Enter meant, once', async () => {
    renderShell()
    const button = screen.getByRole('button', { name: HUB_SEARCH_LABEL })
    fireEvent.click(button)
    for (const key of ['r', 'i', 'v', 'e', 'r', 'b', 'a', 'n', 'k', 'Enter']) fireEvent.keyDown(button, { key })
    await screen.findByRole('combobox', { name: HUB_SEARCH_LABEL })
    await waitFor(() => expect(where).toBe('/analytics/riverbank'))
    expect(moves).toEqual(['/analytics/harborlight', '/analytics/riverbank'])
  })

  it('does not pull the cursor back from another field the reader has gone to', async () => {
    renderShell()
    const other = document.body.appendChild(document.createElement('input'))
    const button = screen.getByRole('button', { name: HUB_SEARCH_LABEL })
    fireEvent.click(button)
    fireEvent.keyDown(button, { key: 'h' })
    fireEvent.keyDown(button, { key: 'Enter' })
    other.focus()
    await screen.findByRole('combobox', { name: HUB_SEARCH_LABEL })
    expect(document.activeElement).toBe(other)
    expect(where).toBe('/analytics/harborlight')
    other.remove()
  })

  it('leaves Ctrl+K alone while a dialog is open', () => {
    renderShell()
    const dialog = document.body.appendChild(document.createElement('div'))
    dialog.setAttribute('aria-modal', 'true')
    expect(ctrlK()).toBe(true)
    dialog.remove()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('gives way to a page that brings its own search', () => {
    renderShell(<span>the Hub’s search</span>)
    expect(screen.queryByRole('button', { name: HUB_SEARCH_LABEL })).toBeNull()
  })

  it('is on Help and the other public pages too, and opens a streamer from there', async () => {
    render(<MemoryRouter initialEntries={['/help']}><Where /><PublicLayout><div>help</div></PublicLayout></MemoryRouter>)
    expect(screen.getByRole('button', { name: HUB_SEARCH_LABEL })).toBeTruthy()
    expect(hub.usePublicHubData).not.toHaveBeenCalled()
    expect(ctrlK()).toBe(false)
    const field = await screen.findByRole('combobox', { name: HUB_SEARCH_LABEL })
    fireEvent.change(field, { target: { value: 'harborlight' } })
    fireEvent.submit(field.closest('form')!)
    await waitFor(() => expect(where).toBe('/analytics/harborlight'))
  })

  // Vitest applies no CSS: on a page without the Hub the list is see-through unless the field brings its own colours.
  it('brings the colours its list needs', () => {
    expect(readFileSync('src/ui/components/analytics/HeaderSearchField.tsx', 'utf8')).toContain("import '../hub/d3/hub-d3-tokens.css'")
  })

  it('speaks the page’s language', () => {
    const es = { ...ENGLISH_CHROME, search: { label: 'Buscar streamers o juegos', words: 'Streamers o juegos', failed: 'x' } }
    render(<SiteChromeContext.Provider value={es}><MemoryRouter initialEntries={['/es']}><PublicLayout><div>guía</div></PublicLayout></MemoryRouter></SiteChromeContext.Provider>)
    expect(screen.getByRole('button', { name: 'Buscar streamers o juegos' }).textContent).toContain('Streamers o juegos')
  })

  it('is not in the default layout, where Ctrl+K stays the browser’s', () => {
    vi.stubEnv('VITE_PUBLIC_SESSION_LAYOUT', '')
    renderShell()
    expect(screen.queryByRole('button', { name: HUB_SEARCH_LABEL })).toBeNull()
    cleanup()
    render(<MemoryRouter initialEntries={['/help']}><PublicLayout><div>help</div></PublicLayout></MemoryRouter>)
    expect(screen.queryByRole('button', { name: HUB_SEARCH_LABEL })).toBeNull()
    expect(ctrlK()).toBe(true)
  })
})
