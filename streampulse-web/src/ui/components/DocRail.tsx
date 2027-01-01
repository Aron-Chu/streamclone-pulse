import { useEffect, useId, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import './doc-layout.css'

export type DocRailItem = { id: string; label: string; items?: ReadonlyArray<DocRailItem> }

/** How far below the window top a section's heading counts as the one being read (the sticky header is 56px). */
const READ_LINE_PX = 120

/**
 * The read line for one heading: never above where a link to it lands. On a narrow screen a link lands
 * lower, below the "On this page" bar (its scroll-margin), and the section it opened on should be the one marked.
 */
function readLine(element: Element): number {
  const margin = Number.parseFloat(window.getComputedStyle(element).scrollMarginTop) || 0
  return Math.max(READ_LINE_PX, margin + 16)
}

/** True once a page that scrolls has been scrolled as far down as it goes. */
function atPageBottom(): boolean {
  const height = document.documentElement.scrollHeight
  return height > window.innerHeight && window.scrollY + window.innerHeight >= height - 2
}

/**
 * The id of the last section whose heading has scrolled past the read line; the first one until then.
 * At the very bottom of the page the last section is marked: its heading may never reach the read line.
 */
function useActiveSection(ids: ReadonlyArray<string>): string | undefined {
  const key = ids.join(' ')
  const [active, setActive] = useState<string | undefined>(ids[0])
  useEffect(() => {
    const list = key.split(' ')
    let frame = 0
    const update = () => {
      frame = 0
      let current = list[0]
      for (const id of list) {
        const element = document.getElementById(id)
        if (element && element.getBoundingClientRect().top <= readLine(element)) current = id
      }
      if (atPageBottom()) current = [...list].reverse().find((id) => document.getElementById(id)) ?? current
      setActive(current)
    }
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('hashchange', schedule)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('hashchange', schedule)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [key])
  return active
}

/**
 * The sections of a docs or legal page (Help, Privacy, Terms; board site-pages-30nov ★A): every section as a
 * link, the one being read marked. Beside the text on a wide screen; under 900px a closed "On this page" bar
 * under the site header opens the whole list. CSS shows one of the two (doc-layout.css).
 */
export function DocRail({ title, items }: { title: string; items: ReadonlyArray<DocRailItem> }) {
  const titleId = useId()
  const active = useActiveSection(items.flatMap((item) => [item.id, ...(item.items ?? []).map((sub) => sub.id)]))
  const link = (item: DocRailItem, on: boolean) => (
    <a href={`#${item.id}`} className={on ? 'is-on' : undefined} aria-current={active === item.id ? 'location' : undefined}>{item.label}</a>
  )
  const list = (
    <ol>
      {items.map((item) => (
        <li key={item.id}>
          {link(item, active === item.id || (item.items ?? []).some((sub) => sub.id === active))}
          {item.items ? <ol>{item.items.map((sub) => <li key={sub.id}>{link(sub, active === sub.id)}</li>)}</ol> : null}
        </li>
      ))}
    </ol>
  )
  return (
    <nav className="doc__rail" aria-labelledby={titleId}>
      <p id={titleId}>{title}</p>
      {list}
      {/* The open list lies over the page, so it closes once a link in it is picked, on Escape, and when the
          keyboard moves past it. */}
      <details
        className="doc__toc"
        onClick={(event) => { if ((event.target as Element).closest('a')) event.currentTarget.open = false }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !event.currentTarget.open) return
          event.currentTarget.open = false
          event.currentTarget.querySelector('summary')?.focus()
        }}
        onBlur={(event) => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
        }}
      >
        <summary>On this page<ChevronDown aria-hidden="true" /></summary>
        {list}
      </details>
    </nav>
  )
}

/** The page: the rail, then one readable column. */
export function DocPage({ rail, children, testId }: { rail: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div className="doc" data-testid={testId}>
      {rail}
      <div className="doc__main">{children}</div>
    </div>
  )
}
