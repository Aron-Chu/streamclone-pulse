import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { BrandMark, CHORUS_CENTER, CHORUS_SIDES } from '../src/ui/components/BrandMark'
import { PublicLayout } from '../src/ui/components/PublicLayout'
import { SiteHeader } from '../src/ui/components/SiteHeader'

// The old Peak line. Nothing the site draws may carry it any more.
const PEAK_FRAGMENT = 'L28.5 20 L32 5 L35.5 20'

// What scripts/og/render-icons.mjs and render-og-default.mjs wrote while the mark was Peak.
const PEAK_RENDERS: Record<string, string> = {
  'favicon.ico': '4899adc2ceebd687a302b4b2b37b645a75c05afd6f4602edf993bfc519b131ed',
  'apple-touch-icon.png': 'a1a1bb0275cb28a3f1880fe0393d5b1515bfd48eb355aa7335a76f4b0a406e31',
  'og-default.png': 'fff096ccbb607d5f9d155a1743c19f5f0f395e6fc4fa02c96ab00867401d0820',
}

function renderInRouter(node: React.ReactNode) {
  return render(<MemoryRouter>{node}</MemoryRouter>)
}

function readSite(path: string) {
  return readFileSync(resolve(process.cwd(), path), 'utf8')
}

describe('StreamPulse Chorus branding', () => {
  it('draws Chorus: teal sides and a lime centre on the dark tile', () => {
    const { container } = render(<BrandMark title="StreamPulse logo" />)
    const mark = screen.getByRole('img', { name: 'StreamPulse logo' })
    expect(mark.getAttribute('data-brand-mark')).toBe('chorus')
    const paths = [...container.querySelectorAll('path')].map(path => [path.getAttribute('d'), path.getAttribute('fill')])
    expect(paths).toEqual([
      [CHORUS_SIDES, '#2dd4bf'],
      [CHORUS_CENTER, '#d0ff54'],
    ])
  })

  // public/brand-peak.svg is left out on purpose: it stays Peak because the
  // extension's scripts/gen-icons.mjs draws the toolbar icons from it, and the
  // extension release switches those (docs/website-portal/brand-chorus-decision.md).
  it('keeps the favicon and the share card source in step with the React mark', () => {
    for (const source of ['public/favicon.svg', 'scripts/og/og-default.html']) {
      const text = readSite(source)
      expect(text, source).toContain(`fill="#2dd4bf" d="${CHORUS_SIDES}"`)
      expect(text, source).toContain(`fill="#d0ff54" d="${CHORUS_CENTER}"`)
      expect(text, source).not.toContain(PEAK_FRAGMENT)
    }
    expect(readSite('public/favicon.svg')).toContain('aria-label="StreamPulse logo"')
  })

  it('ships icons and a share card rendered after the switch, not the Peak ones', () => {
    for (const [file, peakSha] of Object.entries(PEAK_RENDERS)) {
      const sha = createHash('sha256').update(readFileSync(resolve(process.cwd(), 'public', file))).digest('hex')
      expect(sha, `${file}: rerun scripts/og/render-icons.mjs and render-og-default.mjs`).not.toBe(peakSha)
    }
  })

  // Browsers and link-preview caches keep icons by URL, so every URL of a logo
  // file carries the same ?v= and moves together when the mark changes.
  it('gives every icon and share-card URL the same cache version', () => {
    // A served URL: href="/…", content="https://streampulse.stream/…" or `${origin}/…` (not a public/… path in a comment).
    const asset = /(?:"|\}|streampulse\.stream)\/(favicon\.ico|favicon\.svg|apple-touch-icon\.png|og-default\.png)(\?v=[\w-]+)?/g
    const urls = ['index.html', 'scripts/prerender.mjs', 'scripts/check-public-pages.mjs'].flatMap(file =>
      [...readSite(file).matchAll(asset)].map(([, name, version]) => `${file}: ${name}${version ?? ''}`),
    )
    expect(urls.length).toBeGreaterThanOrEqual(7)
    for (const url of urls) expect(url).toMatch(/\?v=chorus$/)
  })

  it('uses Chorus on the one site header, whose name goes home (11-24)', () => {
    const { container } = renderInRouter(<SiteHeader mainId="analytics-main" variant="analytics" />)
    expect(container.querySelector('[data-brand-mark="chorus"]')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'StreamPulse' }).getAttribute('href')).toBe('/')
  })

  it('uses Chorus while preserving every public navigation link', () => {
    const { container } = renderInRouter(
      <PublicLayout>
        <p>Public content</p>
      </PublicLayout>,
    )
    expect(container.querySelectorAll('[data-brand-mark="chorus"]').length).toBeGreaterThan(0)
    expect(container.querySelector('[data-brand-mark="peak"]')).toBeNull()
    expect(screen.getByRole('link', { name: /^privacy$/i }).getAttribute('href')).toBe('/privacy')
    // The header and the footer both say Hub (11-02).
    const hubLinks = screen.getAllByRole('link', { name: /^hub$/i })
    expect(hubLinks.length).toBeGreaterThan(0)
    for (const link of hubLinks) expect(link.getAttribute('href')).toBe('/analytics')
  })
})
