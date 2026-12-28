import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import Help from '../src/routes/public/Help'

afterEach(cleanup)

describe('Help: Use the Hub', () => {
  it('points at what the hub has (a search, and Busiest now), not at tabs it does not have', () => {
    render(<MemoryRouter><Help /></MemoryRouter>)
    const section = screen.getByRole('heading', { name: 'Use the Hub' }).closest('section')!
    const steps = within(section).getAllByRole('listitem').map((item) => item.textContent)
    expect(steps[0]).toBe('Search a channel, or pick one under Busiest now.')
    expect(section.textContent).not.toMatch(/Overview|Moments, Emotes, or Channels/)
  })
})

describe('Help: access to Twitch and gaps', () => {
  const card = (name: string) => screen.getByRole('heading', { name }).closest('details')!

  it('says why the extension needs Twitch, what that reveals, and links to the feature list', () => {
    render(<MemoryRouter><Help /></MemoryRouter>)
    const issue = card('Why does it need access to Twitch?')
    expect(issue.textContent).toMatch(/can show us which Twitch page you opened/)
    expect(issue.textContent).toMatch(/not sent to us/)
    expect(issue.textContent).not.toMatch(/anonymous|never tracks|nothing leaves|no personal data/i)
    expect(issue.querySelector('a')!.getAttribute('href')).toBe('/privacy#by-feature')
    const rail = screen.getByRole('navigation', { name: 'On this page' })
    expect(within(rail.querySelector<HTMLElement>(':scope > ol')!).getByRole('link', { name: 'Access to Twitch' }).getAttribute('href')).toBe('#twitch-access')
  })

  it('says the Hub counts tracked channels only, and that a gap is missing data', () => {
    render(<MemoryRouter><Help /></MemoryRouter>)
    const text = card('Numbers look low or missing').textContent
    expect(text).toMatch(/channels we track, not all of Twitch/)
    expect(text).toMatch(/we have no count for that time/)
  })
})
