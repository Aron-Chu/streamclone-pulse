import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Pause, Play } from 'lucide-react'
import { cn } from '../../primitives/cn'
import { ResilientImage } from '../ResilientImage'
import { TICKER_PICTURE_PX, type TickerItem } from './landingData'

interface EmoteTickerProps {
  variant: 'a' | 'b'
  label: string
  icon?: ReactNode
  items: TickerItem[]
  /** The Pause button's name, with the ticker's in it; English by default. A translated page passes its own. */
  pauseLabel?: string
  /** The Play button's name, as pauseLabel. */
  playLabel?: string
}

function TickerLead({ item, round }: { item: TickerItem; round: boolean }) {
  return (
    <ResilientImage
      className={cn('sl-ticker__img', round && 'sl-ticker__img--round')}
      src={item.image}
      fallbackSrc={item.imageFallback}
      alt=""
      loading="lazy"
      decoding="async"
      width={TICKER_PICTURE_PX}
      height={TICKER_PICTURE_PX}
      fallback={<span className="sl-ticker__lead">{item.lead}</span>}
    />
  )
}

function TickerItems({ items, round }: { items: TickerItem[]; round: boolean }) {
  return items.map((item, index) => (
    <span key={`${item.label}-${index}`} className="sl-ticker__item">
      <TickerLead item={item} round={round} />
      <b>{item.label}</b> {item.value}
      {item.delta ? (
        <span className={item.tone === 'up' ? 'sl-up' : item.tone === 'dn' ? 'sl-dn' : undefined}>
          {' '}
          {item.delta}
        </span>
      ) : null}
    </span>
  ))
}

/**
 * Horizontal auto-scrolling ticker. Two identical tracks in a marquee wrapper
 * keep the loop seamless (avoids the stutter from duplicated inline items).
 * It holds still under a pointer, and its Pause button stops it for touch and keyboard too
 * (WCAG 2.2.2); under reduced motion it never moves and the button is hidden (landing.css).
 */
export function EmoteTicker({
  variant,
  label,
  icon,
  items,
  pauseLabel = `Pause ${label.toLowerCase()}`,
  playLabel = `Play ${label.toLowerCase()}`,
}: EmoteTickerProps) {
  const [paused, setPaused] = useState(false)
  const [inView, setInView] = useState(true)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1]
      if (entry) setInView(entry.isIntersecting)
    })
    io.observe(el)
    return () => io.disconnect()
  }, [items.length])

  if (items.length === 0) return null
  const round = variant === 'b'

  return (
    <div
      ref={rootRef}
      className={cn('sl-ticker', variant === 'a' ? 'sl-ticker--a' : 'sl-ticker--b')}
      data-paused={paused || !inView ? '' : undefined}
    >
      <span className="sl-ticker__lbl">
        <span className="sl-dot" aria-hidden="true" />
        {icon}
        {label}
      </span>
      {/* Live numbers that change by the minute: kept out of search-result snippets, where they would go stale. */}
      <div className="sl-ticker__marquee" aria-hidden="true" data-nosnippet="">
        <div className="sl-ticker__track">
          <TickerItems items={items} round={round} />
        </div>
        <div className="sl-ticker__track">
          <TickerItems items={items} round={round} />
        </div>
      </div>
      <button
        type="button"
        className="sl-ticker__pause"
        aria-pressed={paused}
        aria-label={paused ? playLabel : pauseLabel}
        onClick={() => setPaused(value => !value)}
      >
        {paused ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />}
      </button>
    </div>
  )
}
