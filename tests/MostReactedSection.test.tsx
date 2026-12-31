import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ExtensionPeak, PulsePayload } from '../src/shared/messages.ts'
import { MostReactedSection } from '../src/ui/MostReactedSection.tsx'

function makePayload(overrides: Partial<PulsePayload> = {}): PulsePayload {
  return {
    login: 'test',
    streamId: 'stream-1',
    isLive: true,
    tracking: true,
    currentOffsetSeconds: 600,
    startedAt: '2026-06-11T12:00:00.000Z',
    rollups: Array.from({ length: 7 }, (_, index) => ({
      offsetSeconds: index * 60,
      chatCount: 10 + index,
      sevenTvEmoteCount: 2,
      totalEmoteCount: 4 + index,
    })),
    lanes: { composite: [], chat: [], seventv: [] },
    recap: null,
    ...overrides,
  }
}

function renderSection(payload: PulsePayload): string {
  return renderToStaticMarkup(
    <MostReactedSection
      payload={payload}
      backendUrl="https://api.streampulse.stream"
      onJump={() => undefined}
      onAnalytics={() => undefined}
    />,
  )
}

/** The rows alone, without the Top Moments card above them. */
const rowsMarkup = (html: string) => html.slice(html.indexOf('pulse-moment-row-button'))

const peak: ExtensionPeak = {
  offsetSeconds: 120,
  score: 92,
  reasons: ['chat_spike'],
  reasonLabel: 'Chat spike',
  dominantSignal: 'chat',
  chatCount: 40,
  emoteCount: 3,
}

