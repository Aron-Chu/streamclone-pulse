// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { injectHostStyles } from '../src/options/hostStyles.ts'
import { StreamPulsePage } from '../src/options/settingsPage.tsx'
import { FEEDBACK_FORM_LIVE } from '../src/shared/feedbackPolicy.ts'
import { COMMUNITY_LINKS, HELP_LINKS, PREVIEW_LINKS } from '../src/shared/portalLinks.ts'
import { SETTINGS_WINDOW_CSS } from '../src/ui/settingsWindow/settingsWindowCss.ts'
import { resetSupporterAppearanceForTests } from '../src/ui/useSupporterAppearance.ts'
import { described } from './helpers/pageRows.tsx'
import { listSourceFiles } from './helpers/sourceFiles.ts'

vi.mock('../src/content/bridge.ts', () => ({
  sendBackgroundMessage: vi.fn(async ({ type }: { type: string }) => {
    if (type === 'HEALTH') return { type: 'HEALTH', ok: true }
    if (type === 'GET_UPDATE_CHECK_CAPABILITY') return { type: 'UPDATE_CHECK_CAPABILITY', supported: false, managedBy: 'development' }
    return { ok: true }
  }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * Help, feedback and Discord on the StreamPulse page: website links, never an
 * invite. The website's /discord page owns the invite, so it can rotate (or not
 * exist yet) without a store release. Native feedback keeps its neutral hint
 * in both portal states (D19, settingsCommunityFormLive.test.tsx).
 */
const roots: Array<() => void> = []

async function mountAt(hash: string) {
  window.history.replaceState(null, '', `/options/index.html#${hash}`)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(<StreamPulsePage />))
  for (let k = 0; k < 6; k++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 1)) })
  roots.push(() => { act(() => root.unmount()); host.remove() })
  return host
}

const tabNames = (host: Element) => [...host.querySelectorAll('[role="tab"]')].map(tab => tab.textContent)
const named = (element: Element) => element.ownerDocument.getElementById(element.getAttribute('aria-labelledby') ?? '')?.textContent

function expectNewTabLink(link: Element | null | undefined, href: string) {
  expect(link, `link to ${href}`).toBeTruthy()
  expect(link!.getAttribute('href')).toBe(href)
  expect(link!.getAttribute('target')).toBe('_blank')
  expect(link!.getAttribute('rel')).toBe('noopener noreferrer')
}

beforeEach(() => {
  resetSupporterAppearanceForTests()
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'test-extension',
      getURL: (path: string) => path,
      getManifest: () => ({ version: '0.2.1' }),
      sendMessage: vi.fn(async (message: { type: string }) => message.type === 'SUPPORTER_APPEARANCE'
        ? { type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 0 }
        : undefined),
      onMessage: { addListener() {}, removeListener() {} },
    },
    storage: {
      sync: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) },
      local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) },
      session: { get: vi.fn(async () => ({})), remove: vi.fn(async () => {}) },
      onChanged: { addListener() {}, removeListener() {} },
    },
  })
  const matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: matchMedia })
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
})

afterEach(() => {
  for (const unmount of roots.splice(0)) unmount()
  vi.unstubAllGlobals()
  delete (window as { matchMedia?: unknown }).matchMedia
  document.body.replaceChildren()
})

describe('community links', () => {
  it('point at the website pages only, never at an invite', () => {
    expect(COMMUNITY_LINKS).toEqual({
      feedback: 'https://streampulse.stream/feedback',
      discord: 'https://streampulse.stream/discord',
    })
  })

  it('have no Help & Feedback section: the window’s sections, then Supporter and My Moments', async () => {
    const host = await mountAt('updates')
    expect(tabNames(host)).toEqual(['Panel', 'Chart', 'While you watch', 'Chat', 'Privacy & data', 'Updates & help', 'Supporter', 'My Moments'])
    expect(tabNames(host)).not.toContain('Help & Feedback')
  })
})

