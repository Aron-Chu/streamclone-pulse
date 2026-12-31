import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HUB_PICTURE_WAIT_MS, useHubAfterPicture } from '../src/hooks/useHubAfterPicture'
import type { PublicHubState } from '../src/hooks/usePublicHubData'

const state = (part: Partial<PublicHubState>) => ({ data: null, loading: true, loadSource: null, ...part }) as PublicHubState
const answer = (id = 1) => state({ data: { id } as unknown as PublicHubState['data'], loading: false, loadSource: 'full' })
const saved = state({ data: { id: 0 } as unknown as PublicHubState['data'], loading: false, loadSource: 'cache' })

let phone = true
beforeEach(() => {
  phone = true
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({ matches: phone, addEventListener() {}, removeEventListener() {} }))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); window.scrollY = 0 })

const mount = (first: PublicHubState, atOnce = false) =>
  renderHook(({ hub, now }) => useHubAfterPicture(hub, now), { initialProps: { hub: first, now: atOnce } })

describe('useHubAfterPicture', () => {
  it('gives a phone the rest of the page after the first live picture', () => {
    const first = answer()
    const view = mount(first)
    expect(view.result.current.hub).toMatchObject({ data: null, loading: true, hubReadPending: true })
    act(() => view.result.current.onPicture())
    expect(view.result.current.hub).toBe(first)
  })

  it('waits no longer than 2 s for that picture', () => {
    const view = mount(answer())
    act(() => { vi.advanceTimersByTime(HUB_PICTURE_WAIT_MS - 1) })
    expect(view.result.current.hub.data).toBeNull()
    act(() => { vi.advanceTimersByTime(1) })
    expect(view.result.current.hub.data).toEqual({ id: 1 })
  })

  it.each(['scroll', 'pointerdown', 'keydown'])('stops waiting at the reader’s first %s', (type) => {
    const view = mount(answer())
    act(() => { window.dispatchEvent(new Event(type)) })
    expect(view.result.current.hub.data).toEqual({ id: 1 })
  })

  it('does not hold a wide screen, a link further down, or a page already scrolled', () => {
    phone = false
    expect(mount(answer()).result.current.hub.data).toEqual({ id: 1 })
    phone = true
    expect(mount(answer(), true).result.current.hub.data).toEqual({ id: 1 })
    window.scrollY = 400
    expect(mount(answer()).result.current.hub.data).toEqual({ id: 1 })
  })

  it('keeps the saved copy up while it waits, and shows a failed read at once', () => {
    const view = mount(saved)
    expect(view.result.current.hub).toBe(saved)
    view.rerender({ hub: answer(), now: false })
    expect(view.result.current.hub).toBe(saved)
    const failed = state({ loading: false, error: { kind: 'server' } as unknown as PublicHubState['error'] })
    view.rerender({ hub: failed, now: false })
    expect(view.result.current.hub).toBe(failed)
  })

  it('lets every later answer straight through', () => {
    const view = mount(state({}))
    view.rerender({ hub: answer(1), now: false })
    act(() => view.result.current.onPicture())
    const next = answer(2)
    view.rerender({ hub: next, now: false })
    expect(view.result.current.hub).toBe(next)
  })
})
