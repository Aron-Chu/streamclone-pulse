/**
 * Build-time switch for the session page's new layout (VITE_PUBLIC_SESSION_LAYOUT)
 * at /analytics/:login/:streamId. Off unless the build sets it to `on` (or `1`).
 * Off, the session page renders as shipped. On, it shows the reworked header,
 * stream list and moment picks. Robots and canonical rules are the same either way.
 */
export function sessionLayoutEnabled(): boolean {
  const value = import.meta.env.VITE_PUBLIC_SESSION_LAYOUT
  return value === 'on' || value === '1'
}
