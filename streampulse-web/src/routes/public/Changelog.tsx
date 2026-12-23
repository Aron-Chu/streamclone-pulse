import { Link } from 'react-router-dom'
import { SITE_LOCALES } from '../../lib/siteLocales'
import { PublicLayout } from '../../ui/components/PublicLayout'
// The extension's own release notes: its "Release details" links open this page,
// so both surfaces read the one file instead of keeping a second copy in step.
import releaseNotes from '../../../../src/shared/release-notes.json'
import './changelog.css'

interface ReleaseNote {
  version: string
  status: string
  releasedAt: string | null
  title: string
  summary: string
  preview?: string[]
  new?: string[]
  changed?: string[]
  improved?: string[]
  fixed?: string[]
  knownIssues?: string[]
}

const NOTES = releaseNotes as { currentVersion: string; releases: ReleaseNote[] }

// Only released versions are shown, so the page starts with the latest release.
// An unreleased entry (the version in development) gets no placeholder section:
// its notes can still change before it ships.
const RELEASED: ReadonlyArray<ReleaseNote> = NOTES.releases.filter((release) => release.status === 'released')
const LATEST: ReleaseNote | null = RELEASED[0] ?? null
// The latest release's known limitations are still true, so they show once, above
// every release, instead of under each one that repeated them.
const STILL_TRUE: ReadonlyArray<string> = LATEST?.knownIssues ?? []

// Same headings, in the same order, as the extension's changelog card; every group
// is open (board site-pages-30nov, Changelog ★A, 30 Nov).
const CATEGORIES = [
  ['new', 'New'],
  ['changed', 'Changed'],
  ['improved', 'Improved'],
  ['fixed', 'Fixed'],
] as const

function releaseDate(value: string | null): string | null {
  if (!value) return null
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return null
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(date)
}

export default function Changelog() {
  return (
    <PublicLayout>
      <div className="changelog-page" data-testid="changelog-page">
        <header>
          <h1>Changelog</h1>
          <p className="changelog-page__languages">
            The home page and both Twitch guides are also available in{' '}
            {SITE_LOCALES.map(({ code, prefix, name }, index) => (
              <span key={code}>{index > 0 && ' · '}<Link to={prefix} lang={code} hrefLang={code}>{name}</Link></span>
            ))}
          </p>
          <p className="changelog-page__lede">What changed in each version of the StreamPulse extension.</p>
        </header>

        {RELEASED.length === 0 ? <p className="changelog-page__empty">No version has been released yet.</p> : null}

        {LATEST && STILL_TRUE.length > 0 ? (
          <section className="changelog-still" aria-labelledby="still-true-title" data-testid="changelog-still-true">
            <h2 id="still-true-title">Still true in v{LATEST.version}</h2>
            <ul>{STILL_TRUE.map((item, index) => <li key={index}>{item}</li>)}</ul>
          </section>
        ) : null}

        {RELEASED.map((release) => {
          const date = releaseDate(release.releasedAt)
          const titleId = `v${release.version}-title`
          const latest = release === LATEST
          // What the top box already says is not said again under an older release; its own limitations stay.
          const known = latest ? [] : (release.knownIssues ?? []).filter((item) => !STILL_TRUE.includes(item))
          return (
            <article key={release.version} id={`v${release.version}`} aria-labelledby={titleId} className="changelog-release">
              <p className="changelog-release__when">
                <span className="changelog-release__version">v{release.version}</span>
                {date ? <time dateTime={release.releasedAt ?? undefined}>{date}</time> : <span>Released</span>}
                {latest ? <span className="changelog-release__latest">Latest</span> : null}
              </p>
              <div className="changelog-release__body">
                <h2 id={titleId}>{release.title}</h2>
                <p className="changelog-release__summary">{release.summary}</p>
                {CATEGORIES.map(([key, label]) => {
                  const items = release[key] ?? []
                  return items.length > 0 ? (
                    <div key={key} data-category={key} className={`changelog-group changelog-group--${key}`}>
                      <h3>{label}</h3>
                      <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
                    </div>
                  ) : null
                })}
                {known.length > 0 ? (
                  <details data-category="knownIssues" className="changelog-known">
                    <summary>Known limitations at release ({known.length})</summary>
                    <ul>{known.map((item, index) => <li key={index}>{item}</li>)}</ul>
                  </details>
                ) : null}
              </div>
            </article>
          )
        })}

        <section id="help" aria-labelledby="help-title" className="changelog-help">
          <h2 id="help-title">Need help?</h2>
          <p>
            See <Link to="/help">Help</Link> to install StreamPulse, fix a
            problem or ask us.
          </p>
        </section>
      </div>
    </PublicLayout>
  )
}
