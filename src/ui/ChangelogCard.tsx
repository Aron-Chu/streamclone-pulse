import { ButtonIcon } from './ButtonIcon.tsx'
import { useId, useState } from 'react'
import { allReleases, CURRENT_RELEASE, installedExtensionVersion, type ReleaseEntry } from '../shared/releaseManifest.ts'
import { SITE_ORIGIN } from '../shared/siteUrls.ts'

type ChangelogCardProps =
  | { variant: 'preview'; limit?: number; maxHighlights?: number }
  /** `startCollapsed`: every release starts folded (the settings page leads with the What's new card). */
  | { variant: 'history'; startCollapsed?: boolean }

const CATEGORY_LABELS = {
  new: 'New',
  changed: 'Changed',
  improved: 'Improved',
  fixed: 'Fixed',
  knownIssues: 'Known limitations',
} as const

/** A release's preview lines, else its first notes: the What's new card's and the Settings window's list. */
export function releaseHighlights(entry: ReleaseEntry, limit: number): string[] {
  const source = (entry.preview ?? []).filter(Boolean)
  if (source.length > 0) return source.slice(0, limit)
  return [
    ...(entry.new ?? []),
    ...(entry.changed ?? []),
    ...(entry.improved ?? []),
    ...(entry.fixed ?? []),
    ...(entry.knownIssues ?? []),
  ].filter(Boolean).slice(0, limit)
}

function releaseDate(value: string | null): string | null {
  if (!value) return null
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return value
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

function releaseLink(value: string | undefined): string | undefined {
  if (!value) return undefined
  if (value.startsWith('/')) return `${SITE_ORIGIN}${value}`
  return value.startsWith(`${SITE_ORIGIN}/`) ? value : undefined
}

/**
 * The badge a release row carries, if any. The installed build always says so,
 * published or not; a published version needs no badge; one that never was
 * (an internal preview, or the next version before it ships) says so.
 */
export function releaseLifecycleLabel(entry: Pick<ReleaseEntry, 'status'>, isInstalled: boolean): string | null {
  return isInstalled ? 'Installed' : entry.status === 'released' ? null : 'Not published'
}

/** Store builds list what was published, plus whatever build is installed. */
export function visibleReleases<T extends Pick<ReleaseEntry, 'status' | 'version'>>(
  releases: ReadonlyArray<T>,
  installed: string,
  storeBuild: boolean,
): ReadonlyArray<T> {
  return storeBuild ? releases.filter(entry => entry.status === 'released' || entry.version === installed) : releases
}

const STORE_BUILD = typeof __EXTENSION_STORE_BUILD__ !== 'undefined' && __EXTENSION_STORE_BUILD__

function ReleaseHeading({ entry, isInstalled }: { entry: ReleaseEntry; isInstalled: boolean }) {
  const lifecycle = releaseLifecycleLabel(entry, isInstalled)
  const date = releaseDate(entry.releasedAt)
  return (
    <>
      <span className="pulse-changelog-badges">
        <span className="pulse-changelog-version">v{entry.version}</span>
        {lifecycle ? <span className="pulse-changelog-lifecycle" data-release-status={entry.status}>{lifecycle}</span> : null}
      </span>
      <span className="pulse-changelog-heading-copy">
        <span className="pulse-changelog-title">{entry.title}</span>
        {date ? <time dateTime={entry.releasedAt ?? undefined}>{date}</time> : null}
      </span>
      <span className="pulse-changelog-chevron" aria-hidden="true">›</span>
    </>
  )
}

function PreviewBody({ entry, maxHighlights }: { entry: ReleaseEntry; maxHighlights: number }) {
  const highlights = releaseHighlights(entry, maxHighlights)
  return (
    <div className="pulse-changelog-body">
      {entry.summary ? <p className="pulse-changelog-summary-copy">{entry.summary}</p> : null}
      <ul className="pulse-changelog-list">
        {highlights.map((item, index) => <li key={index} data-changelog-preview-bullet="true">{item}</li>)}
      </ul>
    </div>
  )
}

function HistoryBody({ entry }: { entry: ReleaseEntry }) {
  const categories = (Object.keys(CATEGORY_LABELS) as Array<keyof typeof CATEGORY_LABELS>)
    .map(key => ({ key, label: CATEGORY_LABELS[key], items: entry[key] ?? [] }))
    .filter(category => category.items.length > 0)
  // Release details only for a published version, at its own entry on the site's changelog (#v0.2.1).
  const details = entry.status === 'released' ? releaseLink(entry.links?.details) : undefined
  const support = releaseLink(entry.links?.support)

  return (
    <div className="pulse-changelog-body">
      {entry.summary ? <p className="pulse-changelog-summary-copy">{entry.summary}</p> : null}
      {categories.map(category => (
        // New, Improved and Fixed fold to a count; what changed under you and
        // what is not there yet stay open.
        <details
          key={category.key}
          className="pulse-changelog-category"
          data-release-category={category.key}
          open={category.key === 'changed' || category.key === 'knownIssues'}
        >
          <summary>
            <h3>{category.label}</h3>
            <span className="pulse-changelog-count">{category.items.length}</span>
            <span className="pulse-changelog-group-chevron" aria-hidden="true">›</span>
          </summary>
          <ul className="pulse-changelog-list">
            {category.items.map((item, index) => <li key={index}>{item}</li>)}
          </ul>
        </details>
      ))}
      {details || support ? (
        <div className="pulse-changelog-links">
          {details ? <a className="pulse-quiet-btn" href={`${details}#v${entry.version}`} target="_blank" rel="noopener noreferrer">Release details<ButtonIcon to="away" /></a> : null}
          {support ? <a className="pulse-quiet-btn" href={support} target="_blank" rel="noopener noreferrer">Support<ButtonIcon to="away" /></a> : null}
        </div>
      ) : null}
    </div>
  )
}

function ChangelogEntry({
  entry,
  isInstalled,
  initiallyOpen,
  variant,
  maxHighlights,
}: {
  entry: ReleaseEntry
  isInstalled: boolean
  initiallyOpen: boolean
  variant: 'preview' | 'history'
  maxHighlights: number
}) {
  const [open, setOpen] = useState(initiallyOpen)
  const contentId = useId()
  return (
    <article
      className="pulse-changelog-release"
      data-changelog-open={open}
      data-changelog-preview={variant === 'preview' ? 'true' : undefined}
    >
      <button
        type="button"
        className="pulse-changelog-toggle"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen(current => !current)}
      >
        <ReleaseHeading entry={entry} isInstalled={isInstalled} />
      </button>
      <div
        id={contentId}
        className="pulse-changelog-reveal"
        aria-hidden={!open}
      >
        <div className="pulse-changelog-reveal-clip">
          {variant === 'history'
            ? <HistoryBody entry={entry} />
            : <PreviewBody entry={entry} maxHighlights={maxHighlights} />}
        </div>
      </div>
    </article>
  )
}

