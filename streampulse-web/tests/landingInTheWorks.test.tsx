import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { LandingInTheWorks } from '../src/routes/public/LandingInTheWorks'

function renderSection() {
  render(<MemoryRouter><LandingInTheWorks /></MemoryRouter>)
  return within(screen.getByRole('region', { name: 'Also in the works' }))
}

describe('Project samples', () => {
  it('starts with Momentsnip and loads the other tools on demand', async () => {
    const section = renderSection()
    const nav = within(section.getByRole('navigation', { name: 'Project demos' }))
    expect(nav.getAllByRole('button').map(b => b.textContent)).toEqual(['Momentsnip', 'Tiltup', 'BrainChat'])
    expect(nav.getByText('Momentsnip').getAttribute('aria-pressed')).toBe('true')
    expect(document.querySelector('.tiltStage')).toBeNull()
    fireEvent.click(nav.getByText('Tiltup'))
    expect(nav.getByText('Tiltup').getAttribute('aria-pressed')).toBe('true')
    expect(section.queryByRole('link')).toBeNull()
    fireEvent.click(nav.getByText('BrainChat'))
    expect(section.getByRole('link').getAttribute('href')).toBe('/brainchat')
    for (const label of ['Top this week', 'Moments', 'Clips', 'Channels', 'Showcase run — the clutch night', 'People chatting per 10 s', 'What chat was doing', 'Aimed at', 'How chat felt', '@ streampulse_demo']) {
      expect(section.getByText(label)).toBeTruthy()
    }
    // It rests on the finished answer until Replay, with no test wording.
    const stage = document.querySelector('.sl-itw-bc')!
    expect(stage.textContent).not.toMatch(/fakechan|test data|keyword rules/i)
    expect(stage.textContent).toContain('Sample data')
    expect(stage.querySelector('.sl-itw-bc__ans')!.hasAttribute('data-on')).toBe(true)
    fireEvent.click(section.getByText('Replay'))
    expect(document.querySelector('.sl-itw-bc__ans')!.hasAttribute('data-on')).toBe(false)
    fireEvent.click(nav.getByText('Momentsnip'))
    expect(section.queryByRole('link')).toBeNull()
  })

  it('ignores a queued resize when the ruler has already unmounted', () => {
    let resize = () => {}
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resize = callback }
      observe() {}
      disconnect() {}
    })
    try {
      const section = renderSection()
      fireEvent.click(section.getByText('BrainChat'))
      expect(resize).not.toThrow()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('trims with the keyboard and previews a selection without downloading', () => {
    const section = renderSection()
    const start = section.getByRole('slider', { name: 'In point' })
    const end = section.getByRole('slider', { name: 'Out point' })
    fireEvent.keyDown(start, {key:'ArrowRight'})
    fireEvent.keyDown(end, {key:'ArrowLeft'})
    expect(start.getAttribute('aria-valuenow')).toBe('271')
    expect(end.getAttribute('aria-valuenow')).toBe('299')
    fireEvent.click(section.getByText('Save clip'))
    expect(section.getByRole('status').textContent).toContain('4:31 – 4:59 selected. No file downloaded.')
  })
})
