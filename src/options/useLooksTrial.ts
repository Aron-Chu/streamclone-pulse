import { useEffect, useState } from 'react'
import { LOOKS_TRIAL_KEY, readTrialEnd, startLooksTrial } from '../shared/supporterLooksTrial.ts'

/** Keep both settings surfaces in sync without a polling timer. */
export function useLooksTrial(eligible: boolean) {
  const [until, setUntil] = useState<number | null>()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!eligible || typeof chrome === 'undefined' || !chrome.storage?.local || !chrome.storage.onChanged) { setUntil(undefined); setFailed(false); return }
    let alive = true
    let read = 0
    const refresh = () => {
      const current = ++read
      void readTrialEnd().then(end => {
        if (alive && read === current) { setUntil(end); setFailed(false) }
      }, () => { if (alive && read === current) { setUntil(undefined); setFailed(true) } })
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
  useEffect(() => {
    if (!until) return
    const timer = window.setTimeout(() => setUntil(0), Math.max(0, until - Date.now()))
    return () => window.clearTimeout(timer)
  }, [until])
  const start = async () => {
    if (!eligible || pending || until !== null) return
    setPending(true)
    setFailed(false)
    try { setUntil(await startLooksTrial()) }
    catch { setUntil(undefined); setFailed(true) }
    finally { setPending(false) }
  }
  return { until: eligible ? until : undefined, start, pending, failed: eligible && failed }
}
