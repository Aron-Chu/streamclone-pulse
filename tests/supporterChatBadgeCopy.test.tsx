import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CHAT_BADGE_CONSENT_COPY, SupporterChatBadgeControls } from '../src/options/SupporterChatBadgeControls.tsx'
import { SupporterLookPreview } from '../src/options/SupporterLookPreview.tsx'
import { DEFAULT_SUPPORTER_PAINT } from '../src/shared/supporterPaint.ts'

describe('shared cosmetics disclosure', () => {
  it('explains the opt-in, public identity and eventual removal', () => {
    expect(CHAT_BADGE_CONSENT_COPY.version).toBe(2)
    const consent = CHAT_BADGE_CONSENT_COPY.points.join(' ')
    expect(consent).toContain('Twitch user ID')
    expect(consent).toContain('Anyone can download this list.')
    expect(consent).toContain('turn this off')
    expect(consent).toContain('cached copy')
    expect(consent).not.toMatch(/leaves the list within about an hour/)
  })

  // S1 (29 Nov): the look preview is a sample panel and says nothing about chat;
  // Seen in chat's own folded row says what it is and that it is off.
  it('keeps chat out of the look preview, and names Seen in chat on its own folded row', () => {
    const preview = renderToStaticMarkup(<SupporterLookPreview finish="glass" paint={DEFAULT_SUPPORTER_PAINT} tenure="new" banner={{ mode: 'off', intensity: 35, title: '' }} name="Quiet" />)
    // A1 (30 Nov): the label above the sample says Sample; the header carries no chip of its own.
    expect(preview).toContain('data-supporter-preview="pending"')
    expect(preview).not.toContain('data-sample')
    expect(preview).not.toContain('Seen in chat')
    expect(preview).not.toContain('Everyone else on Twitch sees normal chat.')
  })

  it('allows an outdated paused consent to be withdrawn even before a key is pinned', () => {
    const html = renderToStaticMarkup(<SupporterChatBadgeControls entitlement={{
      state: 'ready', status: 'active', supportPeriods: 6, features: [],
      chatBadge: { available: true, state: 'paused', login: 'fixture', consentVersion: 1 },
    }} look={{ finish: null, paint: DEFAULT_SUPPORTER_PAINT, tenure: '6m' }} />)
    expect(html).toContain('Public · Needs your OK')
    expect(html).toContain('What other StreamPulse viewers see next to your name · needs your OK')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('Turn on again to keep showing')
    // Without a pinned key, Review and turn on waits; Turn off works.
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Review and turn on<\/button>/)
    expect(html).toMatch(/<button type="button">Turn off<\/button>/)
    expect(html).not.toContain('role="switch"')
    expect(html).not.toContain('Paused while your membership is inactive')
  })
})
