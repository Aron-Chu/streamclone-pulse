import { useEffect, useState } from 'react'
import { LOOKS_TRIAL_KEY, readLooksOn, startLooksTrial, stopLooksTrial } from '../shared/supporterLooksTrial.ts'

/** Whether free looks are on (undefined until read). Keeps both settings surfaces in sync without a polling timer. */
export function useLooksTrial(eligible: boolean) {
  const [on, setOn] = useState<boolean>()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!eligible || typeof chrome === 'undefined' || !chrome.storage?.local || !chrome.storage.onChanged) { setOn(undefined); setFailed(false); return }
    let alive = true
    let read = 0
    const refresh = () => {
      const current = ++read
      void readLooksOn().then(value => {
        if (alive && read === current) { setOn(value); setFailed(false) }
      }, () => { if (alive && read === current) { setOn(undefined); setFailed(true) } })
    }
    const changed = (items: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && LOOKS_TRIAL_KEY in items) refresh()
    }
    chrome.storage.onChanged.addListener(changed)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    refresh()
    return () => {
      alive = false
      chrome.storage.onChanged.removeListener(changed)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [eligible])
  const start = async () => {
    if (!eligible || pending || on !== false) return
    setPending(true)
    setFailed(false)
    try { await startLooksTrial(); setOn(true) }
    catch { setOn(undefined); setFailed(true) }
    finally { setPending(false) }
  }
  /** Resolves false when the look is still on. */
  const stop = async (): Promise<boolean> => {
    if (!eligible || pending || on !== true) return false
    setPending(true)
    try { await stopLooksTrial(); setOn(false); return true }
    catch { return false }
    finally { setPending(false) }
  }
  return { on: eligible ? on : undefined, start, stop, pending, failed: eligible && failed }
}
