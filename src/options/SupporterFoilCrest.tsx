import { useEffect, useId, useRef, type CSSProperties, type PointerEvent } from 'react'
import { SUPPORTER_CREST_GEMS, SUPPORTER_CREST_PULSE_PATH, type SupporterTenure } from '../shared/supporterPaint.ts'

const REST = { '--rx': '0deg', '--ry': '0deg', '--mx': '50%', '--my': '35%' } as const

/** The gem outline as a CSS clip path, so the sheen stays inside the crest. */
function clipFor(points: string): string {
  const corners = points.split(' ').map(point => point.split(',').map(n => `${((Number(n) / 18) * 100).toFixed(2)}%`).join(' '))
  return `polygon(${corners.join(', ')})`
}

/**
 * The tenure crest drawn large with a foil sheen. It uses the same shapes as
 * the flat crest in chat, tilts toward the pointer, and sweeps once each time
 * `sweep` changes. There is no animation loop: it repaints only on pointer
 * moves and the sweep. With reduced motion it stays flat.
 */
export function SupporterFoilCrest({ tenure, label, sweep = 0 }: { tenure: SupporterTenure; label: string; sweep?: number }) {
  const gem = SUPPORTER_CREST_GEMS[tenure]
  const fillId = `${useId()}-foil`
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = box.current
    if (!node || sweep === 0) return
    node.classList.remove('is-sweeping')
    void node.offsetWidth
    node.classList.add('is-sweeping')
  }, [sweep])
  const tilt = (event: PointerEvent<HTMLDivElement>) => {
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const node = event.currentTarget
    const rect = node.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const u = (event.clientX - rect.left) / rect.width
    const v = (event.clientY - rect.top) / rect.height
    node.style.setProperty('--ry', `${((u - 0.5) * 30).toFixed(1)}deg`)
    node.style.setProperty('--rx', `${((0.5 - v) * 26).toFixed(1)}deg`)
    node.style.setProperty('--mx', `${Math.round(u * 100)}%`)
    node.style.setProperty('--my', `${Math.round(v * 100)}%`)
  }
  const rest = (event: PointerEvent<HTMLDivElement>) => {
    for (const [name, value] of Object.entries(REST)) event.currentTarget.style.setProperty(name, value)
  }
  const line = { vectorEffect: 'non-scaling-stroke', strokeLinecap: 'round', strokeLinejoin: 'round' } as const
  return (
    <div
      ref={box}
      className="pulse-foil-crest"
      data-foil-crest={tenure}
      role="img"
      aria-label={`Tenure crest, ${label}`}
      style={{ '--edge': gem.edge, '--clip': clipFor(gem.points) } as CSSProperties}
      onPointerMove={tilt}
      onPointerLeave={rest}
      onAnimationEnd={event => event.currentTarget.classList.remove('is-sweeping')}
    >
      <div className="pulse-foil-crest-tilt">
        <svg className="pulse-foil-crest-gem" viewBox="0 0 18 18" aria-hidden="true">
          <defs>
            <linearGradient id={fillId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={gem.edge} stopOpacity="0.32" />
              <stop offset="0.55" stopColor="#08080a" />
            </linearGradient>
          </defs>
          <polygon points={gem.points} fill={`url(#${fillId})`} stroke={gem.edge} strokeWidth="2.5" {...line} />
          <path d={SUPPORTER_CREST_PULSE_PATH} fill="none" stroke="#fff" strokeWidth="3" {...line} />
          <path d={gem.rank} fill="none" stroke={gem.edge} strokeWidth="3" {...line} />
          {gem.crown ? <path d={gem.crown} fill="none" stroke="#ffe8a6" strokeWidth="2" {...line} /> : null}
        </svg>
        <div className="pulse-foil-crest-sheen" />
      </div>
    </div>
  )
}
