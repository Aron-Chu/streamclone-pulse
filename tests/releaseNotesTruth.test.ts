import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import releaseNotes from '../src/shared/release-notes.json'
import { evaluateReleaseNotesGate } from '../scripts/lib/release-notes-gate.mjs'
import { selectExtensionReleasePreview } from '../scripts/release-preview.ts'
import { releaseLifecycleLabel, visibleReleases } from '../src/ui/ChangelogCard.tsx'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import { ChangelogCard, WhatsNewCard } from '../src/ui/ChangelogCard.tsx'

/**
 * Release review 2026-10-09 (A-4): the 0.2.6 notes describe what ships, the store packager accepts them, and the changelog labels say
 * which versions the Chrome Web Store published.
 */
type Entry = { version: string; status: string; releasedAt: string | null; title: string; summary: string; preview?: string[]; new?: string[]; changed?: string[]; improved?: string[]; fixed?: string[]; knownIssues?: string[] }
const allNotes = releaseNotes
const releases = releaseNotes.releases as Entry[]
const entry = (version: string) => releases.find(release => release.version === version)!
const text = (release: Entry) => [release.title, release.summary, ...(release.preview ?? []), ...(release.new ?? []), ...(release.changed ?? []), ...(release.improved ?? []), ...(release.fixed ?? []), ...(release.knownIssues ?? [])].join('\n')

