/**
 * A small IndexedDB for worker tests: one object store per database, values
 * copied in and out, readwrite transactions one at a time, a put refused in a
 * readonly transaction, and nothing written by a transaction that aborts.
 */
export function memoryIndexedDb() {
  const stored = new Map<string, unknown>()
  const log: string[] = []
  const puts: string[] = []
  const control = { failWrites: false, beforeWrite: undefined as undefined | (() => Promise<void>) }
  let last = Promise.resolve()
  const database = {
    close() {},
    createObjectStore() {},
    transaction(_name: string, mode: 'readonly' | 'readwrite' = 'readonly') {
      log.push(mode)
      const tx = { oncomplete: null as null | (() => void), onerror: null as null | (() => void), onabort: null as null | (() => void), error: null as Error | null, objectStore, abort: () => { aborted = true } }
      const writes = new Map<string, unknown>()
      let aborted = false
      const requests: Array<{ key: string; onsuccess: null | (() => void); result: unknown }> = []
      function objectStore() {
        return {
          get(key: string) { const request = { key, onsuccess: null, result: undefined }; requests.push(request); return request },
          put(value: unknown, key: string) {
            if (mode !== 'readwrite') throw new Error('ReadOnlyError')
            puts.push(key)
            if (control.failWrites) { tx.error = new Error('QuotaExceededError'); aborted = true; return }
            writes.set(key, structuredClone(value))
          },
          delete(key: string) { writes.set(key, undefined) },
        }
      }
      const run = async () => {
        if (mode === 'readwrite') await control.beforeWrite?.()
        for (const request of requests) { request.result = structuredClone(stored.get(request.key)); request.onsuccess?.() }
        if (aborted) return tx.onabort?.()
        for (const [key, value] of writes) value === undefined ? stored.delete(key) : stored.set(key, value)
        tx.oncomplete?.()
      }
      if (mode === 'readwrite') last = last.then(run)
      else void Promise.resolve().then(run)
      return tx
    },
  }
  return { stored, log, puts, control, indexedDB: { open() {
    const request = { result: database, error: null, onupgradeneeded: null, onsuccess: null as null | (() => void), onerror: null }
    queueMicrotask(() => request.onsuccess?.())
    return request
  } } }
}
