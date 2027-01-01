// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import type { LiveCardsProps } from '../src/shared/liveCardsContract.ts'
import { setAwayLineEnabled } from '../src/shared/awayLine.ts'
import { getCatchUp } from '../src/shared/liveExtras.ts'
import { LiveCards, PlayerCatchUp } from '../src/ui/liveCards/LiveCards.tsx'
import { endTour } from '../src/ui/recapBest/bestTour.ts'

vi.mock('../src/ui/recapBest/bestTour.ts', async load => ({ ...await load<object>(), endTour: vi.fn() }))

type Items = Record<string, unknown>
type Listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void

function storage(values: Items) {
  const listeners = new Set<Listener>()
  const sync = {
    get: vi.fn(async (keys: string | string[]) =>
      Object.fromEntries([keys].flat().map(key => [key, values[key]]))),
    set: vi.fn(),
  }
  const local = { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) }
  vi.stubGlobal('chrome', { storage: { sync, local, onChanged: {
    addListener: (listener: Listener) => listeners.add(listener),
    removeListener: (listener: Listener) => listeners.delete(listener),
  } } })
  return { sync, local, change: (key: string, next: unknown) => {
    values[key] = next
    for (const listener of listeners) listener({ [key]: { newValue: next } }, 'sync')
  } }
}

const props = {
  login: 'fixturechan', vodId: '123', onReplay: false, backendUrl: '', onJump: vi.fn(),
  payload: { streamId: 'fixture', currentOffsetSeconds: 1800, rollups: [] },
  points: [],
} as unknown as LiveCardsProps

afterEach(() => vi.unstubAllGlobals())

it('defaults to both unless the old switch was off, and honors each explicit placement', async () => {
  const values: Items = {}
  const { sync } = storage(values)
  expect(await getCatchUp()).toBe('both')
  values.awayLineEnabled = true
  expect(await getCatchUp()).toBe('both')
  values.awayLineEnabled = false
  expect(await getCatchUp()).toBe('off')
  values.catchUp = 'invalid'
  expect(await getCatchUp()).toBe('off')
  for (const place of ['panel', 'player', 'both', 'off']) {
    values.catchUp = place
    expect(await getCatchUp()).toBe(place)
  }
  expect(sync.set).not.toHaveBeenCalled()
})

it('turning the old away line back on cannot opt someone into Catch up or replace a later choice', async () => {
  const values: Items = { awayLineEnabled: false }
  const { sync } = storage(values)
  sync.set.mockImplementation(async items => { Object.assign(values, items) })
  await setAwayLineEnabled(true)
  expect(values.awayLineEnabled).toBe(true)
  expect(await getCatchUp()).toBe('off')
  values.catchUp = 'player'
  await setAwayLineEnabled(false)
  await setAwayLineEnabled(true)
  expect(await getCatchUp()).toBe('player')
})

it('turning the away line off later leaves Catch up where it was', async () => {
  const values: Items = {}
  const { sync } = storage(values)
  sync.set.mockImplementation(async items => { Object.assign(values, items) })
  await setAwayLineEnabled(false)
  expect(values.awayLineEnabled).toBe(false)
  expect(await getCatchUp()).toBe('both')
})

it('never writes a Catch up choice that is already stored: another tab may be changing it', async () => {
  const { sync } = storage({ catchUp: 'player' })
  await setAwayLineEnabled(false)
  expect(sync.set.mock.calls).toEqual([[{ awayLineEnabled: false }]])
})

it('keeps a playing tour while a setting is read again, and ends it when Catch up is turned off', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const { sync, change } = storage({ catchUp: 'both' })
  const root = createRoot(document.createElement('div'))
  try {
    await act(async () => { root.render(<LiveCards {...props} />) })
    vi.mocked(endTour).mockClear()
    let finish!: (result: Items) => void
    sync.get.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    await act(async () => { change('catchUp', 'panel') })
    await act(async () => { finish({ catchUp: 'panel' }) })
    expect(endTour).not.toHaveBeenCalled()
    await act(async () => { change('catchUp', 'off') })
    expect(endTour).toHaveBeenCalledTimes(1)
  } finally { act(() => root.unmount()) }
})

it.each([LiveCards, PlayerCatchUp])('%s skips join history while off and rechecks changes from another tab', async View => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const { local, change } = storage({ awayLineEnabled: false })
  const root = createRoot(document.createElement('div'))
  try {
    await act(async () => { root.render(<View {...props} />) })
    expect(local.get).not.toHaveBeenCalled()
    expect(local.set).not.toHaveBeenCalled()
    await act(async () => { change('catchUp', 'both') })
    expect(local.set).toHaveBeenCalledWith({ 'sp.joined.v1': [{ stream: 'fixture', at: 1800 }] })
    local.get.mockClear()
    await act(async () => { change('catchUp', undefined) })
    await act(async () => { root.render(<View {...props} onReplay />) })
    expect(local.get).not.toHaveBeenCalled()
    await act(async () => { change('catchUp', 'off') })
    await act(async () => { change('awayLineEnabled', true) })
    expect(local.get).not.toHaveBeenCalled()
  } finally { act(() => root.unmount()) }
})

it.each([LiveCards, PlayerCatchUp])('%s cancels a queued join if the viewer opts out during the history read', async View => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const { local, change } = storage({ catchUp: 'both' })
  let finish!: (result: Items) => void
  local.get.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const root = createRoot(document.createElement('div'))
  try {
    await act(async () => { root.render(<View {...props} />) })
    expect(local.get).toHaveBeenCalledTimes(1)
    await act(async () => { change('catchUp', 'off') })
    await act(async () => { finish({}) })
    expect(local.set).not.toHaveBeenCalled()
    await act(async () => { change('catchUp', 'both') })
    expect(local.set).toHaveBeenCalledTimes(1)
  } finally { act(() => root.unmount()) }
})

it('stops recording new streams as soon as an opt-out arrives, even if the next read stalls', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const { sync, local, change } = storage({ catchUp: 'both' })
  const root = createRoot(document.createElement('div'))
  try {
    await act(async () => { root.render(<PlayerCatchUp {...props} />) })
    expect(local.set).toHaveBeenCalledTimes(1)
    sync.get.mockImplementationOnce(() => new Promise(() => {}))
    await act(async () => { change('catchUp', 'off') })
    await act(async () => { root.render(<PlayerCatchUp {...props} payload={{ ...props.payload, streamId: 'next' }} />) })
    expect(local.set).toHaveBeenCalledTimes(1)
  } finally { act(() => root.unmount()) }
})

it('does not treat an unread or stale preference as permission to record a join', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const { sync, local, change } = storage({})
  let finish!: (result: Items) => void
  sync.get.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const root = createRoot(document.createElement('div'))
  try {
    await act(async () => { root.render(<PlayerCatchUp {...props} />) })
    expect(local.get).not.toHaveBeenCalled()
    await act(async () => { change('catchUp', 'off') })
    await act(async () => { finish({ catchUp: 'both' }) })
    expect(local.get).not.toHaveBeenCalled()
    sync.get.mockRejectedValueOnce(new Error('storage unavailable'))
    await act(async () => { change('catchUp', 'both') })
    expect(local.get).not.toHaveBeenCalled()
  } finally { act(() => root.unmount()) }
})
