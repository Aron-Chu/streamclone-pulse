import { chromeWebStoreUrlForPage, EDGE_ADDONS_LISTING_URL, FIREFOX_ADDONS_LISTING_URL } from '../src/lib/publicSiteConfig'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hubLinkState, pageAlternates, pageLocale, localizedPath, readHubCameFrom, splitLocalePath, SITE_LOCALES, TRANSLATED_PATHS } from '../src/lib/siteLocales'
import { SiteFooter } from '../src/ui/components/SiteFooter'
import { HubV5CameFrom } from '../src/ui/components/hub/v5/HubV5CameFrom'
import { LOCALIZED_PAGES } from '../src/lib/localizedPageMetadata'
import { registerPageMetadata, resolvePageMetadata } from '../src/lib/pageMetadata'
import { PageMetadata } from '../src/ui/PageMetadata'
import { prerenderPublicPage } from '../src/prerender'
import * as Es from '../src/routes/public/localized/es'
import * as PtBr from '../src/routes/public/localized/pt-br'
import * as Ja from '../src/routes/public/localized/ja'
import * as ZhTw from '../src/routes/public/localized/zh-tw'

// Plain-function mock (not vi.fn): tests/setup.ts restores vi.fn mocks after each case.
vi.mock('../src/lib/publicHub', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/publicHub')>()
  const hub = {
    generatedAt: new Date().toISOString(),
    poolSize: 0,
    corpus: {},
    coverage: {},
    activity: { points: [], windowMinutes: 30, channelCount: 0 },
    emoteIntel: {},
    topEmotes: [{ name: 'KEKW', provider: '7tv', count: 900, sharePct: 22 }],
    topMovers: [],
    liveChannels: [
      { login: 'xqc', displayName: 'xQc', viewers: 12_000, chatPerMin: 400, seventvPerMin: 120, trendPct: 8, coverageState: 'full' },
    ],
    moments: [],
  }
  return { ...actual, fetchPublicHubBase: () => Promise.resolve({ data: hub, loadSource: 'full' as const, hubEndpointOk: true }) }
})

afterEach(cleanup)

const MODULES = { es: Es, 'pt-BR': PtBr, ja: Ja, 'zh-TW': ZhTw } as const
/** xQc's 12,000 viewers in each language's grouping. */
const VIEWERS = { es: '12.000', 'pt-BR': '12.000', ja: '12,000', 'zh-TW': '12,000' } as const
/** The emote ticker's Pause button, then its Play button. */
const TICKER_BUTTONS = {
  es: ['Pausar emotes en tendencia', 'Reanudar emotes en tendencia'],
  'pt-BR': ['Pausar emotes em alta', 'Retomar emotes em alta'],
  ja: ['話題のエモートを一時停止', '話題のエモートを再生'],
  'zh-TW': ['暫停熱門表情符號', '播放熱門表情符號'],
} as const