export function ChangelogCard(props: ChangelogCardProps) {
  const installed = installedExtensionVersion()
  const limit = props.variant === 'preview' ? Math.max(0, props.limit ?? 1) : undefined
  const listed = visibleReleases(allReleases(), installed, STORE_BUILD)
  const releases = typeof limit === 'number' ? listed.slice(0, limit) : listed
  const maxHighlights = props.variant === 'preview' ? Math.max(0, props.maxHighlights ?? 3) : 0
  if (releases.length === 0) return null

  return (
    <div className="pulse-changelog" data-changelog-variant={props.variant}>
      {releases.map((entry, index) => (
        <ChangelogEntry
          key={entry.version}
          entry={entry}
          isInstalled={entry.version === installed}
          initiallyOpen={!(props.variant === 'history' && props.startCollapsed) && (entry.version === installed || (index === 0 && !releases.some(item => item.version === installed)))}
          variant={props.variant}
          maxHighlights={maxHighlights}
        />
      ))}
    </div>
  )
}

/**
 * The settings page's What's new: the current version's title and its three
 * highlights on one screen, above the folded release list. See all changes
 * opens this version's full notes.
 */
export function WhatsNewCard({ onSeeAll }: { onSeeAll: () => void }) {
  const titleId = useId()
  const entry = CURRENT_RELEASE
  if (!entry) return null
  return (
    <article className="pulse-whatsnew" data-whatsnew="true" aria-labelledby={titleId}>
      {/* No label over the heading; the version shows once on this page, in the installed-version card. */}
      <h3 id={titleId} className="pulse-whatsnew-title">{entry.title}</h3>
      <ul className="pulse-changelog-list">
        {releaseHighlights(entry, 3).map((item, index) => <li key={index}>{item}</li>)}
      </ul>
      <button type="button" className="pulse-whatsnew-all" data-changelog-see-all="true" onClick={onSeeAll}>
        See all changes ↓
      </button>
    </article>
  )
}
