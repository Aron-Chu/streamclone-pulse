import { JSDOM } from 'jsdom'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'
import { LiveStatsBand } from '../src/ui/LiveStatsBand.tsx'

// Guardrail policy, "Quiet, not recorded, unknown": a picked minute with no
// record reads "—" and "Not recorded" over the chart; a real zero stays 0.
function head(picked: ExtensionRollup): Element {
  const payload: PulsePayload = {
    login: 'test',
    isLive: true,
    tracking: true,
    currentOffsetSeconds: 600,
    startedAt: '2026-06-11T12:00:00.000Z',
    rollups: Array.from({ length: 10 }, (_, i) => ({ offsetSeconds: i * 60, finalized: true, chatCount: 40, sevenTvEmoteCount: 9, totalEmoteCount: 9 })),
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
    peaks: [],
  }
  const markup = renderToStaticMarkup(
    <LiveStatsBand
      payload={payload}
      backendUrl="https://api.example.test"
      isLive
      pinOffsetSeconds={picked.offsetSeconds}
      chartMinuteSelection={picked}
    />,
  )
  return new JSDOM(markup).window.document.querySelector('.pulse-head')!
}

const title = (el: Element) => el.querySelector('.pulse-head-title')!.textContent
const lane = (el: Element, id: 'chat' | 'emotes') => {
  const button = el.querySelector(`[data-lane="${id}"]`)!
  return [button.querySelector('b')!.textContent, button.querySelector('small')!.textContent]
}

describe('the numbers over the chart for a picked minute', () => {
  it.each([
    ['filled in between records', { missing: false, unrecorded: true }],
    ['coverage calls missing', { missing: true }],
  ])('shows "—" and "Not recorded" for a minute %s', (_, flags) => {
    const el = head({ offsetSeconds: 180, chatCount: 0, sevenTvEmoteCount: 0, ...flags })
    expect(title(el)).toMatch(/^At \d{1,2}:03 [AP]M 0:03:00$/)
    expect(lane(el, 'chat')).toEqual(['—', 'Not recorded'])
    expect(lane(el, 'emotes')).toEqual(['—', 'Not recorded'])
  })

  it('keeps a measured quiet minute at 0', () => {
    const el = head({ offsetSeconds: 180, finalized: true, chatCount: 0, sevenTvEmoteCount: 0, totalEmoteCount: 0 })
    expect(title(el)).toMatch(/^At \d{1,2}:03 [AP]M 0:03:00$/)
    expect(lane(el, 'chat')).toEqual(['0', 'that minute'])
    expect(el.textContent).not.toContain('Not recorded')
  })
})
