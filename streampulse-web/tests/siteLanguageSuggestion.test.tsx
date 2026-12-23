import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SiteLanguageSuggestion } from '../src/ui/components/SiteLanguageSuggestion'

function Location() {
  return <output>{useLocation().pathname}</output>
}

function openPage(language: string, path = '/') {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue([language, 'es'])
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SiteLanguageSuggestion />
      <Location />
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  sessionStorage.clear()
})

describe('site language suggestion', () => {
  it.each([
    ['es-MX', 'es'], ['pt-BR', 'pt-br'], ['ja-JP', 'ja'], ['zh-Hant-HK', 'zh-tw'], ['zh-TW', 'zh-tw'],
  ])('offers the translated guide for %s without redirecting', (language, prefix) => {
    const guide = '/guides/find-twitch-moments'
    openPage(language, guide)
    expect(screen.getByRole('status').textContent).toBe(guide)
    const link = screen.getByRole('link')
    expect(link.getAttribute('href')).toBe('/' + prefix + guide)
    fireEvent.click(link)
    expect(screen.getByRole('status').textContent).toBe('/' + prefix + guide)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it.each(['en-US', 'fr', 'pt-PT', 'zh-Hans', 'zh-CN'])('respects the primary preference %s', language => {
    openPage(language)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it.each(['/ja', '/es/guides/find-twitch-moments', '/analytics', '/help'])('skips %s', path => {
    openPage('es', path)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('skips the prompt if the browser exposes no language', () => {
    vi.stubGlobal('navigator', {})
    try {
      render(<MemoryRouter><SiteLanguageSuggestion /></MemoryRouter>)
      expect(screen.queryByRole('link')).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('remembers dismissal for this tab across pages', () => {
    const view = openPage('es')
    expect(screen.getByRole('link').getAttribute('href')).toBe('/es')
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sugerencia de idioma' }))
    expect(screen.queryByRole('link')).toBeNull()
    view.unmount()
    openPage('es', '/guides/twitch-vod-timestamps')
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('can still be dismissed if storage is blocked', () => {
    const blocked = () => { throw new Error('storage denied') }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
    openPage('ja')
    fireEvent.click(screen.getByRole('button'))
    expect(screen.queryByRole('link')).toBeNull()
  })
})
