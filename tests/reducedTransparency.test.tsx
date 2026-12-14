// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { REDUCED_TRANSPARENCY_QUERY, SOLID_CARDS_NOTE, useReducedTransparency } from '../src/options/reducedTransparency.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Frost and Card shade grey out while the computer keeps every card solid, and follow the setting live. */

function fakeQuery(initial: boolean) {
  const listeners = new Set<() => void>()
  const query = {
    matches: initial,
    media: REDUCED_TRANSPARENCY_QUERY,
    addEventListener: vi.fn((_type: string, listener: () => void) => { listeners.add(listener) }),
    removeEventListener: vi.fn((_type: string, listener: () => void) => { listeners.delete(listener) }),
  }
  return { query, set(next: boolean) { query.matches = next; listeners.forEach(listener => listener()) }, listeners }
}

function Probe() {
  return <span>{useReducedTransparency() ? 'solid' : 'glass'}</span>
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

describe('useReducedTransparency', () => {
  it('reads the computer’s setting, follows a change live and stops listening on unmount', async () => {
    const fake = fakeQuery(true)
    const matchMedia = vi.fn(() => fake.query)
    vi.stubGlobal('matchMedia', matchMedia)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => root.render(<Probe />))
    expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-transparency: reduce)')
    expect(host.textContent).toBe('solid')
    await act(async () => fake.set(false))
    expect(host.textContent).toBe('glass')
    await act(async () => fake.set(true))
    expect(host.textContent).toBe('solid')
    act(() => root.unmount())
    expect(fake.listeners.size).toBe(0)
  })

  it('reads glass when the browser cannot say, so the controls stay usable', async () => {
    vi.stubGlobal('matchMedia', undefined)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => root.render(<Probe />))
    expect(host.textContent).toBe('glass')
    act(() => root.unmount())
  })

  it('says why in one plain line', () => {
    expect(SOLID_CARDS_NOTE).toBe('Your computer’s transparency effects are off, so islands stay solid.')
  })
})
