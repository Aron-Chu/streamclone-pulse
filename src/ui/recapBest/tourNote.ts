/**
 * "Watch the best 5" on a channel page opens the VOD in a new tab. This
 * one-time note tells the panel there to start playing them. Read once, only
 * by that VOD, and gone after two minutes, like a moment's arrival note
 * (src/shared/momentArrival.ts).
 */
const KEY = 'sp.bestTour.v1' // gitleaks:allow (storage key name)
const TTL_MS = 2 * 60_000

export async function leaveTourNote(vodId: string, now = Date.now()): Promise<void> {
  if (globalThis.chrome?.extension?.inIncognitoContext) return
  await globalThis.chrome?.storage?.local?.set({ [KEY]: { vodId, savedAt: now } }).catch(() => undefined)
}

export async function takeTourNote(vodId: string, now = Date.now()): Promise<boolean> {
  const local = globalThis.chrome?.storage?.local
  try {
    const note = (await local?.get(KEY))?.[KEY] as { vodId?: unknown; savedAt?: unknown } | undefined
    if (!note || note.vodId !== vodId) return false
    await local!.remove(KEY)
    return typeof note.savedAt === 'number' && now - note.savedAt >= 0 && now - note.savedAt < TTL_MS
  } catch {
    return false
  }
}