describe('MostReactedSection', () => {
  it('keeps an explicit empty-peaks response visible as a collecting state', () => {
    const html = renderSection(makePayload({ peaks: [] }))

    expect(html).toContain('data-testid="most-reacted-status"')
    expect(html).toContain('data-most-reacted-state="collecting"')
    expect(html).toContain('Collecting reaction moments')
    expect(html).toContain('7 completed minutes recorded.')
  })

  it('renders ranked moments when authoritative peaks are present', () => {
    const html = renderSection(makePayload({ peaks: [peak] }))

    expect(html).not.toContain('data-testid="most-reacted-status"')
    // 40 messages against an average of 13, and only the rate that goes with it.
    expect(html).toContain('3.1× usual chat')
    expect(html).not.toContain('Chat spike')
    expect(html).toContain('<span>40 chat/min</span></span>')
    expect(html).toContain('pulse-moment-row-button')
  })

  it('keeps the plain reason until enough minutes were read to call a pace usual', () => {
    const payload = makePayload({ peaks: [peak] })
    const html = renderSection({ ...payload, rollups: payload.rollups.slice(0, 4) })
    expect(html).toContain('Chat spike')
    expect(html).not.toContain('usual chat')
  })

  it('says a very quiet chat is quiet instead of listing its few messages as spikes', () => {
    const rollups = Array.from({ length: 12 }, (_, index) => ({ offsetSeconds: index * 60, chatCount: 1, sevenTvEmoteCount: 0, totalEmoteCount: 0 }))
    const small = [{ ...peak, chatCount: 4, emoteCount: 0 }, { ...peak, offsetSeconds: 420, chatCount: 3, emoteCount: 0 }]
    const html = renderSection(makePayload({ rollups, peaks: small }))
    expect(html).toContain('data-most-reacted-state="quiet"')
    expect(html).toContain('Quiet so far')
    expect(html).not.toContain('pulse-moment-row-button')
    expect(html).not.toContain('Sort top moments')

    // One real jump brings the list back, small ones included.
    const jumped = renderSection(makePayload({ rollups, peaks: [...small, { ...peak, offsetSeconds: 600, chatCount: 9, emoteCount: 0 }] }))
    expect(jumped).not.toContain('Quiet so far')
    expect(jumped.match(/pulse-moment-row-button/g)).toHaveLength(3)

    // An ended stream lists what it had.
    expect(renderSection(makePayload({ rollups, peaks: small, isLive: false }))).toContain('pulse-moment-row-button')
  })

  it('still lists a minute picked on the chart while the rest is quiet', () => {
    const rollups = Array.from({ length: 12 }, (_, index) => ({ offsetSeconds: index * 60, chatCount: 1, sevenTvEmoteCount: 0, totalEmoteCount: 0 }))
    const html = renderToStaticMarkup(
      <MostReactedSection
        payload={makePayload({ rollups, peaks: [{ ...peak, chatCount: 4 }, { ...peak, offsetSeconds: 420, chatCount: 3 }] })}
        backendUrl="https://api.streampulse.stream"
        pinnedOffsetSeconds={120}
        onJump={() => undefined}
        onAnalytics={() => undefined}
      />,
    )
    expect(html).not.toContain('Quiet so far')
    expect(html.match(/pulse-moment-row-button/g)).toHaveLength(1)
  })

  it('keeps ranked rows compact and leaves inspection to the card above them', () => {
    const html = renderToStaticMarkup(
      <MostReactedSection
        payload={makePayload({
          peaks: [{
            ...peak,
            topEmotes: [
              { name: 'HyperMegaLongEmoteName', count: 1_234, imageUrl: 'https://cdn.example/long.png' },
              { name: 'LUL', count: 17, imageUrl: 'https://cdn.example/lul.png' },
              { name: 'catJAM', count: 9, imageUrl: 'https://cdn.example/catjam.png' },
              { name: 'fourthHidden', count: 1, imageUrl: 'https://cdn.example/hidden.png' },
            ],
          }],
        })}
        backendUrl="https://api.streampulse.stream"
        pinnedOffsetSeconds={120}
        onJump={() => undefined}
        onAnalytics={() => undefined}
      />,
    )

    const rows = rowsMarkup(html)
    expect(rows).toContain('aria-label="HyperMegaLongEmoteName"')
    expect(rows).toContain('aria-label="LUL"')
    expect(rows).toContain('aria-label="catJAM"')
    expect(html).not.toContain('fourthHidden')
    expect(rows).not.toContain('data-moment-inspector-card="true"')
    expect(html).not.toContain('data-selected-minute-slot="true"')
    // The one card is the Top Moments card, above the rows.
    expect(html.match(/data-moment-inspector-card="true"/g)).toHaveLength(1)
  })

  it('omits the emote row entirely when a ranked moment has no breakdown', () => {
    const html = renderToStaticMarkup(
      <MostReactedSection
        payload={makePayload({ peaks: [{ ...peak, topEmotes: [] }] })}
        backendUrl="https://api.streampulse.stream"
        pinnedOffsetSeconds={120}
        onJump={() => undefined}
        onAnalytics={() => undefined}
      />,
    )

    expect(html).not.toContain('data-moment-inspector-emotes="true"')
    expect(rowsMarkup(html)).not.toContain('No emote breakdown')
    expect(html.match(/No emote breakdown for this minute\./g)).toHaveLength(1)
  })

  it('marks only the exact pinned row when two moments are within 90 seconds', () => {
    const html = renderToStaticMarkup(
      <MostReactedSection
        payload={makePayload({
          isLive: false,
          peaks: [
            peak,
            { ...peak, offsetSeconds: 180, score: 88, reasons: ['emote_spike'], reasonLabel: 'Emote spike' },
          ],
        })}
        backendUrl="https://api.streampulse.stream"
        pinnedOffsetSeconds={180}
        onJump={() => undefined}
        onAnalytics={() => undefined}
      />,
    )

    expect((html.match(/aria-pressed="true"/g) ?? [])).toHaveLength(1)
    expect(html).toContain('aria-label="about 0:03:00, ')
    expect(html).not.toContain('Approx.')
    expect(html).not.toContain('approximately')
  })

  it('shows an honest empty state when no peak contract or derived moment exists', () => {
    const html = renderSection(makePayload({
      peaks: undefined,
      rollups: [],
    }))

    expect(html).toContain('data-most-reacted-state="empty"')
    expect(html).toContain('No reaction moments yet')
  })

  it('shows no card until a moment is picked, then highlights its row and shows it in the one card above the list', () => {
    const idle = renderSection(makePayload({ peaks: [peak] }))
    const active = renderToStaticMarkup(
      <MostReactedSection
        payload={makePayload({ peaks: [peak] })}
        backendUrl="https://api.streampulse.stream"
        pinnedOffsetSeconds={120}
        onJump={() => undefined}
        onAnalytics={() => undefined}
      />,
    )

    expect(rowsMarkup(idle)).not.toContain('data-moment-inspector-card="true"')
    expect(rowsMarkup(active)).not.toContain('data-moment-inspector-card="true"')
    expect(idle).not.toContain('data-moment-inspector-card="true"')
    expect(idle).not.toContain('data-top-moment-card')
    expect(idle).not.toContain('Strongest moment')
    expect(rowsMarkup(idle)).not.toContain('aria-controls')
    expect(idle).not.toContain('aria-pressed="true"')
    expect(active).toContain('aria-label="Selected moment at about 0:02:00')
    expect(active.match(/data-moment-inspector-card="true"/g)).toHaveLength(1)
    expect(active.match(/aria-pressed="true"/g)).toHaveLength(1)
    expect(active).toContain('aria-label="Sort top moments"')
    expect(active).toContain('Top moments')
  })

  it('keeps the title, Sort and My Moments on one line with no subtitle or count', () => {
    const html = renderSection(makePayload({ peaks: [peak] }))

    expect(html).toContain('data-pulse-section-heading="inline"')
    expect(html).toMatch(/class="pulse-section-title-row">[\s\S]*Top moments[\s\S]*class="pulse-tm-controls"[\s\S]*aria-label="Sort top moments"/)
    expect(html).not.toContain('data-pulse-section-meta="true"')
    expect(html).not.toContain('data-most-reacted-count')
    expect(html).not.toContain('Chat and emote spikes')
  })

  it('keeps the pinned row listed at the end when it ranks past the fold', () => {
    // Past the stream's 5-minute opening edge, which ranks last.
    const many = Array.from({ length: 8 }, (_, index) => ({ ...peak, offsetSeconds: 180 + (index + 1) * 120, score: 99 - index }))
    const render = (pinnedOffsetSeconds: number | null) => renderToStaticMarkup(
      <MostReactedSection
        payload={makePayload({ peaks: many })}
        backendUrl="https://api.streampulse.stream"
        pinnedOffsetSeconds={pinnedOffsetSeconds}
        onJump={() => undefined}
        onAnalytics={() => undefined}
      />,
    )
    // Five rows show before the fold; the seventh-ranked one is pinned.
    expect(render(null).match(/pulse-moment-row-button/g)).toHaveLength(5)
    const rows = rowsMarkup(render(1020)).split('pulse-moment-row-button').slice(1)
    expect(rows).toHaveLength(6)
    expect(rows[5]).toContain('aria-pressed="true"')
    expect(rows[5]).toContain('about 0:17:00, ')
    expect(render(1020)).toContain('Show 2 more moments')
  })

  it('marks the list disclosure as a chart action so it preserves a locked minute', () => {
    const html = renderSection(makePayload({
      peaks: Array.from({ length: 12 }, (_, index) => ({
        ...peak,
        offsetSeconds: index * 60,
        score: 100 - index,
      })),
    }))

    expect(html).toContain('data-most-reacted-expand="true"')
    expect(html).toContain('data-chart-action="true"')
    expect(html).toContain('aria-expanded="false"')
  })
})
