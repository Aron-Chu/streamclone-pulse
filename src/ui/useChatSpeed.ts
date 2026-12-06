import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { chatSpeed, subscribeChatSpeed, type ChatSpike } from '../content/chatSpeed.ts'
import { addSpikeTally, getSpikeTally } from '../shared/storage.ts'

function useChat<T>(login: string | undefined, read: (login: string) => T): T | undefined {
  const subscribe = useCallback((listener: () => void) => login ? subscribeChatSpeed(login, listener) : () => {}, [login])
  // Nothing is read outside a browser tab (server rendering in tests).
  return useSyncExternalStore(subscribe, () => login ? read(login) : undefined, () => undefined)
}

/** The spike on now in `login`'s chat, read on this computer; undefined without a login (not live) or outside a spike. */
export const useChatSpike = (login?: string): ChatSpike | undefined => useChat(login, name => chatSpeed(name)?.spike)

/** Lines a minute in `login`'s chat over the last three seconds; undefined until its chat has been read. */
export const useChatRate = (login?: string): number | undefined => useChat(login, name => chatSpeed(name)?.perMinute)

/** Whether `login`'s chat is being read; false where Twitch shows none (popout, chat hidden), so the panel's minute stays in charge. */
export const useChatSeen = (login?: string): boolean => useChat(login, name => !!chatSpeed(name)) === true

/** The header line during a spike: who led it, when one emote did. */
export const spikeLead = (spike: ChatSpike) => spike.leader ? `Spike · led by ${spike.leader.name}` : 'Spike in chat'

/** Counts each spike once toward this stream's recap line. */
export function useSpikeTally(login: string | undefined, stream: string | undefined, spike: ChatSpike | undefined) {
  useEffect(() => {
    if (login && stream && spike) void addSpikeTally(login, stream, spike.at, spike.leader?.name).catch(() => {})
  }, [login, stream, spike])
}

/** "You were there for 4 spikes, 2 led by KEKW.", for `stream` only; undefined when none were counted. */
export function useSpikeNote(login: string | undefined, stream: string | undefined): string | undefined {
  const [note, setNote] = useState<string>()
  useEffect(() => {
    setNote(undefined)
    if (!login || !stream) return
    let live = true
    getSpikeTally(login).then(tally => {
      if (!live || tally?.stream !== stream || !tally.spikes) return
      const [name, led] = Object.entries(tally.led).sort(([, a], [, b]) => b - a)[0] ?? []
      setNote(`You were there for ${tally.spikes} ${tally.spikes === 1 ? 'spike' : 'spikes'}${name ? `, ${led} led by ${name}` : ''}.`)
    }, () => {})
    return () => { live = false }
  }, [login, stream])
  return note
}
