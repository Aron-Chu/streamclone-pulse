/**
 * Build-time switch for the three widgets under a live stream's graph (VITE_PUBLIC_CHANNEL_USUAL). Off unless
 * the build sets it to `on` (or `1`). Off, the session page renders as shipped and never asks. On, it reads
 * /v1/portal/analytics/channels/<login>/usual once per live stream: keep it off until the backend serves that.
 */
export function channelUsualEnabled(): boolean {
  const value = import.meta.env.VITE_PUBLIC_CHANNEL_USUAL
  return value === 'on' || value === '1'
}
