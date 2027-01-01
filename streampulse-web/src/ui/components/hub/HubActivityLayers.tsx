/**
 * Moment markers on the hub graph: one hairline tick per marker the caller
 * passes, drawn at settle and hidden while the view moves.
 */
import type { SpLayer } from '@streampulse/pulse-charts/spchart'

export interface HubMarkerInput {
  key: string
  /** Event time when known, else the bucket start. */
  ms: number
}

export function hubMarkersLayer(markers: readonly HubMarkerInput[]): SpLayer | null {
  if (!markers.length) return null
  return {
    id: 'hub-markers',
    panel: 'rates',
    mode: 'settle',
    render(ctx) {
      let d = ''
      for (const marker of markers) {
        const x = Math.round(ctx.xOfMs(marker.ms)) + 0.5
        if (x < 0 || x > ctx.width) continue
        d += `M${x} ${ctx.box.y}v6`
      }
      return d ? <path className="hub-act-marker" data-hub-moment-markers="" d={d} /> : null
    },
  }
}
