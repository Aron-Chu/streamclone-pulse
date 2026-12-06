import { useSyncExternalStore } from 'react'

/**
 * A chart value that changes faster than the panel should re-render. Only the
 * part that shows it subscribes: the hover readout for the pointer's offset
 * (the live panel and Past streams both use it), and the zoom row for where a
 * wheel zoom is headed while the chart eases.
 */
export interface ChartValueStore<T> {
  get: () => T
  set: (next: T) => void
  subscribe: (listener: () => void) => () => void
}

export function createChartValueStore<T>(initial: T): ChartValueStore<T> {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: next => {
      if (next === value) return
      value = next
      for (const listener of listeners) listener()
    },
    subscribe: listener => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}

export type ChartHoverOffsetStore = ChartValueStore<number | null>

export function createChartHoverOffsetStore(): ChartHoverOffsetStore {
  return createChartValueStore<number | null>(null)
}

export function useChartValue<T>(store: ChartValueStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}

/** Re-renders only when `pick` gives a different answer; `pick` returns a plain value, never a new object. */
export function useChartValuePick<T, P extends boolean | number | string | null>(store: ChartValueStore<T>, pick: (value: T) => P): P {
  const read = () => pick(store.get())
  return useSyncExternalStore(store.subscribe, read, read)
}

export function useChartHoverOffset(store: ChartHoverOffsetStore): number | null {
  return useChartValue(store)
}
