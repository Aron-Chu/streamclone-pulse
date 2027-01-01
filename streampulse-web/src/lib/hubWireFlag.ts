/**
 * Build-time switch for the Hub's live wire (VITE_PUBLIC_HUB_WIRE). Off unless
 * the build sets it to `on` (or `1`). On, the Hub's right column lists who is
 * picking up and the latest spikes, and its emote section points to the Emotes
 * page. Off, Top moments today and Picking up now are boxes under the graph.
 * It reads only the Hub's existing public routes.
 */
export function hubWireEnabled(): boolean {
  const value = import.meta.env.VITE_PUBLIC_HUB_WIRE
  return value === 'on' || value === '1'
}
