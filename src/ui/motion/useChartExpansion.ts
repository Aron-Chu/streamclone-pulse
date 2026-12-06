import { useState } from 'react'

/**
 * Length of the chart shell's height reveal. It is the CSS transition on
 * `.pulse-oc` (`--pulse-motion-data`), which the global reduced-motion rule
 * turns off.
 */
export const CHART_EXPANSION_MS = 180

export interface ChartExpansionHeights {
  collapsed: number
  expanded: number
}

export interface ChartExpansionOptions {
  identity: string
  heights: ChartExpansionHeights
}

export interface ChartExpansionState {
  expanded: boolean
  height: number
  progress: number
  expand: () => void
  reset: () => void
}

/**
 * Expand and Reset settle in one render. The chart lays out once at its final
 * height and lane split, and the shell's CSS height transition reveals it.
 * A per-frame animation used to re-render the whole chart about eleven times
 * per toggle.
 */
export function useChartExpansion({ identity, heights }: ChartExpansionOptions): ChartExpansionState {
  // Expansion belongs to one stream/VOD: a new identity reads as collapsed in
  // the same render, so it never paints the previous identity's expanded frame.
  const [state, setState] = useState({ identity, expanded: false })
  const expanded = state.identity === identity && state.expanded
  return {
    expanded,
    height: expanded ? heights.expanded : heights.collapsed,
    progress: expanded ? 1 : 0,
    expand: () => setState({ identity, expanded: true }),
    reset: () => setState({ identity, expanded: false }),
  }
}