type Rgb = [number, number, number]
const hex = (value: string): Rgb => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16)) as Rgb
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map(v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: Rgb, b: Rgb) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
/** Declarations of the window sheet's rules whose selector list is exactly `selector`. */
function windowRule(selector: string): Record<string, string> {
  const css = SETTINGS_WINDOW_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, head]) => head.trim() === selector)
  expect(rules.length, selector).toBeGreaterThan(0)
  return Object.assign({}, ...rules.map(rule => Object.fromEntries(rule[2].split(';').map(d => d.split(':').map(v => v.trim())).filter(([k, v]) => k && v))))
}
// Theme colours carry a Twitch-light var() over the dark literal; this page has no light mode, so the literal renders.
const literal = (value: string | undefined) => (value ?? '').replace(/^var\(--[\w-]+, (.+)\)$/, '$1').replace(/^#(\w)(\w)(\w)$/, '#$1$1$2$2$3$3')

describe('the StreamPulse page: help and feedback', () => {
  it('sends an old #help link to Updates & help', async () => {
    const host = await mountAt('help')
    expect(host.querySelector('.pulse-host')?.getAttribute('data-host-active-section')).toBe('updates')
    expect(window.location.hash).toBe('#updates')
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('Updates & help')
    expect(host.querySelector('[data-sw-section="help"]')).toBeNull()
    // Sales are not confirmed open here, so there is no Supporter ad.
    expect(host.querySelector('[data-settings-host-banner="supporter"]')).toBeNull()
  })

  it('shows Also in the works (BrainChat, ReplayForge) as a quiet Coming later card after the links, with pictures it calls made up', async () => {
    const host = await mountAt('updates')
    const section = host.querySelector('.pulse-sw-page[role="tabpanel"]')!
    const card = section.querySelector<HTMLElement>('[data-in-the-works="true"]')!
    expect(card).not.toBeNull()
    // Last, after the card of links (Send feedback last).
    const slot = card.closest('[data-sw-row="inTheWorks"]')!
    expect(slot.previousElementSibling?.lastElementChild?.matches('[data-sw-row="feedback"]')).toBe(true)
    expect(section.querySelector('a[data-sw-row="releaseNotes"]')?.getAttribute('href')).toBe('https://streampulse.stream/changelog')
    expect(card.querySelector('h3')?.textContent).toBe('Also in the works')
    expect(card.querySelector('.pulse-itw-chip')?.textContent).toBe('Coming later')
    // The site's two tools (ClipFind is left out for now), BrainChat picked first.
    const list = card.querySelector('ul[aria-label="Tools in the works"]')!
    const picks = Array.from(list.querySelectorAll<HTMLButtonElement>('li > button'))
    expect(picks.map(button => button.querySelector('strong')?.textContent)).toEqual(['BrainChat', 'ReplayForge'])
    expect(card.textContent).not.toContain('ClipFind')
    expect(picks.map(button => button.getAttribute('aria-pressed'))).toEqual(['true', 'false'])
    const figure = card.querySelector('figure')!
    expect(picks.every(button => button.getAttribute('aria-controls') === figure.id)).toBe(true)
    expect(figure.querySelector('img')?.getAttribute('src')).toBe('previews/brainchat.webp')
    expect(figure.querySelector('img')?.getAttribute('alt')).toMatch(/^Picture of BrainChat on a made-up stream/)
    expect(figure.querySelector('figcaption')?.textContent).toBe('Made-up stream and clips. A simplified picture of the app’s real screen.')
    // The picked tool's note sits in its box; only BrainChat has a page, so only it links out, in a new tab.
    const pickedNote = list.querySelector('li[data-on] .pulse-itw-more')!
    expect(pickedNote.textContent).toContain('It runs on your own PC and isn’t connected to the extension.')
    const link = pickedNote.querySelector('a')!
    expect(link.textContent).toBe('See the demo')
    expect(link.getAttribute('href')).toBe(PREVIEW_LINKS.brainchat)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    await act(async () => { picks[1].click() })
    expect(picks.map(button => button.getAttribute('aria-pressed'))).toEqual(['false', 'true'])
    expect(figure.querySelector('img')?.getAttribute('src')).toBe('previews/replayforge.webp')
    expect(figure.querySelector('img')?.getAttribute('alt')).toMatch(/^Picture of ReplayForge/)
    expect(list.querySelector('li[data-on] .pulse-itw-more')?.textContent).toBe('You check the framing and the captions, then download it. Nothing is posted for you.')
    expect(card.querySelectorAll('a')).toHaveLength(0)
    // Not launched: nothing to fill in, no date, nowhere it sends anything yet.
    expect(card.querySelectorAll('input, form, textarea, select')).toHaveLength(0)
    // BrainChat's note says "nothing to sign up for"; no other sign-up words, no year, no email.
    expect(card.textContent!.replace('nothing to sign up for', '')).not.toMatch(/\b(20\d\d|sign up|sign-up|email|waitlist)\b/i)
    // Supporter is not on sale: its banner draws nothing (SupporterCrownBanner.tsx), so no ad sits near the card.
    expect(host.querySelector('[data-settings-host-banner="supporter"]')).toBeNull()
  })

  it('opens My Moments on History from #moments-history (the panel toast’s View) and keeps the place', async () => {
    const host = await mountAt('moments-history')
    expect(host.querySelector('.pulse-host')?.getAttribute('data-host-active-section')).toBe('moments')
    expect(window.location.hash).toBe('#moments-history')
    // ★M1: Saved and History share one page, with no tabs; MomentsCards.test.tsx
    // covers bringing History into view once the list has loaded.
    expect(host.querySelector('[data-library-part="moments"]')).not.toBeNull()
    expect(host.querySelector('.pl-tabs')).toBeNull()
  })

  it('keeps feedback native beside Help, Service status, Discord and GitHub in Updates & help, with no rail of link-outs on other sections', async () => {
    for (const section of ['pulse', 'privacy']) {
      const host = await mountAt(section)
      for (const href of [HELP_LINKS.help, COMMUNITY_LINKS.discord, COMMUNITY_LINKS.feedback]) expect(host.querySelector(`a[href="${href}"]`), `${section}: ${href}`).toBeNull()
      // The old rail and Community card are gone.
      expect(host.querySelector('.pulse-host-rail, .pulse-host-linkouts, .pulse-host-community')).toBeNull()
      // While sales are not confirmed open there is no Supporter ad on any section; the Supporter tab is the way in.
      expect(host.querySelector('[data-settings-host-banner="supporter"]')).toBeNull()
      expect(tabNames(host)).toContain('Supporter')
      roots.splice(0).forEach(unmount => unmount())
    }
    const host = await mountAt('updates')
    const rows = ['help', 'discord', 'serviceStatus', 'github'].map(id => host.querySelector(`.pulse-sw-page a[data-sw-row="${id}"]`)!)
    expectNewTabLink(rows[0], HELP_LINKS.help)
    expectNewTabLink(rows[1], COMMUNITY_LINKS.discord)
    expectNewTabLink(rows[2], HELP_LINKS.status)
    expectNewTabLink(rows[3], 'https://github.com/Aron-Chu/streamclone-pulse')
    // One card of links. The label names each link; its hint describes it, not part of its name.
    expect(new Set(rows.map(row => row.parentElement)).size).toBe(1)
    expect(rows.map(named)).toEqual(['Help (opens in a new tab)', 'Discord (opens in a new tab)', 'Service status (opens in a new tab)', 'GitHub (opens in a new tab)'])
    expect(rows.map(row => described(row as HTMLElement))).toEqual([undefined, 'Public server', undefined, 'Extension source code'])
    expect(FEEDBACK_FORM_LIVE).toBe(false)
    const feedback = host.querySelector('button[data-sw-row="feedback"]')!
    expect(feedback.textContent).toContain('Ideas or problems')
    expect(feedback.getAttribute('aria-haspopup')).toBe('dialog')
    expect(host.querySelector('a[data-sw-row="feedback"]')).toBeNull()
  })

  it('keeps each hint at 4.5:1 or better on its card, at rest and hovered', () => {
    // Soft white on soft white: worked out over the page's window ground.
    const onto = (value: string, under: Rgb): Rgb => {
      const [r, g, b, a] = value.match(/[\d.]+/g)!.map(Number)
      return [r!, g!, b!].map((v, i) => v * a! + under[i]! * (1 - a!)) as Rgb
    }
    const card = onto(windowRule('.pulse-sw-card').background!, hex('#141416'))
    const muted = onto(windowRule('.pulse-sw-hint').color!, card)
    const hovered = windowRule('.pulse-sw-row:is(button, a):hover')
    // A hovered link row keeps the card behind it and inks only its label.
    expect(hovered.background).toBeUndefined()
    expect(contrast(muted, card)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(hex(literal(hovered.color)), card)).toBeGreaterThanOrEqual(4.5)
  })

  it('draws Discord as the same quiet link row as Help, with no Blurple of its own', () => {
    injectHostStyles()
    const host = document.getElementById('streampulse-settings-host-styles')!.textContent!
    for (const css of [host, SETTINGS_WINDOW_CSS].map(sheet => sheet.replace(/\/\*[\s\S]*?\*\//g, ''))) {
      const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, head]) => /discord/i.test(head))
      // Violet is the page's only accent: no Discord rule, no Blurple fill or outline.
      expect(rules).toEqual([])
      expect(css).not.toMatch(/#5865f2/i)
    }
  })

  it('has no Help link left on Updates & help', async () => {
    const host = await mountAt('updates')
    expect(host.querySelector('a[href="#help"]')).toBeNull()
    expect(host.textContent).not.toContain('Get help or send feedback')
    expect(host.textContent).not.toContain('Help & Feedback')
    expect(host.textContent).not.toContain('Open StreamPulse support')
  })
})

describe('no Discord invite in the extension', () => {
  it('keeps every discord.gg and discord.com/invite literal out of the packaged sources', () => {
    const extensions = ['.ts', '.tsx', '.js', '.mjs', '.css', '.html', '.json']
    const files = ['src', 'popup', 'options', 'public', 'manifests'].flatMap(root => listSourceFiles(root, extensions)).concat('manifest.json')
    expect(files.filter(file => file.startsWith('src/')).length).toBeGreaterThan(50)
    const offenders = files.filter(file => /discord(?:app)?\.(?:gg|com\/invite)\//i.test(readFileSync(file, 'utf8')))
    expect(offenders, 'the extension links to streampulse.stream/discord; the website owns the invite').toEqual([])
  })
})
