import type { ReactNode } from 'react'
import { GuideRows, HelpShell } from './HelpShell'
import { guide, type GuideKey } from './guideList'

export type GuideSection = { id: string; title: string; body: ReactNode }

/** Where to click on Twitch, as one path. */
export function ClickPath({ steps }: { steps: readonly string[] }) {
  return <code className="docs-path">{steps.join(' > ')}</code>
}

/** One guide: the answer first, then short sections, what to read next, and where the facts come from. */
export function GuideArticle({ of, answer, sections, updated, sources, next }: {
  of: GuideKey
  answer: ReactNode
  sections: readonly GuideSection[]
  /** The day the steps were last checked against Twitch's own help pages. */
  updated: { iso: string; label: string }
  sources: ReactNode
  next: readonly GuideKey[]
}) {
  return (
    <HelpShell testId="guide-page" sections={sections.map(({ id, title }) => ({ id, label: title }))}>
      <article>
        <h1>{guide(of).title}</h1>
        <p className="doc__lede">{answer}</p>
        {sections.map(({ id, title, body }) => <section key={id} aria-labelledby={id}><h2 id={id}>{title}</h2>{body}</section>)}
        <section aria-labelledby="next"><h2 id="next">Next</h2><GuideRows guides={next.map(guide)} /></section>
        <p className="doc__meta">Checked <time dateTime={updated.iso}>{updated.label}</time> against {sources}.</p>
      </article>
    </HelpShell>
  )
}
