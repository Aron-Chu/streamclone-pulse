import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'

/**
 * The Pill slider (slider board S1, Aron's pick on 30 Nov), for Shade and Intensity: one 32 px bar with
 * the name and the number inside it. A soft violet fill and a slim light edge mark the value, and you
 * drag anywhere on the bar. A real range input lies invisibly over it, so keyboards and screen readers
 * work as before. The edge fades where it would run through the name or the number; the fill alone
 * marks the value there. Styles: hostStyles.ts, `.pulse-pill-range`.
 */
export function PillRange({ className, label, min, max, step, value, disabled, ariaLabel, onChange }: {
  className: string
  label: string
  min: number
  max: number
  step: number
  value: number
  disabled?: boolean
  ariaLabel?: string
  onChange: (value: number) => void
}) {
  const bar = useRef<HTMLLabelElement>(null)
  const moves = useRef(0)
  const share = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0

  // On every value, and whenever the bar or the number changes size (a new width, the font arriving).
  useLayoutEffect(() => {
    const el = bar.current
    const name = el?.querySelector<HTMLElement>('.pulse-pill-range-name')
    const number = el?.querySelector<HTMLElement>('output')
    if (!el || !name || !number) return
    const check = () => {
      const width = el.clientWidth
      if (!width) return
      const x = Math.min(width - 6, Math.max(6, share * width))
      el.toggleAttribute('data-aside', [name, number].some(text => x > text.offsetLeft - 6 && x < text.offsetLeft + text.offsetWidth + 8))
    }
    check()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(check)
    observer.observe(el)
    observer.observe(number)
    return () => observer.disconnect()
  }, [share])

  // A click glides to the value; once the pointer moves the bar follows it with no delay.
  useEffect(() => {
    const up = () => { bar.current?.removeAttribute('data-down'); bar.current?.removeAttribute('data-moving') }
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])

  return (
    <label ref={bar} className={`${className} pulse-pill-range`} style={{ '--pulse-pill': share.toFixed(4) } as CSSProperties} data-disabled={disabled ? '' : undefined}>
      <span className="pulse-pill-range-name">{label}</span>
      <output>{value}%</output>
      {/* The name again in white, shown only where the fill runs under it. */}
      <span className="pulse-pill-range-lit" aria-hidden="true">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onPointerDown={() => {
          // Chrome still sends pointerdown to a disabled range; a greyed bar keeps its resting look.
          if (disabled) return
          moves.current = 0
          bar.current?.setAttribute('data-down', '')
          bar.current?.removeAttribute('data-moving')
        }}
        onKeyDown={() => { bar.current?.removeAttribute('data-down'); bar.current?.removeAttribute('data-moving') }}
        onChange={event => {
          if (bar.current?.hasAttribute('data-down') && ++moves.current > 1) bar.current.setAttribute('data-moving', '')
          onChange(Number(event.target.value))
        }}
      />
    </label>
  )
}
