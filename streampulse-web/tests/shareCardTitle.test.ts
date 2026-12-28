import { describe, expect, it } from 'vitest'
import { cardTitle } from '../scripts/og/route-card.mjs'
import { GROWTH_PAGES } from '../src/lib/growthPages'
import { LOCALIZED_PAGES } from '../src/lib/localizedPageMetadata'

describe('share card titles', () => {
  it('drops the brand the card already draws, whichever separator the page title uses', () => {
    expect(cardTitle('Twitch VOD Timestamp Link Maker | StreamPulse')).toBe('Twitch VOD Timestamp Link Maker')
    for (const page of [...GROWTH_PAGES, ...LOCALIZED_PAGES]) expect(cardTitle(page.title), page.title).not.toMatch(/[|\u2014\u2013-]\s*StreamPulse$/)
    // A home page title opens with the brand and keeps it.
    expect(cardTitle('StreamPulse: Twitch Chat Stats')).toBe('StreamPulse: Twitch Chat Stats')
  })
})