describe('site languages', () => {
  it('gives each translated page one address per language, with English as x-default', () => {
    expect(localizedPath('es', '/')).toBe('/es')
    expect(localizedPath('zh-TW', '/guides/find-twitch-moments')).toBe('/zh-tw/guides/find-twitch-moments')
    expect(localizedPath('en', '/guides/twitch-vod-timestamps')).toBe('/guides/twitch-vod-timestamps')
    expect(splitLocalePath('/PT-BR/guides/twitch-vod-timestamps')).toEqual({ locale: 'pt-BR', path: '/guides/twitch-vod-timestamps' })
    expect(splitLocalePath('/ja/')).toEqual({ locale: 'ja', path: '/' })
    expect(splitLocalePath('/javascript')).toEqual({ locale: 'en', path: '/javascript' })
    const versions = pageAlternates('/ja/guides/twitch-vod-timestamps')
    expect(versions).toEqual([
      { hreflang: 'en', path: '/guides/twitch-vod-timestamps' },
      { hreflang: 'es', path: '/es/guides/twitch-vod-timestamps' },
      { hreflang: 'pt-BR', path: '/pt-br/guides/twitch-vod-timestamps' },
      { hreflang: 'ja', path: '/ja/guides/twitch-vod-timestamps' },
      { hreflang: 'zh-TW', path: '/zh-tw/guides/twitch-vod-timestamps' },
      { hreflang: 'x-default', path: '/guides/twitch-vod-timestamps' },
    ])
    // Every version lists the same set, so the links are reciprocal.
    for (const page of TRANSLATED_PATHS) {
      for (const { code } of SITE_LOCALES) expect(pageAlternates(localizedPath(code, page))).toEqual(pageAlternates(page))
    }
  })

  it('keeps the language of a translated page reached at an address in another case', () => {
    // The router matches /es/Guides/Find-Twitch-Moments to the Spanish guide, so the button and the Hub note must too.
    expect(splitLocalePath('/es/Guides/Find-Twitch-Moments')).toEqual({ locale: 'es', path: '/guides/find-twitch-moments' })
    expect(hubLinkState('/ES/Guides/Find-Twitch-Moments')).toEqual({ cameFrom: { locale: 'es', path: '/es/guides/find-twitch-moments' } })
    expect(pageLocale('/Ja/Guides/Twitch-VOD-Timestamps')).toBe('ja')
    // An English address keeps its own case.
    expect(splitLocalePath('/Help')).toEqual({ locale: 'en', path: '/Help' })
  })

  it('names English for every page that is not translated, under a language prefix too', () => {
    expect(pageLocale('/')).toBe('en')
    expect(pageLocale('/es')).toBe('es')
    expect(pageLocale('/zh-tw/guides/find-twitch-moments')).toBe('zh-TW')
    expect(pageLocale('/es/help')).toBe('en')
    expect(pageLocale('/help')).toBe('en')
    expect(pageAlternates('/help')).toEqual([])
    expect(pageAlternates('/es/help')).toEqual([])
  })

  it('indexes each translated page under its own canonical address, in any case and with a trailing slash', () => {
    expect(LOCALIZED_PAGES).toHaveLength(SITE_LOCALES.length * TRANSLATED_PATHS.length)
    for (const page of LOCALIZED_PAGES) {
      expect(resolvePageMetadata(page.canonicalPath), page.canonicalPath).toMatchObject({ canonicalPath: page.canonicalPath, robots: 'index,follow', title: page.title })
      expect(resolvePageMetadata(`${page.canonicalPath.toUpperCase()}/`).canonicalPath).toBe(page.canonicalPath)
      // Titles go into the prerendered <title> raw; descriptions stay within what search shows.
      expect(page.title).not.toMatch(/[&<>]/)
      expect(page.description).not.toMatch(/[&<>]/)
      expect(page.description.length, page.canonicalPath).toBeLessThanOrEqual(160)
    }
    expect(new Set(LOCALIZED_PAGES.map(page => page.title)).size).toBe(LOCALIZED_PAGES.length)
    expect(resolvePageMetadata('/es/help')).toMatchObject({ title: 'Page not found — StreamPulse', robots: 'noindex,nofollow' })
  })

  it('lists every translated page in the sitemap', () => {
    const sitemap = readFileSync(resolve(process.cwd(), 'public/sitemap.xml'), 'utf8')
    const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1]).pathname)
    for (const page of LOCALIZED_PAGES) expect(urls, page.canonicalPath).toContain(page.canonicalPath)
  })

  it('sets the page language and the hreflang links in the browser, and clears them on an English-only page', () => {
    const { unmount } = render(<MemoryRouter initialEntries={['/ja']}><PageMetadata /></MemoryRouter>)
    expect(document.documentElement.lang).toBe('ja')
    const links = [...document.head.querySelectorAll<HTMLLinkElement>('link[rel="alternate"][hreflang]')]
    expect(links.map(link => `${link.hreflang} ${link.href}`)).toEqual([
      'en https://streampulse.stream/',
      'es https://streampulse.stream/es',
      'pt-BR https://streampulse.stream/pt-br',
      'ja https://streampulse.stream/ja',
      'zh-TW https://streampulse.stream/zh-tw',
      'x-default https://streampulse.stream/',
    ])
    unmount()
    render(<MemoryRouter initialEntries={['/help']}><PageMetadata /></MemoryRouter>)
    expect(document.documentElement.lang).toBe('en')
    expect(document.head.querySelectorAll('link[rel="alternate"][hreflang]')).toHaveLength(0)
  })
})

