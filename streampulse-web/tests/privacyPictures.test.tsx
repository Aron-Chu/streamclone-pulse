/**
 * Privacy names the outside pictures this website loads (1 Jan 2027): Twitch's stream, channel and game pictures, the
 * emote services' pictures, and the cookies Twitch's player can set. Some <img> tags send no Referer at all; the rest
 * follow the site's header, which sends the site's name and never the page, so that header is held here too.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import Privacy from '../src/routes/public/Privacy'

const words = (element: Element | null) => (element?.textContent ?? '').replace(/\s+/g, ' ')

describe('Privacy: Twitch and emote pictures on the website', () => {
  it('says what Twitch sees and what its player can set', () => {
    render(<MemoryRouter><Privacy /></MemoryRouter>)
    const twitch = words(screen.getByTestId('privacy-third-party-twitch-website'))
    expect(twitch).toContain("Stream, channel and game pictures load straight from Twitch, or from the Amazon network that serves Twitch's video previews.")
    expect(twitch).toContain('They see your IP address, your browser details and which pictures loaded')
    expect(twitch).toContain('can set and read its own cookies, which StreamPulse cannot see.')
    expect(twitch).toContain('but not the address of the page you are on.')
  })

  it('covers emote pictures on the website as well as in the overlay', () => {
    render(<MemoryRouter><Privacy /></MemoryRouter>)
    const emotes = words(screen.getByTestId('privacy-third-party-emotes'))
    for (const name of ['7TV', 'Twitch', 'BetterTTV', 'FrankerFaceZ']) expect(emotes).toContain(name)
    expect(emotes).toContain('when the overlay or this website displays emote art')
    expect(emotes).toContain('The provider sees your IP address, your browser details and which emotes loaded')
  })

  it('keeps the header that stops the page address being sent', () => {
    const headers = readFileSync(resolve(process.cwd(), 'public/_headers'), 'utf8')
    const lines = headers.split(/\r?\n/)
    const rest = lines.slice(lines.indexOf('/*') + 1)
    const everyPage = rest.slice(0, rest.findIndex((line) => !/^\s/.test(line))).map((line) => line.trim())
    expect(everyPage).toContain('Referrer-Policy: strict-origin-when-cross-origin')
    expect(headers).not.toMatch(/Referrer-Policy: *(?:unsafe-url|no-referrer-when-downgrade|origin-when-cross-origin)\s*$/m)
  })
})
