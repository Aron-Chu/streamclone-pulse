/**
 * Privacy's Twitch item says when the session page loads Twitch's player (11-22): paused once a minute is picked on a
 * larger screen with a mouse or trackpad, or a link to a minute is opened there, unless data saver is on; otherwise only when asked
 * (MomentVodPanel `vodAutoPreviewAllowed`).
 */
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import Privacy from '../src/routes/public/Privacy'

describe('Privacy: Twitch player on session pages', () => {
  it('says when the player loads from Twitch', () => {
    render(<MemoryRouter><Privacy /></MemoryRouter>)
    const twitch = (screen.getByTestId('privacy-third-party-twitch').textContent ?? '').replace(/\s+/g, ' ')
    const website = (screen.getByTestId('privacy-third-party-twitch-website').textContent ?? '').replace(/\s+/g, ' ')
    expect(website).toContain(
      "on a session page, picking a minute, or opening a link to one, on a larger screen with a mouse or trackpad loads Twitch's player from Twitch, paused, unless data saver is on. Otherwise it loads only when you ask for it.",
    )
    // the follows sentence, in the item before it, is unchanged
    expect(twitch).toContain("StreamPulse's servers are not involved.")
  })

  // The front page's chat band, which loaded a channel's chat from Twitch, was cut on 11-25 (#294). The hero's side
  // chat is made-up lines, so the page names no front-page Twitch load.
  it('names no Twitch chat on the front page', () => {
    render(<MemoryRouter><Privacy /></MemoryRouter>)
    const twitch = (screen.getByTestId('privacy-third-party-twitch').textContent ?? '').replace(/\s+/g, ' ')
    expect(twitch).not.toContain('On the front page')
    expect(twitch).not.toContain("chat from Twitch")
  })
})
