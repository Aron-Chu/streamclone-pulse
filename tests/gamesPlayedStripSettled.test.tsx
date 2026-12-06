// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { GamesPlayedStrip, type GamesPlayedStripProps } from '../src/ui/GamesPlayedStrip.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function empty(props: GamesPlayedStripProps) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  act(() => root.render(<GamesPlayedStrip {...props} />))
  const strip = host.querySelector('[data-games-played-empty]')
  const found = { empty: strip !== null, settled: strip?.getAttribute('data-games-settled') ?? null }
  act(() => root.unmount())
  host.remove()
  return found
}

describe('the empty games strip on a replay', () => {
  it('closes when the stream has no games', () => {
    expect(empty({ durationSeconds: 3600, settled: true })).toEqual({ empty: true, settled: 'true' })
    // Not before the length is known: nothing closes and then opens again.
    expect(empty({ durationSeconds: 0, settled: true })).toEqual({ empty: true, settled: null })
  })

  it('keeps its room on a zoomed stretch with no game, so zooming moves nothing below it', () => {
    const games = [
      { gameName: 'Just Chatting', offsetSeconds: 0, durationSeconds: 600 },
      { gameName: 'Minecraft', offsetSeconds: 600, durationSeconds: 600 },
    ]
    expect(empty({ durationSeconds: 3600, settled: true, games, visibleRange: { startOffset: 2400, endOffset: 3600 } }))
      .toEqual({ empty: true, settled: null })
  })
})
