// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { ChartMinuteInspectCard } from '../src/ui/ChartMinuteInspectCard.tsx'
import { panelRule } from './helpers/panelRule.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('ChartMinuteInspectCard', () => {
  let root: Root | null = null
  let container: HTMLDivElement | null = null

  afterEach(() => {
    act(() => root?.unmount())
    root = null
    container?.remove()
    container = null
  })

  it('keeps the canonical bucket offset and passes it to Jump exactly once', () => {
    const jumps: number[] = []
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    act(() => {
      root?.render(
        <ChartMinuteInspectCard
          rollup={{
            offsetSeconds: 9_561,
            chatCount: 476,
            sevenTvEmoteCount: 428,
            totalEmoteCount: 428,
            viewerCount: 20_300,
            topEmotes: [{ name: 'LOL', count: 89 }],
          }}
          backendUrl="https://api.streampulse.stream"
          jumpLabel="Jump in player"
          onJump={offset => { jumps.push(offset) }}
          onClose={() => undefined}
        />,
      )
    })

    expect(container.textContent).toContain('2:39:21')
    expect(container.textContent).not.toContain('2:39:00')
    expect(container.querySelector('[data-moment-inspector-activity="true"]')?.textContent)
      .toBe('20.3K viewers · 476 chat/min · 428 emotes/min')
    expect(container.querySelector('[data-moment-inspector-metrics="true"]')).toBeNull()

    // The redesigned action renders a glyph before the label, so match on the
    // label rather than exact textContent.
    const jump = Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent?.includes('Jump in player'))
    expect(jump).toBeDefined()
    expect(container.querySelector('[data-chart-minute-card="true"]')?.getAttribute('data-chart-action'))
      .toBe('true')
    act(() => jump?.click())
    expect(jumps).toEqual([9_561])
  })

  it('keeps the inspector selection alive until an action click is handled', () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    act(() => {
      root?.render(
        <ChartMinuteInspectCard
          rollup={{ offsetSeconds: 120, chatCount: 10, totalEmoteCount: 2, topEmotes: [] }}
          backendUrl="https://api.streampulse.stream"
          jumpLabel="Jump in player"
          onJump={() => undefined}
          onClose={() => undefined}
        />,
      )
    })

    // The redesigned action renders a glyph before the label, so match on the
    // label rather than exact textContent.
    const jump = Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
      .find(button => button.textContent?.includes('Jump in player'))
    expect(jump).toBeDefined()

    let documentPointerDowns = 0
    let documentClicks = 0
    const onDocumentPointerDown = () => { documentPointerDowns += 1 }
    const onDocumentClick = () => { documentClicks += 1 }
    document.addEventListener('pointerdown', onDocumentPointerDown)
    document.addEventListener('click', onDocumentClick)
    act(() => {
      jump?.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
      jump?.click()
    })
    document.removeEventListener('pointerdown', onDocumentPointerDown)
    document.removeEventListener('click', onDocumentClick)

    expect(documentPointerDowns).toBe(0)
    expect(documentClicks).toBe(0)
  })

  it('matches the selected-moment surface without a fixed height or decorative waveform', () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    act(() => {
      root?.render(
        <ChartMinuteInspectCard
          rollup={{ offsetSeconds: 120, chatCount: 10, totalEmoteCount: 2 }}
          backendUrl="https://api.streampulse.stream"
          onClose={() => undefined}
        />,
      )
    })

    const card = container.querySelector<HTMLElement>('[data-chart-minute-card="true"]')
    expect(card?.classList.contains('pulse-sel')).toBe(true)
    expect(panelRule('pulse-sel')).toContain(' background: rgba(255, 255, 255, 0.045);')
    expect(panelRule('pulse-sel')).toContain(' border: 1px solid transparent;')
    expect(panelRule('pulse-sel')).not.toContain('gradient')
    expect(panelRule('pulse-sel')).not.toContain('height')
    expect(card?.style.background).toBe('')
    expect(card?.style.minHeight).toBe('')
    expect(card?.textContent).toContain('Minute activity')
    expect(container.querySelector('svg')).toBeNull()
    expect(container.textContent).not.toContain('Minute bucket')
    expect(container.querySelector('[data-moment-inspector-emotes="true"]')).toBeNull()
    expect(container.textContent).not.toContain('Top emotes')
    expect(container.textContent).not.toContain('No emote breakdown')
  })




  it('reports an unsampled minute honestly when viewerSamples is 0', () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    act(() => {
      root?.render(
        <ChartMinuteInspectCard
          rollup={{ offsetSeconds: 600, chatCount: 120, totalEmoteCount: 40, viewerSamples: 0 }}
          backendUrl="https://api.streampulse.stream"
          onClose={() => undefined}
        />,
      )
    })

    expect(container.querySelector('[data-viewer-sample-state]')?.getAttribute('data-viewer-sample-state'))
      .toBe('not-sampled')
    expect(container.textContent).toContain('Viewers not sampled · 120 chat/min · 40 emotes/min')
  })

  it('orders the compact activity line as viewers, chat, then emotes', () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    act(() => {
      root?.render(
        <ChartMinuteInspectCard
          rollup={{
            offsetSeconds: 600,
            chatCount: 476,
            totalEmoteCount: 428,
            viewerCount: 20_300,
            viewerSamples: 2,
          }}
          backendUrl="https://api.streampulse.stream"
          onClose={() => undefined}
        />,
      )
    })

    const activity = container.querySelector<HTMLElement>('[data-moment-inspector-activity="true"]')
    expect(activity?.textContent).toBe('20.3K viewers · 476 chat/min · 428 emotes/min')
    expect(activity?.getAttribute('data-viewer-sample-state')).toBe('sampled')
    expect(container.querySelector('[data-moment-inspector-metrics="true"]')).toBeNull()
    expect(container.querySelector('[data-moment-inspector-state="selected"]')?.classList.contains('pulse-moment-selection-card')).toBe(true)
  })

  // Guardrail policy, "Quiet, not recorded, unknown": each state reads differently.
  function activityLine(rollup: Record<string, unknown>): string | null | undefined {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => {
      root?.render(
        <ChartMinuteInspectCard
          rollup={{ offsetSeconds: 600, viewerCount: 50, viewerSamples: 2, ...rollup } as never}
          backendUrl="https://api.streampulse.stream"
          onClose={() => undefined}
        />,
      )
    })
    return container.querySelector<HTMLElement>('[data-moment-inspector-activity="true"]')?.textContent
  }

  it('shows a quiet minute as measured zeros', () => {
    expect(activityLine({ chatCount: 0, sevenTvEmoteCount: 0, totalEmoteCount: 0 }))
      .toBe('50 viewers · 0 chat/min · 0 emotes/min')
  })

  it('shows a dash, not 0, for counts the minute left out', () => {
    expect(activityLine({})).toBe('50 viewers · — chat/min · — emotes/min')
  })

  it('still reads the 7TV count when the total is left out', () => {
    expect(activityLine({ chatCount: 9, sevenTvEmoteCount: 12 }))
      .toBe('50 viewers · 9 chat/min · 12 emotes/min')
  })

  // A minute with no record says "Not recorded" once, as the card's label, and
  // "—" for each figure (a sampled viewer count stays real), so the line fits whole.
  it('says "Not recorded" once with a dash per figure for a minute Pulse did not record', () => {
    const line = activityLine({ missing: true, chatCount: 0, sevenTvEmoteCount: 0, totalEmoteCount: 0 })
    expect(line).toBe('50 viewers · — chat/min · — emotes/min')
    expect(container?.querySelector('.pulse-sel-detail')?.textContent).toBe('Not recorded')
    expect(container?.textContent?.match(/Not recorded/g)).toHaveLength(1)
  })

  it('says "Not recorded" once, not 0 or "not sampled", for a minute filled in between records', () => {
    const line = activityLine({ unrecorded: true, missing: false, chatCount: 0, sevenTvEmoteCount: 0, viewerCount: undefined, viewerSamples: undefined })
    expect(line).toBe('— viewers · — chat/min · — emotes/min')
    expect(container?.textContent?.match(/Not recorded/g)).toHaveLength(1)
    expect(line).not.toMatch(/\b0\b/)
    expect(container?.textContent).not.toMatch(/not sampled|Minute activity/i)
  })

  it('renders selected-minute emotes as vertical name and usage rows', () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    act(() => {
      root?.render(
        <ChartMinuteInspectCard
          rollup={{
            offsetSeconds: 600,
            chatCount: 10,
            totalEmoteCount: 2,
            topEmotes: [{ name: 'LOL', count: 1_234 }],
          }}
          backendUrl="https://api.streampulse.stream"
          onClose={() => undefined}
        />,
      )
    })

    const row = container.querySelector<HTMLElement>('[data-moment-inspector-emote-row="true"]')
    expect(row?.textContent).toContain('LOL')
    expect(row?.textContent).toContain('1,234 uses')
    expect(row?.lastElementChild?.classList.contains('pulse-sel-uses')).toBe(true)
    expect(panelRule('pulse-sel-uses')).toContain(' flex-shrink: 0;')
  })

  it('offers only Jump and Analytics for a committed raw minute', () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    act(() => {
      root?.render(
        <ChartMinuteInspectCard
          rollup={{ offsetSeconds: 9_561, chatCount: 10, totalEmoteCount: 2 }}
          backendUrl="https://api.streampulse.stream"
          jumpLabel="Jump in player"
          onJump={() => undefined}
          onAnalytics={() => undefined}
          onClose={() => undefined}
        />,
      )
    })

    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
    expect(buttons.some(button => button.textContent?.includes('Jump in player'))).toBe(true)
    expect(buttons.some(button => button.textContent?.includes('Hub'))).toBe(true)
    expect(buttons.some(button => button.textContent === 'Bookmark')).toBe(false)
  })

  it('gives a Just Chatting minute with no emotes its box art, so the card never opens empty', () => {
    const views: Array<{ art?: string; emote?: string }> = []
    const page = globalThis as { __pulseMomentFrames?: unknown }
    page.__pulseMomentFrames = { mount: (_host: HTMLElement, view: { art?: string; emote?: string }) => { views.push(view); return () => undefined } }
    try {
      container = document.createElement('div')
      document.body.appendChild(container)
      root = createRoot(container)
      act(() => {
        root?.render(
          <ChartMinuteInspectCard
            rollup={{ offsetSeconds: 966, chatCount: 10, sevenTvEmoteCount: 0, totalEmoteCount: 0, viewerCount: 194, topEmotes: [] }}
            backendUrl="https://api.streampulse.stream"
            jumpLabel="Jump in player"
            games={[{ gameName: 'Just Chatting', categoryId: '509658', offsetSeconds: 0, durationSeconds: 1_400 }]}
          />,
        )
      })
      expect(views.at(-1)?.art).toContain('/ttv-boxart/509658')
      expect(views.at(-1)?.emote).toBeUndefined()
    } finally {
      delete page.__pulseMomentFrames
    }
  })
})
