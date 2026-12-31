import { useEffect, useState } from 'react'

/** One of the live extras' settings (src/shared/liveExtras.ts), and its changes; undefined until read. */
export function useExtra<T>(key: string, clean: (value: unknown) => T): T | undefined {
  const [value, setValue] = useState<T>()
  useEffect(() => {
    const storage = globalThis.chrome?.storage
    let current = true
    void Promise.resolve(storage?.sync?.get(key)).then(items => { if (current) setValue(clean(items?.[key])) }, () => { if (current) setValue(clean(undefined)) })
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
      if (area === 'sync' && changes[key]) setValue(clean(changes[key]!.newValue))
    }
    storage?.onChanged?.addListener(changed)
    return () => { current = false; storage?.onChanged?.removeListener(changed) }
  }, [key])
  return value
}
