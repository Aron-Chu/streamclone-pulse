import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'
import { LiveStatsBand } from '../src/ui/LiveStatsBand.tsx'

// Guardrail policy, "Quiet, not recorded, unknown": the band's Chat/min and
// Emotes/min show a measured 0 as 0, and a figure nobody read as "—".
function bandMarkup(rollups: Array<Partial<ExtensionRollup>>): string {
  const payload: PulsePayload = {
    login: 'test',
    isLive: true,
    tracking: true,
    currentOffsetSeconds: 600,
    startedAt: '2026-06-11T12:00:00.000Z',
    rollups: rollups.map((rollup, i) => ({ offsetSeconds: i * 60, ...rollup })) as ExtensionRollup[],
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
    peaks: [],
  }
  return renderToStaticMarkup(<LiveStatsBand payload={payload} backendUrl="https://api.example.test" />)
}

function text(markup: string): string {
  return markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
}

/** The Chat/min headline: its value and trend arrow, up to the 5-minute line. */
function chatHeadline(shown: string): string {
  const start = shown.indexOf('Chat/min') + 'Chat/min'.length
  const fiveMinute = shown.indexOf(' avg · 5m', start)
  return shown.slice(start, shown.lastIndexOf(' ', fiveMinute - 1)).trim()
}

const TREND_ARROW = /[▲▼▬]/

describe('LiveStatsBand chat and emote figures', () => {
  it('shows a quiet minute as a measured zero', () => {
    const shown = text(bandMarkup([
      { finalized: true, chatCount: 0, sevenTvEmoteCount: 0, totalEmoteCount: 0 },
    ]))
    expect(chatHeadline(shown)).toMatch(/^0 [▲▼▬]$/)
    expect(shown).toContain('0 avg · 5m')
    // The quiet minute is a measured zero in the 5-minute emote average too, the same minutes chat uses.
    expect(shown).toContain('avg 0 · 5m')
    expect(shown).not.toContain('No emote data')
  })

  it('shows a dash when the minute left its counts out', () => {
    const shown = text(bandMarkup([{ finalized: true }]))
    // No trend arrow beside an unknown rate: a flat arrow would claim one.
    expect(chatHeadline(shown)).toBe('—')
    expect(chatHeadline(shown)).not.toMatch(TREND_ARROW)
    expect(shown).toContain('— avg · 5m')
    expect(shown).toContain('No emote data')
    expect(shown).not.toContain('No emotes this minute')
  })

  it('shows a dash when every minute so far went unrecorded', () => {
    const shown = text(bandMarkup([
      { missing: true, chatCount: 0, sevenTvEmoteCount: 0, totalEmoteCount: 0 },
    ]))
    expect(chatHeadline(shown)).toBe('—')
    expect(shown).toContain('— avg · 5m')
    expect(shown).toContain('No emote data')
  })
})
