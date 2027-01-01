import { useEffect, useState } from 'react'

/** Keep the offer hidden until the latest read succeeds, including after a sync change. */
export function useExtra<T>(read: () => Promise<T>, key: string, fallbackKey?: string): T | undefined {
  const [value, setValue] = useState<T>()
  useEffect(() => {
    const events = globalThis.chrome?.storage?.onChanged
    let version = 0
    const load = () => {
      const request = ++version
      void read().catch(() => undefined).then(next => { if (request === version) setValue(next) })
    }
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
      if (area !== 'sync' || !(changes[key] || (fallbackKey && changes[fallbackKey]))) return
      // A previous opt-in must not survive an opt-out while sync is slow.
      setValue(undefined)
      load()
    }
    events?.addListener(changed)
    load()
    return () => { version++; events?.removeListener(changed) }
  }, [read, key, fallbackKey])
  return value
}
