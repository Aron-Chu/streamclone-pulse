import { JSDOM } from 'jsdom'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ExtensionRollup, PulsePayload } from '../src/shared/messages.ts'
import { LiveStatsBand } from '../src/ui/LiveStatsBand.tsx'

// Guardrail policy, "Quiet, not recorded, unknown": the card's Chat and
// Emotes show a measured 0 as 0, and a figure nobody read as "—".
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

/** A line's number and the words under it. */
function lane(markup: string, id: 'chat' | 'emotes'): [string, string] {
  const button = new JSDOM(markup).window.document.querySelector(`.pulse-head-num[data-lane="${id}"]`)!
  return [button.querySelector('b')!.textContent!, button.querySelector('small')!.textContent!]
}

describe('LiveStatsBand chat and emote figures', () => {
  it('shows a quiet minute as a measured zero', () => {
    const markup = bandMarkup([
      { finalized: true, chatCount: 0, sevenTvEmoteCount: 0, totalEmoteCount: 0 },
    ])
    expect(lane(markup, 'chat')).toEqual(['0', 'a minute'])
    expect(lane(markup, 'emotes')).toEqual(['0', 'a minute'])
    expect(text(markup)).not.toContain('No emote data')
  })

  it.each([
    ['the minute left its counts out', { finalized: true }],
    ['every minute so far went unrecorded', { missing: true, chatCount: 0, sevenTvEmoteCount: 0, totalEmoteCount: 0 }],
  ])('shows a dash when %s', (_, rollup) => {
    const markup = bandMarkup([rollup])
    expect(lane(markup, 'chat')[0]).toBe('—')
    expect(lane(markup, 'emotes')).toEqual(['—', 'No emote data'])
    expect(text(markup)).not.toContain('No emotes this minute')
  })
})
