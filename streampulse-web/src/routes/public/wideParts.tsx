/** The pieces the wide pages share (an emote, the emote list, Kick): the path back, the find box and bars you can read one at a time. */
import { useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { InstallCta } from '../../ui/components/InstallCta'
import './wide-page.css'

export const Crumbs = ({ links, here }: { links: [string, string][]; here: string }) =>
  <nav className="wp-crumb" aria-label="Breadcrumb">{links.map(([href, label]) => <span key={href}><a href={href}>{label}</a><i aria-hidden="true">/</i></span>)}<span aria-current="page">{here}</span></nav>

export function FindBox({ label, value, onChange, inputRef }: { label: string; value: string; onChange: (value: string) => void; inputRef?: RefObject<HTMLInputElement> }) {
  return <label className="wp-find">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
    <input ref={inputRef} type="search" value={value} placeholder={label} aria-label={label} autoComplete="off" spellCheck={false} onChange={(event) => onChange(event.target.value)} />
  </label>
}

/** `value` null is a gap: the count is missing or incomplete, which is not the same as zero. */
export type Bar = { value: number | null; when: string }
/**
 * Bars over time with one line of words above them. Point at a bar, or use the arrow keys, and the line reads that bar;
 * otherwise it says `idle`. `say` puts a bar in words (its number, then the rest), for the line and for screen readers alike.
 */
export function Bars({ bars, label, idle, say, axis, className = '' }: { bars: Bar[]; label: string; idle: ReactNode; say: (bar: Bar) => [string, string]; axis: string[]; className?: string }) {
  const [at, setAt] = useState<number | null>(null)
  const highest = Math.max(0, ...bars.map((bar) => bar.value ?? 0))
  const top = bars.findIndex((bar) => bar.value === highest)
  const shown = at ?? Math.max(0, top)
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width > 0) setAt(Math.min(bars.length - 1, Math.max(0, Math.floor((event.clientX - box.left) / box.width * bars.length))))
  }
  const key = (event: KeyboardEvent) => {
    const next = { ArrowLeft: shown - 1, ArrowDown: shown - 1, ArrowRight: shown + 1, ArrowUp: shown + 1, Home: 0, End: bars.length - 1, PageUp: shown + 7, PageDown: shown - 7 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    setAt(Math.min(bars.length - 1, Math.max(0, next)))
  }
  return <>
    <p className="wp-read">{at === null ? idle : <><b>{say(bars[at]!)[0]}</b> {say(bars[at]!)[1]}</>}</p>
    <div className={`wp-bars ${className}`} role="slider" tabIndex={0} aria-label={label} aria-valuemin={1} aria-valuemax={bars.length} aria-valuenow={shown + 1} aria-valuetext={say(bars[shown]!).join(' ')}
      onPointerDown={point} onPointerMove={point} onPointerLeave={(event) => { if (event.pointerType === 'mouse') setAt(null) }} onBlur={() => setAt(null)} onKeyDown={key}>
      {bars.map((bar, index) => <span key={index} className={`${bar.value === null ? 'is-gap' : ''}${index === top ? ' is-top' : ''}${index === at ? ' is-at' : ''}`}><i style={bar.value === null ? undefined : { height: `${highest ? Math.max(1, bar.value / highest * 100).toFixed(1) : 0}%` }} /></span>)}
    </div>
    <div className="wp-axis" aria-hidden="true">{axis.map((word, index) => <span key={index}>{word}</span>)}</div>
  </>
}

/** A few days at a glance, beside the number that says it. A null day has no full count. */
export function MiniBars({ values }: { values: (number | null)[] }) {
  const highest = Math.max(0, ...values.map((value) => value ?? 0))
  return <span className="wp-bars wp-mini" aria-hidden="true">{values.map((value, index) => <span key={index} className={value === null ? 'is-gap' : value === highest ? 'is-top' : ''}><i style={value === null ? undefined : { height: `${highest ? Math.max(4, value / highest * 100).toFixed(0) : 4}%` }} /></span>)}</span>
}

/** A share as a bar. Its number always stands beside it in words. */
export const Share = ({ of }: { of: number }) => <span className="wp-share" aria-hidden="true"><i style={{ width: `${Math.max(1, of * 100).toFixed(1)}%` }} /></span>

export const ExtensionBar = ({ title, children, cta }: { title: string; children: ReactNode; cta: string }) =>
  <section className="wp-box wp-ext"><div><h2>{title}</h2><p>{children}</p></div><InstallCta className="wp-install" label="short" data-cta={cta} /></section>