it.each(['/', '/es', '/ja', '/pt-br', '/zh-tw'])('prerenders direct desktop store links on %s before browser detection', path => {
  const page = new DOMParser().parseFromString(prerenderPublicPage(path), 'text/html')
  const links = [...page.querySelectorAll<HTMLAnchorElement>('.sl-hero__desk a')]
  expect(links.map(link => link.textContent)).toEqual(['Chrome', 'Edge', 'Firefox'])
  expect(links.map(link => link.href)).toEqual([chromeWebStoreUrlForPage('home'), EDGE_ADDONS_LISTING_URL, FIREFOX_ADDONS_LISTING_URL])
  for (const link of links) {
    expect(link.getAttribute('aria-label')).toContain(link.textContent)
    expect(link.relList.contains('noopener')).toBe(true)
  }
})

describe.each(Object.entries(MODULES))('the %s pages', (locale, pages) => {
  const prefix = SITE_LOCALES.find(entry => entry.code === locale)!.prefix

  it('render the home page in the language, with the shared layout and links to the translated guides', async () => {
    render(<MemoryRouter initialEntries={[prefix]}><pages.Landing /></MemoryRouter>)
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading.textContent).not.toMatch(/actually reacted/)
    const guides = document.querySelector('nav.growth-guide__related')!
    expect([...guides.querySelectorAll('a')].map(link => link.getAttribute('href'))).toEqual([
      `${prefix}/guides/twitch-vod-timestamps`,
      `${prefix}/guides/find-twitch-moments`,
    ])
    const preferences = document.querySelector('.analytics-preferences')!
    expect(preferences.textContent).toContain('PostHog')
    expect(preferences.textContent).not.toMatch(/Analytics preferences|Allow anonymous analytics|Keep analytics off|Read the privacy policy/)
    expect(preferences.querySelector('a')?.getAttribute('href')).toBe('/privacy')
    // The brand goes to the language's home page; the nav keeps its English addresses.
    expect(document.querySelector('a.site-header__brand')!.getAttribute('href')).toBe(prefix)
    expect(screen.queryByText('Skip to main content')).toBeNull()
    await waitFor(() => expect(document.querySelector('.sl-try__chip')).not.toBeNull())
    // The viewer count is grouped the language's way: 12.000 in Spanish and Portuguese.
    expect(document.querySelector('.sl-try__chip')!.getAttribute('aria-label')).toContain(VIEWERS[locale as keyof typeof MODULES])
    // The ticker's Pause and Play buttons are named in the language too.
    const [pauseName, playName] = TICKER_BUTTONS[locale as keyof typeof MODULES]
    fireEvent.click(screen.getByRole('button', { name: pauseName }))
    expect(screen.getByRole('button', { name: playName }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('button', { name: /^(Pause|Play) / })).toBeNull()
  })

  it('stops offering live channels 10 minutes after its one Hub read, as the English home page does', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      render(<MemoryRouter initialEntries={[prefix]}><pages.Landing /></MemoryRouter>)
      await waitFor(() => expect(document.querySelector('.sl-try__chip')).not.toBeNull())
      await act(async () => { vi.advanceTimersByTime(9 * 60_000) })
      expect(document.querySelector('.sl-try__chip')).not.toBeNull()
      await act(async () => { vi.advanceTimersByTime(60_000 + 1000) })
      expect(document.querySelector('.sl-try__chip')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('render the timestamps guide with a working builder in the language', () => {
    render(<MemoryRouter initialEntries={[`${prefix}/guides/twitch-vod-timestamps`]}><pages.TimestampsGuide /></MemoryRouter>)
    const form = document.querySelector('form')!
    const [video, time] = within(form).getAllByRole('textbox')
    fireEvent.change(video, { target: { value: '2916038039' } })
    fireEvent.change(time, { target: { value: '1:23:45' } })
    fireEvent.click(within(form).getByRole('button'))
    const outbound = [...document.querySelectorAll('a')].find(link => link.getAttribute('href') === 'https://www.twitch.tv/videos/2916038039?t=1h23m45s')
    expect(outbound).toBeTruthy()
    expect(outbound!.textContent).not.toBe('Open on Twitch')
    expect(screen.queryByText('Build timestamp link')).toBeNull()
  })

  it('answer how long a VOD stays up straight after the builder, once', () => {
    render(<MemoryRouter initialEntries={[`${prefix}/guides/twitch-vod-timestamps`]}><pages.TimestampsGuide /></MemoryRouter>)
    const answer = document.getElementById('vod-retention')!
    expect(answer.tagName).toBe('H2')
    expect(document.getElementById('builder')!.nextElementSibling).toBe(answer)
    const page = document.querySelector('article')!.textContent!
    const days = (count: number) => page.match(new RegExp(`(?<!\\d)${count}(?=\\s*(días|dias|日間|天)| para| 天)`, 'g')) ?? []
    expect(days(7)).toHaveLength(1)
    expect(page.match(/Turbo/g)).toHaveLength(1)
    expect(document.querySelector('a[href="https://help.twitch.tv/s/article/video-on-demand"]')).not.toBeNull()
  })

  it('carry the English guide’s one worked example, with its one count', () => {
    render(<MemoryRouter initialEntries={[`${prefix}/guides/find-twitch-moments`]}><pages.MomentsGuide /></MemoryRouter>)
    const example = document.querySelector<HTMLElement>('.moments-guide__example')!
    expect(within(example).getAllByRole('listitem')).toHaveLength(4)
    expect(document.querySelector('article')!.textContent!.match(/899/g)).toHaveLength(1)
    expect(example.textContent).toMatch(/250.*899/)
    expect(example.querySelector(`a[href="${prefix}/guides/twitch-vod-timestamps"]`)).not.toBeNull()
  })

  it('link to no draft page', () => {
    for (const page of TRANSLATED_PATHS) {
      const html = new DOMParser().parseFromString(prerenderPublicPage(localizedPath(locale as keyof typeof MODULES, page)), 'text/html')
      const paths = [...html.querySelectorAll('a[href]')].map(link => new URL(link.getAttribute('href')!, 'https://streampulse.stream').pathname)
      expect(paths.filter(path => /^\/(emotes|stream-times|chat-report)(\/|$)/.test(path))).toEqual([])
    }
  })

  it('render the moments guide with the English guide’s section anchors', () => {
    render(<MemoryRouter initialEntries={[`${prefix}/guides/find-twitch-moments`]}><pages.MomentsGuide /></MemoryRouter>)
    const ids = [...document.querySelectorAll('article section[id]')].map(section => section.id)
    expect(ids).toEqual(['coverage-first', 'data-details', 'review-moment', 'save-context', 'editor-workflow', 'chat-stats-questions'])
    for (const anchor of document.querySelectorAll('nav.public-toc a')) expect(ids).toContain(anchor.getAttribute('href')!.slice(1))
    expect(document.querySelector(`a[href="${prefix}/guides/twitch-vod-timestamps"]`)).not.toBeNull()
  })

  it('prerender each page with its heading', () => {
    for (const page of TRANSLATED_PATHS) {
      const html = prerenderPublicPage(localizedPath(locale as keyof typeof MODULES, page))
      expect(html).toMatch(/<h1\b/)
      expect(html).not.toContain('Page not found')
    }
  })
})

describe('the footer language button', () => {
  const picker = () => document.querySelector<HTMLDetailsElement>('details.language-picker')!
  const rows = () => [...picker().querySelectorAll<HTMLElement>('.language-picker__row')]

  it('offers the same page in each language on a translated page', () => {
    render(<MemoryRouter initialEntries={['/ja/guides/find-twitch-moments']}><SiteFooter /></MemoryRouter>)
    expect(picker().querySelector('summary')!.getAttribute('aria-label')).toBe('言語: 日本語')
    expect(picker().querySelector('.language-picker__head')!.textContent).toBe('言語')
    expect(rows().map(row => [row.textContent, row.getAttribute('href'), row.getAttribute('hreflang'), row.getAttribute('lang')])).toEqual([
      ['English', '/guides/find-twitch-moments', 'en', 'en'],
      ['Español', '/es/guides/find-twitch-moments', 'es', 'es'],
      ['Português (Brasil)', '/pt-br/guides/find-twitch-moments', 'pt-BR', 'pt-BR'],
      ['日本語', null, null, 'ja'],
      ['繁體中文', '/zh-tw/guides/find-twitch-moments', 'zh-TW', 'zh-TW'],
    ])
    expect(rows()[3].getAttribute('aria-current')).toBe('page')
    expect(rows()[3].tagName).toBe('SPAN')
  })

  it('names English on the English version of a translated page', () => {
    render(<MemoryRouter initialEntries={['/']}><SiteFooter /></MemoryRouter>)
    expect(picker().querySelector('summary')!.getAttribute('aria-label')).toBe('Language: English')
    expect(rows().map(row => row.getAttribute('href'))).toEqual([null, '/es', '/pt-br', '/ja', '/zh-tw'])
  })

  it('sends each language to its home page from a page that exists only in English (U1) without emitting hreflang', () => {
    render(<MemoryRouter initialEntries={['/analytics']}><SiteFooter /></MemoryRouter>)
    expect(picker().querySelector('.language-picker__head')!.textContent).toBe('This page is in English only')
    expect(rows().map(row => [row.textContent, row.getAttribute('href'), row.getAttribute('hreflang')])).toEqual([
      ['Englishthis page', null, null],
      ['EspañolInicio', '/es', null],
      ['Português (Brasil)Início', '/pt-br', null],
      ['日本語ホーム', '/ja', null],
      ['繁體中文首頁', '/zh-tw', null],
    ])
  })

  it('uses verified Spanish and Brazilian Portuguese extension UI labels in the Moments guides', () => {
    const esHtml = prerenderPublicPage('/es/guides/find-twitch-moments')
    for (const label of ['Directos anteriores', 'Destacados', 'Guardar', 'Mis momentos']) {
      expect(esHtml).toContain(label)
    }
    expect(esHtml).not.toContain('Top Moments')
    const ptHtml = prerenderPublicPage('/pt-br/guides/find-twitch-moments')
    for (const label of ['Lives anteriores', 'Destaques', 'Salvar', 'Meus momentos']) {
      expect(ptHtml).toContain(label)
    }
    expect(ptHtml).not.toContain('Top Moments')
  })

  it('closes on Escape and returns to the button, and closes on a click outside', () => {
    render(<MemoryRouter initialEntries={['/es']}><SiteFooter /></MemoryRouter>)
    const details = picker()
    details.open = true
    fireEvent.keyDown(details.querySelector('a')!, { key: 'Escape' })
    expect(details.open).toBe(false)
    expect(document.activeElement).toBe(details.querySelector('summary'))
    details.open = true
    fireEvent.pointerDown(document.body)
    expect(details.open).toBe(false)
  })
})

describe('the Hub note for a visitor from a translated page', () => {
  function StateProbe() {
    return <output data-testid="state">{JSON.stringify(useLocation().state)}</output>
  }

  it('carries the page a Hub link was followed from, and only from a translated page', () => {
    expect(hubLinkState('/pt-br/guides/twitch-vod-timestamps/')).toEqual({ cameFrom: { locale: 'pt-BR', path: '/pt-br/guides/twitch-vod-timestamps' } })
    expect(hubLinkState('/ES')).toEqual({ cameFrom: { locale: 'es', path: '/es' } })
    expect(hubLinkState('/')).toBeUndefined()
    expect(hubLinkState('/es/help')).toBeUndefined()
    expect(readHubCameFrom({ cameFrom: { locale: 'ja', path: '/ja' } })).toEqual({ locale: 'ja', path: '/ja' })
    expect(readHubCameFrom({ cameFrom: { locale: 'es', path: '/ja' } })).toBeNull()
    expect(readHubCameFrom({ cameFrom: { locale: 'ja', path: 'https://example.com/ja' } })).toBeNull()
    expect(readHubCameFrom({ cameFrom: { locale: 'en', path: '/' } })).toBeNull()
    expect(readHubCameFrom(null)).toBeNull()
    expect(readHubCameFrom('ja')).toBeNull()
  })

  it('passes the language from the footer Hub link of a translated page, and nothing from an English page', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/zh-tw/guides/twitch-vod-timestamps']}>
        <Routes><Route path="/analytics" element={<StateProbe />} /><Route path="*" element={<SiteFooter />} /></Routes>
      </MemoryRouter>,
    )
    fireEvent.click(within(document.querySelector<HTMLElement>('.app-footer__nav')!).getByRole('link', { name: 'Hub' }))
    expect(JSON.parse(screen.getByTestId('state').textContent!)).toEqual({ cameFrom: { locale: 'zh-TW', path: '/zh-tw/guides/twitch-vod-timestamps' } })
    unmount()
    render(
      <MemoryRouter initialEntries={['/guides/twitch-vod-timestamps']}>
        <Routes><Route path="/analytics" element={<StateProbe />} /><Route path="*" element={<SiteFooter />} /></Routes>
      </MemoryRouter>,
    )
    fireEvent.click(within(document.querySelector<HTMLElement>('.app-footer__nav')!).getByRole('link', { name: 'Hub' }))
    expect(screen.getByTestId('state').textContent).toBe('null')
  })

  it('shows the note in the visitor’s language with the way back, and × clears it from this visit', () => {
    const onDismiss = vi.fn()
    render(
      <MemoryRouter initialEntries={[{ pathname: '/analytics', state: { cameFrom: { locale: 'ja', path: '/ja/guides/find-twitch-moments' } } }]}>
        <Routes><Route path="/analytics" element={<><HubV5CameFrom onDismiss={onDismiss} /><StateProbe /></>} /></Routes>
      </MemoryRouter>,
    )
    const note = screen.getByRole('note')
    expect(note.getAttribute('lang')).toBe('ja')
    expect(note.textContent).toContain('Hubは今のところ英語のみです。')
    const back = within(note).getByRole('link', { name: '日本語のページに戻る' })
    expect(back.getAttribute('href')).toBe('/ja/guides/find-twitch-moments')
    expect(back.getAttribute('hreflang')).toBe('ja')
    fireEvent.click(within(note).getByRole('button', { name: '閉じる' }))
    expect(screen.queryByRole('note')).toBeNull()
    expect(screen.getByTestId('state').textContent).toBe('null')
    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it('shows nothing on a Hub visit with no language page behind it', () => {
    render(<MemoryRouter initialEntries={['/analytics']}><HubV5CameFrom onDismiss={() => {}} /></MemoryRouter>)
    expect(screen.queryByRole('note')).toBeNull()
  })
})

it('a page shown before its own code arrives gets its title once it does', () => {
  // The first script no longer carries translated titles, and /ES is not preloaded.
  render(<MemoryRouter initialEntries={['/Late-Page']}><PageMetadata /></MemoryRouter>)
  expect(document.title).toBe('Page not found — StreamPulse')
  act(() => registerPageMetadata({ title: 'Late title', description: 'Late words', canonicalPath: '/late-page', robots: 'index,follow' }))
  expect(document.title).toBe('Late title')
  expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://streampulse.stream/late-page')
})
