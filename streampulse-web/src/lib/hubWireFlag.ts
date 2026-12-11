/**
 * Build-time switch for the Hub's live wire (VITE_PUBLIC_HUB_WIRE). Off unless
 * the build sets it to `on` (or `1`). Off, the Hub renders as shipped. On, the
 * Hub shows the live wire beside its activity graph (moments and Picking up on
 * one "× its own usual" ruler) and points its emote section to the Emotes page.
 * It reads only the Hub's existing public routes.
 */
export function hubWireEnabled(): boolean {
  const value = import.meta.env.VITE_PUBLIC_HUB_WIRE
  return value === 'on' || value === '1'
}
