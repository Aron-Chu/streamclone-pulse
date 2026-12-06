import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'
import { LiveStatsBand } from '../src/ui/LiveStatsBand.tsx'

// Guardrail policy, "Quiet, not recorded, unknown": a picked minute with no
// record reads "—" and "Not recorded" in the Now island; a real zero stays 0.
function nowIsland(picked: ExtensionRollup): string {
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
  const start = markup.indexOf('class="pulse-now"')
  const end = markup.indexOf('pulse-chart-island')
  return markup.slice(start, end)
}

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

/** The Chat/min figure: the first word after its label. */
function chatFigure(html: string): string {
  const shown = text(html)
  return shown.slice(shown.indexOf('Chat/min') + 'Chat/min'.length).trim().split(' ')[0]!
}

/** The Now island's header line (minute label and "Back to now"). */
function header(html: string): string {
  const from = html.lastIndexOf('<', html.indexOf('class="pulse-now-h"'))
  const to = html.lastIndexOf('<', html.indexOf('class="pulse-metrics', from))
  return text(html.slice(from, to))
}

describe('Now island for a picked minute', () => {
  // "Not recorded" sits once on the figures' line, not in the header: a locked
  // header is only the minute's time and "Back to now", so it fits a narrow island.
  it('shows "—" and "Not recorded" for a minute filled in between records', () => {
    const html = nowIsland({ offsetSeconds: 180, chatCount: 0, sevenTvEmoteCount: 0, missing: false, unrecorded: true })
    expect(text(html).match(/Not recorded/g)).toHaveLength(1)
    expect(chatFigure(html)).toBe('—')
    expect(header(html)).toMatch(/^At \d{1,2}:03 [AP]M Back to now$/)
    // A tight island hides "Back to " (the button reads "Now"); the name stays whole.
    expect(html).toMatch(/class="pulse-now-back" aria-label="Back to now"/)
    expect(html).toContain('<span class="pulse-now-back-lead">Back to </span><span class="pulse-now-back-tail">now</span>')
  })

  it('shows "—" and "Not recorded" for a minute coverage calls missing', () => {
    const html = nowIsland({ offsetSeconds: 180, chatCount: 0, sevenTvEmoteCount: 0, missing: true })
    expect(text(html).match(/Not recorded/g)).toHaveLength(1)
    expect(chatFigure(html)).toBe('—')
    expect(header(html)).not.toContain('Not recorded')
  })

  it('keeps a measured quiet minute at 0', () => {
    const html = nowIsland({ offsetSeconds: 180, finalized: true, chatCount: 0, sevenTvEmoteCount: 0, totalEmoteCount: 0 })
    expect(text(html)).not.toContain('Not recorded')
    expect(chatFigure(html)).toBe('0')
    expect(header(html)).toMatch(/^At \d{1,2}:03 [AP]M Back to now$/)
  })
})
