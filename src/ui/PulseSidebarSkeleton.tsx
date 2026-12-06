/** The loading panel takes the real panel's shape: a stats card holding the chart, then Top moments. */
export const PULSE_SIDEBAR_SKELETON_MIN_HEIGHT = 520

export function pulseSidebarSkeletonStatusCopy(hostedBackend: boolean): {
  title: string
  detail: string
} {
  return {
    title: 'Loading Pulse',
    detail: hostedBackend
      ? 'Fetching live analytics from StreamPulse…'
      : 'Waiting for Pulse data from your StreamPulse stack…',
  }
}

export interface PulseSidebarSkeletonProps {
  hostedBackend?: boolean
}

export function PulseSidebarSkeleton({ hostedBackend = true }: PulseSidebarSkeletonProps) {
  const copy = pulseSidebarSkeletonStatusCopy(hostedBackend)
  return (
    <div className="pulse-skel" aria-busy="true" aria-label="Loading Pulse">
      <div className="pulse-skel-card">
        <div className="pulse-shimmer pulse-skel-title" />
        <div className="pulse-skel-metrics">
          <div className="pulse-shimmer" />
          <div className="pulse-shimmer" />
          <div className="pulse-shimmer" />
        </div>
        <div className="pulse-shimmer pulse-skel-games" />
        <div className="pulse-shimmer pulse-skel-chart" />
      </div>
      <div className="pulse-skel-card">
        <div className="pulse-shimmer pulse-skel-title" />
        <div className="pulse-shimmer pulse-skel-moment" />
        <div className="pulse-shimmer pulse-skel-row" />
        <div className="pulse-shimmer pulse-skel-row" />
      </div>
      <p className="pulse-skel-status">{copy.title}</p>
      <p className="pulse-skel-detail">{copy.detail}</p>
    </div>
  )
}
