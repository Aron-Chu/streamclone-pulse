import { useEffect, useState } from 'react'
import { sendBackgroundMessage } from '../content/bridge.ts'
import { usualOf } from './islands/islandsModel.ts'

/**
 * This channel's usual viewers, the middle of its past streams (★I1's "×
 * usual" chip on Right now), or null until 3 past streams have a figure. Asks
 * only while `on`; the worker keeps the rows for 5 minutes.
 */
export function useUsualViewers(login: string, streamId: string | undefined, on: boolean): number | null {
  const key = `${login}\n${streamId ?? ''}`
  const [state, setState] = useState<{ key: string; value: number | null }>()
  useEffect(() => {
    if (!on || !login) return
    let current = true
    sendBackgroundMessage({ type: 'LIST_PAST_VODS', login, liveStreamId: streamId, isLive: true }).then(result => {
      if (!current) return
      const rows = 'type' in result && result.type === 'PAST_VODS' ? result.items : []
      setState({ key, value: usualOf(rows, streamId, row => row.avgViewers)?.value ?? null })
    }, () => undefined)
    return () => { current = false }
  }, [on, key])
  return on && state?.key === key ? state.value : null
}