describe('0.2.6 release notes', () => {
  it('are released on the submission date and pass the store packaging gate', () => {
    expect(entry('0.2.6')).toMatchObject({ status: 'released', releasedAt: '2026-10-27' })
    const historicalNotes = { ...releaseNotes, currentVersion: '0.2.6' }
    const gate = evaluateReleaseNotesGate({ notes: historicalNotes, version: '0.2.6', storeTarget: true })
    expect(gate.failures).toEqual([])
    expect(gate.publishable).toBe(true)
  })

  it('describe what 0.2.6 shows: pictures of missed moments, Stream Recap, and no Catch me up block', () => {
    const notes = entry('0.2.6')
    expect(notes.new).toContain("Stream Recap: a past stream's summary, its chart, and its Top moments like on live.")
    expect(notes.new![0]).toContain("even for moments you missed, using the stream's Twitch VOD. Pictures are never uploaded.")
    expect(notes.new).toContain('Moment cards have a Bookmark button, and a saved moment keeps its picture in this browser.')
    expect(text(notes)).not.toMatch(/Catch me up|stay in the tab|needs a tab reload|sign-ups/i)
  })

  it('say where saves live the way My Moments does, with no account-linking aside', () => {
    expect(entry('0.2.6').knownIssues).toContain('Bookmarks, notes and watched history stay in the browser where you saved them.')
    // My Moments says accounts are coming; the notes must not offer linking one now.
    expect(text(entry('0.2.6'))).not.toMatch(/link an account/i)
    expect(entry('0.2.6').new).toContain('Bookmarks work without an account and stay in this browser.')
  })

  it('word the VOD limitation as "moments you missed", the way the rest of the notes do', () => {
    expect(entry('0.2.6').knownIssues).toContain('Moments you missed get a picture only if the stream has a Twitch VOD.')
    expect(text(entry('0.2.6'))).not.toMatch(/a tab didn't play/i)
  })

  it('describe no sign-in, device code or account flow this build does not have', () => {
    const notes = text(entry('0.2.6'))
    for (const gone of [/device code/i, /website sign-in/i, /installation account/i, /credential/i, /recovery/i, /approve this extension/i, /fixed (place|card)/i, /thirty minutes/i, /Become a Supporter opens/i]) {
      expect(notes, String(gone)).not.toMatch(gone)
    }
    expect(entry('0.2.6').knownIssues).toContain("Accounts aren't open yet and Supporter isn't on sale yet. Accounts are coming with Continue with Twitch.")
  })

  it('describe the Supporter preview without claiming a free perk changed for store users', () => {
    const notes = entry('0.2.6')
    // Changed is for what moved under store users; no perk moved, so no Supporter line goes there.
    expect((notes.changed ?? []).join('\n')).not.toMatch(/Supporter|perk|emote rain|backdrop|paint|crest/i)
    expect(notes.summary).toContain('The 7TV header backdrop is a Supporter perk')
    expect(notes.preview).toContain('The 7TV header backdrop is a Supporter perk; Supporter is not on sale yet.')
    expect(text(notes)).not.toMatch(/moved from free|moved to Supporter|backdrop is now|backdrop you chose/i)
  })

  it('lead with the short 0.2.6 notes: title, summary and three highlights (2026-10-20 release copy, updated for 0.2.6 2026-10-27)', () => {
    // UP-1, owner decision 2026-10-13: emote rain stays a Supporter perk; store users never had it free.
    const notes = entry('0.2.6')
    expect(notes.title).toBe('Whole-stream charts and moment pictures')
    expect(notes.summary).toBe("Charts cover the whole stream, Top Moments shows pictures, even of moments you missed, and Stream Recap sums up a past stream. The 7TV header backdrop is a Supporter perk; accounts aren't open and Supporter isn't on sale yet.")
    expect(notes.preview).toEqual(['Charts cover the whole stream.', 'Top Moments shows a picture of what happened, even on past streams.', 'The 7TV header backdrop is a Supporter perk; Supporter is not on sale yet.'])
    expect(notes.fixed).toEqual(expect.arrayContaining([
      'Offline channels show as offline, not as live or "Not tracked".',
      'Watched moments on replays are remembered again.',
    ]))
  })

  it('name no Edge or Firefox store before its listing exists', () => {
    // M7, 2026-10-20: neither listing exists when the notes are frozen, and the
    // same notes ship inside the Edge and Firefox packages.
    expect(text(entry('0.2.6'))).not.toMatch(/Edge|Firefox/)
  })

  it('name no Help & Feedback section and promise no open private form', () => {
    const notes = text(entry('0.2.6'))
    expect(notes).not.toMatch(/Help & Feedback/)
    expect(notes).not.toMatch(/private feedback|only the (StreamPulse )?team reads/i)
    expect(entry('0.2.6').new).toContain('Join the Discord and Send feedback from quick settings and settings.')
  })

  it('name the Supporter perks from the one perk list', async () => {
    const perks = (await import('../src/shared/supporter-perks.json')).default
    const supporterLine = entry('0.2.6').new!.find(line => line.startsWith('A Supporter preview'))!
    // 0.2.6 shipped this line when the backdrop perk was called "Emote rain"; shipped history is not rewritten.
    const shippedName: Record<string, string> = { Backdrop: 'Emote rain' }
    for (const name of perks.names) expect(supporterLine.toLowerCase()).toContain((shippedName[name] ?? name).toLowerCase())
  })

  it('keep the release preview no larger than it was when numbered 0.2.2, for the content-script budget', () => {
    const preview = selectExtensionReleasePreview(releaseNotes)
    expect([preview.title, ...preview.bullets].join('').length).toBeLessThanOrEqual(271)
  })
})

describe('changelog labels', () => {
  it('marks 0.2.1, the version on the Chrome Web Store since Aug 31, released', () => {
    expect(entry('0.2.1')).toMatchObject({ status: 'released', releasedAt: '2026-08-31' })
  })

  it('says Installed or Not published, and nothing on an ordinary released build', () => {
    expect(releaseLifecycleLabel({ status: 'released' }, true)).toBe('Installed')
    // Every published build would carry the same green "Released" as Installed; it says nothing.
    expect(releaseLifecycleLabel({ status: 'released' }, false)).toBeNull()
    expect(releaseLifecycleLabel({ status: 'unreleased' }, false)).toBe('Not published')
    expect(releaseLifecycleLabel({ status: 'unreleased' }, true)).toBe('Installed')
    // Only the next version, until its owner dates it, and the original private preview are unpublished.
    expect(releases.filter(release => release.status !== 'released').map(release => release.version)).toEqual(['0.1.0'])
  })

  it('hides other unpublished builds in store builds, but never the one installed', () => {
    const list = [
      { version: '0.3.0', status: 'unreleased' as const },
      { version: '0.2.8', status: 'released' as const },
      { version: '0.1.0', status: 'unreleased' as const },
    ]
    expect(visibleReleases(list, '0.2.8', true).map(release => release.version)).toEqual(['0.2.8'])
    expect(visibleReleases(list, '0.3.0', true).map(release => release.version)).toEqual(['0.3.0', '0.2.8'])
    // Development builds keep the whole history.
    expect(visibleReleases(list, '0.2.8', false).map(release => release.version)).toEqual(['0.3.0', '0.2.8', '0.1.0'])
  })
})

describe('0.2.7 release notes', () => {
  it('are released, dated no later than today, and pass the store packaging gate', () => {
    expect(entry('0.2.7')).toMatchObject({ status: 'released', releasedAt: '2026-11-15' })
    expect(entry('0.2.7').releasedAt! <= new Date().toISOString().slice(0, 10)).toBe(true)
    const gate = evaluateReleaseNotesGate({ notes: { ...releaseNotes, currentVersion: '0.2.7' }, version: '0.2.7', storeTarget: true })
    expect(gate.uploadable).toBe(true)
    expect(gate.publishable).toBe(true)
    expect(gate.failures).toEqual([])
  })

  it('does not say Supporter sales are open', () => {
    expect(entry('0.2.7').knownIssues).toContain("Supporter isn't on sale yet, and Sign in with Twitch is not available in this release.")
  })
})

describe('0.2.8 Firefox release notes', () => {
  it('passes packaging with the desktop-only correction and retains 0.2.7 history', () => {
    expect(entry('0.2.8')).toMatchObject({ status: 'released', releasedAt: '2026-11-16' })
    expect(entry('0.2.8').summary).toContain('Firefox 140 ESR')
    expect(entry('0.2.8').summary).toContain('Firefox for Android remains unsupported')
    expect(evaluateReleaseNotesGate({ notes: { ...releaseNotes, currentVersion: '0.2.8' }, version: '0.2.8', storeTarget: true }).failures).toEqual([])
    expect(entry('0.2.7').title).toBe('Clearer moments and smoother replay charts')
  })

  it('renders the installed candidate and preserves the published history', () => {
    const rendered = renderToStaticMarkup(createElement(ChangelogCard, { variant: 'history', startCollapsed: true }))
    const document = new JSDOM(rendered).window.document
    expect([...document.querySelectorAll('.pulse-changelog-release .pulse-changelog-version')].map(node => node.textContent))
      .toEqual(['v0.3.4', 'v0.3.3', 'v0.3.2', 'v0.3.1', 'v0.3.0', 'v0.2.8', 'v0.2.7', 'v0.2.6', 'v0.2.1', 'v0.1.1', 'v0.1.0'])
    expect(document.querySelector('.pulse-changelog-lifecycle')?.textContent).toBe('Installed')
    const whatsNew = renderToStaticMarkup(createElement(WhatsNewCard, { onSeeAll: () => {} }))
    expect(new JSDOM(whatsNew).window.document.querySelector('[data-whatsnew] .pulse-changelog-version')).toBeNull()
    expect(document.querySelectorAll('.pulse-changelog-lifecycle')).toHaveLength(2)
    expect(rendered).not.toContain('>Released<')
  })
})

describe('0.3.4 release notes', () => {
  it('matches every browser target and root package, including the locked workspace root', () => {
    const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
    expect(releaseNotes.currentVersion).toBe('0.3.4')
    for (const path of ['manifest.json', 'manifests/cws.json', 'manifests/edge.json', 'manifests/firefox.json', 'manifests/development.json', 'package.json', 'package-lock.json']) {
      expect(read(path).version, path).toBe(releaseNotes.currentVersion)
    }
    expect(read('package-lock.json').packages[''].version).toBe(releaseNotes.currentVersion)
  })

  it('are dated no later than today and pass the store gate, which still refuses a half-dated entry', () => {
    const version = releaseNotes.currentVersion
    expect(entry(version).status).toBe('released')
    expect(entry(version).releasedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(entry(version).releasedAt! <= new Date().toISOString().slice(0, 10)).toBe(true)
    expect(evaluateReleaseNotesGate({ notes: releaseNotes, version, storeTarget: true }))
      .toMatchObject({ failures: [], uploadable: true, publishable: true })
    for (const change of [{ status: 'unreleased', releasedAt: null }, { status: 'unreleased' }, { releasedAt: null }]) {
      const half = { ...releaseNotes, releases: releases.map(r => r.version === version ? { ...r, ...change } : r) }
      const store = evaluateReleaseNotesGate({ notes: half, version, storeTarget: true })
      expect(store, JSON.stringify(change)).toMatchObject({ uploadable: false, publishable: false })
      expect(store.failures.length).toBeGreaterThan(0)
    }
  })

  it('says only what a store build shows: no Following, no sign-in, nothing on sale', () => {
    const notes = text(entry('0.3.4'))
    expect(notes).not.toMatch(/follow|sign[- ]in|sign out|account|buy|14-day trial/i)
    expect(entry('0.3.4').knownIssues).toContain("Supporter isn't on sale yet.")
    expect(notes).toContain('no longer stop after 14 days')
    expect(notes).not.toContain('\u2014')
  })
})

describe('0.3.3 release notes', () => {
  it('accepts the dated release and still rejects an undated draft', () => {
    const version = '0.3.3'
    const releaseNotes = { ...allNotes, currentVersion: version }
    expect(entry('0.3.2')).toMatchObject({ status: 'released', releasedAt: '2026-12-21' })
    expect(entry(version)).toMatchObject({ status: 'released', releasedAt: '2026-12-23' })
    expect(entry('0.3.1')).toMatchObject({ status: 'released', releasedAt: '2026-12-16' })
    expect(entry('0.3.1').new!.join(' ')).toContain('14 days')
    expect(selectExtensionReleasePreview(releaseNotes).version).toBe(version)
    expect(evaluateReleaseNotesGate({ notes: releaseNotes, version, storeTarget: false }).failures).toEqual([])
    expect(evaluateReleaseNotesGate({ notes: releaseNotes, version, storeTarget: true }))
      .toMatchObject({ failures: [], uploadable: true, publishable: true })
    const draft = { ...releaseNotes, releases: releases.map(r => r.version === version
      ? { ...r, status: 'unreleased' as const, releasedAt: null } : r) }
    const store = evaluateReleaseNotesGate({ notes: draft, version, storeTarget: true })
    expect(store.failures.length).toBeGreaterThan(0)
    expect(store.uploadable).toBe(false)
    expect(store.publishable).toBe(false)
    expect(visibleReleases(releases, version, true).map(release => release.version)).toEqual([
      '0.3.4', '0.3.3', '0.3.2', '0.3.1', '0.3.0', '0.2.8', '0.2.7', '0.2.6', '0.2.1', '0.1.1',
    ])
  })
})

describe('0.3.0 release notes', () => {
  it('was released on the tag day and passes its historical store packaging gate', () => {
    // releasedAt is the UTC day the v0.3.0 tag is signed; the signing script refuses any other day.
    expect(entry('0.3.0')).toMatchObject({ status: 'released', releasedAt: '2026-12-06' })
    const store = evaluateReleaseNotesGate({ notes: { ...releaseNotes, currentVersion: '0.3.0' }, version: '0.3.0', storeTarget: true })
    expect(store.uploadable).toBe(true)
    expect(store.publishable).toBe(true)
    expect(store.failures).toEqual([])
  })

  it('keeps the shipped history as it was', () => {
    expect(releases.map(release => release.version)).toEqual(['0.3.4', '0.3.3', '0.3.2', '0.3.1', '0.3.0', '0.2.8', '0.2.7', '0.2.6', '0.2.1', '0.1.1', '0.1.0'])
    expect(entry('0.2.8').title).toBe('Firefox desktop compatibility')
  })

  it('does not say Supporter is on sale or that sign-in is open', () => {
    const notes = entry('0.3.0')
    expect(notes.knownIssues).toContain("Supporter isn't on sale yet, and Sign in with Twitch is not available in this release.")
    expect(notes.summary).toContain("Supporter isn't on sale yet.")
    expect(text(notes)).not.toMatch(/\$|per month|subscribe|buy now|free trial/i)
    // The notes ship inside every store package: no store is named.
    expect(text(notes)).not.toMatch(/Edge|Firefox|Chrome Web Store/)
  })

  it('keeps 0.3.0\'s count of the top widgets as it shipped', () => {
    // 0.3.0 shipped the emote tube and 17 widgets (18 to choose from). Its notes are frozen as shipped. The later ★T1 cut
    // (8 Dec: nine choices, with Chant now a line and Also in this game a tab) lowered the code's count, so the notes no
    // longer match src/shared/topSlotContract.ts, on purpose: a released entry is not rewritten to follow the code.
    const notes = text(entry('0.3.0'))
    expect(notes).toContain('one of 17 widgets')
    expect(notes).toContain('18 to choose from')
  })
})
