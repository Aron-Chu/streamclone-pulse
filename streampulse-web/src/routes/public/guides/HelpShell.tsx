import { useEffect, useId, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { PublicLayout } from '../../../ui/components/PublicLayout'
import { DocPage, DocRail, type DocRailItem } from '../../../ui/components/DocRail'
import { GUIDES, GUIDES_PATH, type Guide } from './guideList'
import './help-shell.css'

const MENU: readonly { title?: string; links: readonly { to: string; label: string }[] }[] = [
  { links: [{ to: '/help', label: 'Help' }] },
  { title: 'Guides', links: [{ to: GUIDES_PATH, label: 'All guides' }, ...GUIDES.map(({ path, short }) => ({ to: path, label: short }))] },
  { title: 'Developers', links: [{ to: '/docs', label: 'Start here' }, { to: '/docs/api', label: 'API reference' }, { to: '/docs/connector', label: 'AI connector' }] },
  { title: 'Updates', links: [{ to: '/changelog', label: 'Changelog' }, { to: '/status', label: 'Status' }] },
]

/** Every help page as one short menu: beside the text, or behind a bar on a narrow screen. */
function HelpMenu() {
  const { pathname, key } = useLocation()
  const here = pathname.replace(/\/$/, '')
  const [open, setOpen] = useState(false)
  const listId = useId()
  useEffect(() => { setOpen(false) }, [key])
  const current = MENU.flatMap((group) => group.links).find((link) => link.to === here)
  return (
    <nav className="docs__menu" aria-label="Help pages" data-open={open || undefined}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return
        setOpen(false)
        event.currentTarget.querySelector('button')?.focus()
      }}
      onBlur={(event) => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}>
      <button type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
        <span>Help pages</span>{current && here !== '/help' ? <b>{current.label}</b> : null}<ChevronDown aria-hidden="true" />
      </button>
      <div id={listId} className="docs__list">
        {MENU.map((group) => <div key={group.title ?? 'help'}>
          {group.title ? <p>{group.title}</p> : null}
          <ul>{group.links.map((link) => <li key={link.to}><Link to={link.to} aria-current={link.to === here ? 'page' : undefined}>{link.label}</Link></li>)}</ul>
        </div>)}
      </div>
    </nav>
  )
}

/** The help section's one layout: its pages on the left, one column of text, and this page's sections on a wide screen. */
export function HelpShell({ sections = [], testId, children }: { sections?: readonly DocRailItem[]; testId?: string; children: ReactNode }) {
  return (
    <PublicLayout>
      <div className="docs">
        <HelpMenu />
        <DocPage testId={testId} rail={sections.length > 1 ? <DocRail title="On this page" items={sections} /> : null}>{children}</DocPage>
      </div>
    </PublicLayout>
  )
}

/** Guides as plain rows: the title, then what it gets you. */
export function GuideRows({ guides }: { guides: readonly Guide[] }) {
  return <ul className="docs-rows">{guides.map((entry) => <li key={entry.key}><Link to={entry.path}>{entry.title}</Link><span>{entry.blurb}</span></li>)}</ul>
}
