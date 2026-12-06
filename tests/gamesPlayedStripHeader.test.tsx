// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { GamesPlayedStrip, type GamesPlayedStripProps } from '../src/ui/GamesPlayedStrip.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let cleanup: (() => void) | null = null
afterEach(() => { cleanup?.(); cleanup = null })

function render(props: GamesPlayedStripProps) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  act(() => root.render(<GamesPlayedStrip {...props} />))
  cleanup = () => { act(() => root.unmount()); host.remove() }
  return host
}

const meta = (host: HTMLElement) => host.querySelector('.pulse-games-meta')?.textContent ?? null
const tile = (host: HTMLElement) => host.querySelector<HTMLButtonElement>('[data-games-played-item]')!
const valorant = [{ gameName: 'VALORANT', offsetSeconds: 0, durationSeconds: 9660, categoryId: '516575' }]

describe('the panel games tiles header (C3)', () => {
  it('one game that runs the whole live stream says so, and an ended one drops "so far"', () => {
    const live = render({ durationSeconds: 9660, games: valorant, whole: true })
    expect(meta(live)).toBe('2h 41m · the whole stream so far')
    cleanup?.()
    expect(meta(render({ durationSeconds: 9660, games: valorant, whole: true, settled: true }))).toBe('2h 41m · the whole stream')
  })

  it('a game that started later keeps its stretch, and the recap (no whole) keeps its stretch too', () => {
    const late = render({ durationSeconds: 3600, whole: true, games: [{ gameName: 'Minecraft', offsetSeconds: 1200, durationSeconds: 2400 }] })
    expect(meta(late)).toBe('0:20:00–1:00:00 · 40m')
    cleanup?.()
    expect(meta(render({ durationSeconds: 9660, games: valorant, settled: true }))).toBe('0:00:00–2:41:00 · 2h 41m')
  })

  it('claims no time for a category standing in for the stream', () => {
    const host = render({ durationSeconds: 3600, whole: true, timed: false, games: [{ gameName: 'Just Chatting', offsetSeconds: 0, durationSeconds: 3600 }] })
    expect(host.querySelector('.pulse-games-name')?.textContent).toBe('Just Chatting')
    expect(meta(host)).toBe('')
    expect(tile(host).title).toBe('Just Chatting')
    act(() => tile(host).click())
    expect(meta(host)).toBe('pinned')
  })
})
