// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ExtensionPeak, ExtensionRollup } from '../src/shared/messages.ts'
import { PulseOverviewChart } from '../src/ui/PulseOverviewChart.tsx'

const rollups: ExtensionRollup[] = Array.from({ length: 12 }, (_, index) => ({
  offsetSeconds: index * 60,
  viewerCount: 100 + index,
  chatCount: index === 4 ? 90 : 12,
  sevenTvEmoteCount: index === 8 ? 60 : 4,
}))

const emoteSpike: ExtensionPeak = {
  offsetSeconds: 480,
  score: 80,
  reasons: ['emote burst'],
  reasonLabel: 'Emote burst',
  dominantSignal: 'emotes',
  topEmotes: [
    { name: 'Pog', count: 12 },
    { name: 'KEKW', count: 40 },
  ],
}
const chatSpike: ExtensionPeak = {
  offsetSeconds: 240,
  score: 70,
  reasons: ['chat burst'],
  reasonLabel: 'Chat burst',
  dominantSignal: 'chat',
}

describe('spike marks', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function renderChart(peaks: ExtensionPeak[]): void {
    act(() => {
      root.render(
        <PulseOverviewChart
          rollups={rollups}
          peakMarkers={peaks}
          showPeakMarkers
          onSelectIndex={() => undefined}
        />,
      )
    })
  }

  const marker = (offset: number) => container.querySelector(`[data-chart-moment-marker-offset="${offset}"]`)

  it('names the emote that led a spike, and falls back to its line icon only when none was recorded', () => {
    renderChart([emoteSpike, chatSpike])
    const emote = marker(480)
    expect(emote?.querySelector('[data-spike-symbol="face"]')?.getAttribute('data-spike-emote')).toBe('KEKW')
    expect(emote?.getAttribute('aria-label')).toContain('Emote burst · top emote KEKW · score 80')
    expect(emote?.querySelector('title')?.textContent).toContain('· Emote burst · top emote KEKW · score 80')

    const chat = marker(240)
    expect(chat?.querySelector('[data-spike-symbol="icon"] svg')).not.toBeNull()
    expect(container.querySelector('[data-chart-moment-marker] > circle')).toBeNull()
    expect(chat?.getAttribute('aria-label')).toContain('Chat burst · score 70')
    expect(chat?.getAttribute('aria-label')).not.toContain('top emote')
  })

  it('shows the emote on a chat or viewer spike too, from its minute when the spike lists none', () => {
    renderChart([
      { ...chatSpike, topEmotes: [{ name: 'OMEGALUL', count: 9 }] },
      { ...emoteSpike, topEmotes: undefined, dominantSignal: 'viewers', reasons: ['viewer jump'] },
    ])
    expect(marker(240)?.querySelector('[data-spike-emote="OMEGALUL"]')).not.toBeNull()
    expect(marker(480)?.querySelector('[data-spike-symbol="icon"]')).not.toBeNull()
  })

  it('never draws one spike on top of another; the higher ranked one shows', () => {
    // Two on the same minute is the simplest crowd.
    renderChart([chatSpike, { ...chatSpike, score: 60, topEmotes: [{ name: 'Pog', count: 3 }] }])
    expect(container.querySelectorAll('[data-chart-moment-marker]')).toHaveLength(1)
    expect(marker(240)?.getAttribute('aria-label')).toContain('score 70')
  })

  it('keeps a rescored or reranked spike mounted and active, so its pop does not replay', () => {
    renderChart([emoteSpike, chatSpike])
    const face = marker(480)?.querySelector('[data-spike-symbol="face"]')
    const icon = marker(240)?.querySelector('[data-spike-symbol="icon"]')
    expect(face).not.toBeNull()
    act(() => {
      marker(480)?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    })
    expect(marker(480)?.getAttribute('data-chart-moment-marker-state')).toBe('active')

    // A live poll rescores both and swaps their rank.
    renderChart([{ ...chatSpike, score: 99 }, { ...emoteSpike, score: 81 }])
    expect(marker(480)?.querySelector('[data-spike-symbol="face"]')).toBe(face)
    expect(marker(240)?.querySelector('[data-spike-symbol="icon"]')).toBe(icon)
    expect(marker(480)?.getAttribute('aria-label')).toContain('score 81')
    expect(marker(480)?.getAttribute('data-chart-moment-marker-state')).toBe('active')
  })
})
