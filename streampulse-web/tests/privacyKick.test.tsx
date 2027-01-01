/**
 * Privacy names Kick before the Hub shows Kick's pictures (1 Jan 2027): the browser loads them from Kick itself, without
 * the page's address (`BusiestTile`'s referrerPolicy, held in hubKickPlatform), and Kick's live pictures set cookies.
 */
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import Privacy from '../src/routes/public/Privacy'

const words = (element: Element | null) => (element?.textContent ?? '').replace(/\s+/g, ' ')

describe('Privacy: Kick pictures on the Hub', () => {
  it('says who sees the request and what Kick can set', () => {
    render(<MemoryRouter><Privacy /></MemoryRouter>)
    const kick = screen.getByTestId('privacy-third-party-kick')
    expect(words(kick)).toContain('your browser loads them straight from Kick.')
    expect(words(kick)).toContain('Kick sees your IP address, your browser details and which pictures loaded')
    expect(words(kick)).toContain('but not the address of the page you are on.')
    expect(words(kick)).toContain("Kick's live pictures can also set cookies")
    expect(words(kick)).toContain('its servers send Kick nothing about your visit.')
    expect(kick.previousElementSibling?.getAttribute('data-testid')).toBe('privacy-third-party-twitch-website')
  })

  it('promises no cookie for StreamPulse only, and points at Kick', () => {
    render(<MemoryRouter><Privacy /></MemoryRouter>)
    const policy = words(screen.getByTestId('privacy-policy'))
    expect(policy).toContain('StreamPulse uses three cookies, all strictly necessary.')
    expect(policy).toContain('StreamPulse sets no cookie for browsing the public site, the analytics hub, or the documentation.')
    expect(policy).toContain("Content from other companies can set its own, such as Twitch's player and Kick's live pictures")
    expect(policy).toContain('StreamPulse uses no advertising or tracking cookies.')
    expect(policy).not.toMatch(/\bNo cookie is set\b/)
  })
})
