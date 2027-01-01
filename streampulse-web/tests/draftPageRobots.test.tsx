import { cleanup, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PageMetadata } from '../src/ui/PageMetadata'

vi.mock('../src/generated/recap-page-metadata.json', () => {
  const page = (login: string) => ({ title: `${login} title`, description: 'Measured.', canonicalPath: `/analytics/${login}`, robots: 'index,follow' })
  return { default: { '/analytics/approved_one': page('approved_one'), '/analytics/draft_one': { ...page('draft_one'), draft: true } } }
})

const robotsAfterScripts = (path: string) => {
  render(<MemoryRouter initialEntries={[path]}><PageMetadata /></MemoryRouter>)
  return document.head.querySelector('meta[name="robots"]')?.getAttribute('content')
}

describe('robots tag once scripts run', () => {
  afterEach(cleanup)

  it('keeps a local draft out of search and still names it', () => {
    expect(robotsAfterScripts('/analytics/draft_one')).toBe('noindex,nofollow')
    expect(document.title).toBe('draft_one title')
  })

  it('leaves an approved page open to search', () => {
    expect(robotsAfterScripts('/analytics/approved_one')).toBe('index,follow')
  })
})
