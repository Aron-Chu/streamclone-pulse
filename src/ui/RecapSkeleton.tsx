/** The recap loading takes its card's shape: three figures, the games, then the chart. */
export function RecapSkeleton() {
  return (
    <div className="pulse-skel-stack" aria-busy="true" aria-label="Loading stream recap">
      <div className="pulse-skel-metrics">
        <div className="pulse-shimmer" />
        <div className="pulse-shimmer" />
        <div className="pulse-shimmer" />
      </div>
      <div className="pulse-shimmer pulse-skel-games" />
      <div className="pulse-shimmer pulse-skel-chart" />
    </div>
  )
}
