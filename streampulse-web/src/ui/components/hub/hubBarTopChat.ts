/**
 * The locked bar's busiest chat. The bar card under the chart reads the bar's chats; the readout above the chart
 * names the first one, so a click on a bar answers where the visitor is looking. One value, for one bar.
 */
export interface HubBarTopChat {
  /** The bar it belongs to, [t, end). */
  t: number
  end: number
  name: string
}

let current: HubBarTopChat | null = null
const listeners = new Set<() => void>()

export const getHubBarTopChat = (): HubBarTopChat | null => current

export function setHubBarTopChat(next: HubBarTopChat | null): void {
  if (current === next || (current && next && current.t === next.t && current.end === next.end && current.name === next.name)) return
  current = next
  for (const listener of listeners) listener()
}

export function subscribeHubBarTopChat(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
