// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DataPage, { type DataPagePayload } from '../src/routes/public/DataPage'
import { validateDataPages } from '../scripts/data-pages.mjs'
import * as demo from '../scripts/fixtures/data-pages-demo.mjs'

vi.mock('../src/lib/dataPageLinks', () => ({ DATA_PAGE_LINKS: [], dataPageListed: (path: string) => ['/emotes', '/stream-times', '/chat-report'].includes(path) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const counting = { names: 90_000, leftOut: 1200 }
const base = { period: 'Nov 21 to Dec 20, 2026', counting, window: demo.demoWindow(), reviewedAt: demo.DEMO_REVIEWED, revision: { number: 1, date: '2026-12-24' } }
const page = (body: object, change: Record<string, unknown> = {}) => ({ ...base, ...body, ...change }) as unknown as DataPagePayload
/** What the build adds: whether each row was still current then. */
const times = (rows: object[] = demo.demoTimes().rows) => page({ ...demo.demoTimes(), rows: rows.map((row) => ({ ...row, fresh: true })) })
const report = (change: Record<string, unknown> = {}) => page(demo.demoReport(change))
type RankedRow = Record<string, unknown> & { top: Record<string, unknown>; detail?: ReturnType<typeof demo.demoDetail>['detail'] }
/** Demo1 leads the first row's rate from a chat of 4,000 messages, Demo2 its count from one of 100,000. The build's own checks accept every row. */
const rankingFile = (change: object = {}) => {
  const window = demo.demoWindow()
  const [first, second] = window.channels
  first!.messages = 4000; second!.messages = 100_000; window.messages = 184_000
  const top = { ...demo.demoChat(1), uses: 800, perThousand: 200 }, topCount = { ...demo.demoChat(2), uses: 2600, perThousand: 26 }
  const rows = demo.demoRanking().rows.map((row, index): RankedRow => {
    const most = { ...demo.demoChat(1), uses: 400 - index * 10, perThousand: (400 - index * 10) / 4 }
    return index ? { ...row, uses: 1500 - index * 10, top: most, topCount: most } : demo.demoDetail({ ...row, uses: 4000, top, topCount }, 'e0')
  })
  const lead = rows[0]!.detail!
  lead.rows = [top, topCount, { ...demo.demoChat(3), uses: 200, perThousand: 20 }, { ...demo.demoChat(4), uses: 150, perThousand: 15 }, { ...demo.demoChat(5), uses: 100, perThousand: 10 }]
  rows[1] = { ...rows[1]!, ...demo.demoDetail(rows[1]!, 'e1') }
  rows[1]!.detail!.rows = [rows[1]!.top, ...[300, 200, 100, 60].map((uses, index) => ({ ...demo.demoChat(index + 3), uses, perThousand: uses / 10 }))]
  rows[1]!.detail!.peak = { ...rows[1]!.detail!.peak, ...demo.demoChat(3) }
  return { ...demo.demoFile([{ ...demo.demoRanking(), ...change, rows }]), window }
}
const ranking = (change: object = {}) => { const file = rankingFile(change); return page(file.pages[0]!, { window: file.window }) }

const view = (data: DataPagePayload) => <MemoryRouter><DataPage page={data} /></MemoryRouter>
let host: HTMLDivElement
let root: Root
const mount = async (data: DataPagePayload) => { await act(async () => { root.render(view(data)) }); return host.querySelector('article')! }
const zone = (timeZone: string) => vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions)
const served = (data: DataPagePayload) => { const box = document.createElement('div'); box.innerHTML = renderToString(view(data)); return box }

beforeEach(() => {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: Date.parse('2026-12-26T12:00:00Z') })
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); location.hash = ''; vi.useRealTimers(); vi.restoreAllMocks() })

describe('the start-time overview', () => {
  const clocks = '#steady-start-times ~ .recap-table-wrap tbody'
  it('is served on a labelled reference clock, dated, with the day its times run out', () => {
    const text = served(times()).textContent!
    expect(text).toContain('Measured Nov 21 to Dec 20, 2026: 10 big Twitch channels, 300 streams, 100,000 messages')
    expect(text).toContain('7 of these 10 streamers usually went live within an hour of the same time. The other 3 moved around.')
    expect(text).toContain('The first time is on the clock in New York (Eastern Time).')
    expect(text).toContain('For the last one here, that ends on Jan 3, 2027.')
    // Without a script this table stays for good: it names its dates, and promises no change.
    expect(text).toContain('These are times from Nov 21 to Dec 20, 2026, not a schedule.')
    expect(text).not.toMatch(/we drop|runs out|will (?:start|go live)/i)
    expect(text).toContain('We looked once an hour, at half past, on 27 to 28 days.')
    expect(text).not.toContain('your clock (')
  })

  it('moves the first column and the days to the reader’s clock, on the date of the last stream', async () => {
    zone('Europe/London')
    const article = await mount(times())
    expect(article.textContent).toContain('The first time is on your clock (London)')
    const cells = () => [...host.querySelectorAll(`${clocks} tr:first-child td`)].map((cell) => cell.textContent)
    expect(cells()).toEqual(['3:00 AM', '3:00 AM', 'Tuesday to Saturday', '9 of 10'])
    // In March the clocks in New York change three weeks before London's: opening the page then must not move a December start.
    await act(async () => root.unmount())
    root = createRoot(host)
    vi.setSystemTime(Date.parse('2027-03-21T12:00:00Z'))
    await mount(times(demo.demoTimes().rows.map((row) => ({ ...row, lastEnd: '2027-03-20T09:00:00Z' }))))
    expect(cells()[0]).toBe('3:00 AM')
  })

  it('takes a time away while the page is open, the moment its 14 days are over', async () => {
    zone('Europe/London')
    const [first, ...others] = demo.demoTimes().rows
    const data = times([{ ...first, lastEnd: '2026-12-19T09:00:00Z' }, ...others])
    vi.setSystemTime(Date.parse('2027-01-02T09:00:00Z'))
    const article = await mount(data)
    expect(article.querySelectorAll(`${clocks} tr`)).toHaveLength(7)
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(article.querySelectorAll(`${clocks} tr`)).toHaveLength(6)
    expect(article.querySelector('#not-current')!.closest('section')!.textContent).toContain('Demo1')
    // The finding is about the dated sample, so it doesn't change with the clock.
    expect(article.querySelector('.data-answer')!.textContent).toMatch(/^7 of these 10 streamers/)
    await act(async () => { await vi.advanceTimersByTimeAsync(86_400_000) })
    expect(article.querySelector('#steady-start-times')).toBeNull()
    expect(article.querySelector('.data-answer')!.textContent).toContain('All of these patterns are now over 14 days old, so we don’t give a time for any of them.')
    expect(article.textContent).not.toContain('3:00 AM')
  })

  it('keeps the reference clock when the browser gives no time zone', async () => {
    zone('Etc/Unknown')
    expect((await mount(times())).textContent).toContain('The first time is on the clock in New York (Eastern Time).')
  })
})

describe('the chat report', () => {
  it('dates its finding, and links each part', async () => {
    const article = await mount(report({ rows: demo.demoReport().rows.map((row, index) => index ? row : { ...row, viewers: 12_500, perThousandViewers: 8 }) }))
    expect(article.querySelector('.data-answer')!.textContent).toBe('Demo1 had the fastest chat, at about 100 messages a minute. Demo2 was next at 99.')
    expect(article.textContent).toContain('Stream hours')
    expect([...article.querySelectorAll<HTMLElement>('#fastest-chats ~ .recap-table-wrap .data-measure')].slice(0, 3).map((cell) => [cell.textContent, cell.querySelector('[aria-hidden]') !== null])).toEqual([['100', true], ['99', true], ['98', true]])
    for (const link of article.querySelectorAll<HTMLAnchorElement>('.public-toc a')) expect(article.querySelector(link.getAttribute('href')!), link.textContent!).not.toBeNull()
    expect(article.textContent).toContain('describe them and not Twitch as a whole')
  })

  it('shows each unexplained reading beside what it would change, and never says why it happened', async () => {
    const text = (await mount(report())).textContent!
    expect(host.querySelector('.is-outlier')!.textContent).toBe('Demo1 not ranked9,000Dec 13, 12:36 UTC12')
    expect(text).toContain('Ranked, it would come first. Without it, Demo2’s 90 leads. Its messages still count in every total.')
    expect(text).toContain('climbed to 900,000. The highest in any of their other streams was 2,100. We don’t know the cause. With that whole broadcast left out, Demo2’s middle value is 990 viewers instead of the 1,000 shown above.')
    expect(text).not.toMatch(/typing “|mostly|giveaway|raid|bot/i)
  })

  it('leaves start times to their own page', async () => {
    const text = (await mount(report())).textContent!
    expect(text).not.toMatch(/when each one starts|start times|consistent start/i)
  })
})

describe('the source line', () => {
  const button = () => [...host.querySelectorAll('button')].find((node) => node.textContent === 'Copy source line')!
  const line = 'StreamPulse, “Busiest”, Nov 21 to Dec 20, 2026, revision 1, https://streampulse.stream/chat-report'
  afterEach(() => { Reflect.deleteProperty(navigator, 'clipboard') })

  it('copies the dates, revision and address together', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const article = await mount(report())
    await act(async () => { button().click() })
    expect(writeText).toHaveBeenCalledWith(line)
    expect(article.querySelector('.data-cite [role="status"]')!.textContent).toBe('Copied.')
    expect(article.textContent).toContain('Revision 1, Dec 24, 2026. No corrections so far.')
    expect(article.querySelector('a[href="/help#contact"]')!.textContent).toBe('Report a mistake')
  })

  it('selects the line when the browser won’t copy', async () => {
    await mount(report())
    await act(async () => { button().click() })
    expect(window.getSelection()!.toString()).toBe(line)
    expect(host.querySelector('.data-cite [role="status"]')!.textContent).toContain('Selected.')
  })
})

describe('the emote ranking', () => {
  const leftOut = (codes: [string, number][]) => ({ leftOut: codes.map(([code, chats]) => ({ code, chats: Array.from({ length: chats }, (_, index) => demo.demoChat(index + 1)) })) })
  const before = (article: Element, first: string, second: string) => Boolean(article.querySelector(first)!.compareDocumentPosition(article.querySelector(second)!) & Node.DOCUMENT_POSITION_FOLLOWING)

  it('answers in one line, and names the chat with the most uses and the one with the highest rate apart', async () => {
    const article = await mount(ranking())
    expect(article.querySelector('.data-answer')!.textContent).toBe('E0 was used most: 4,000 times in 6 chats.')
    const rate = [...article.querySelectorAll('.data-table--ranking [data-label="Highest rate per 1,000"]')].slice(0, 2)
    expect(rate[0]!.querySelector('a')!.getAttribute('href')).toBe('/analytics/demo1')
    expect(rate.map((cell) => cell.textContent)).toEqual(['Demo1 200.0', 'Demo1 97.5'])
    expect(article.querySelector('#emote-e0')!.textContent).toContain('Demo2’s chat sent it the most times, 2,600.')
    expect(article.querySelector('#emote-e1')!.textContent).not.toContain('the most times')
    expect(article.textContent).not.toMatch(/subscriber|top 12|everyone sees|minimum|at least \d+ times/i)
  })

  it('is shown on numbers the build itself would accept', () => {
    expect(() => validateDataPages(rankingFile(), { now: new Date('2026-12-25T15:00:00Z'), local: true })).not.toThrow()
  })

  it('says what it could not count before the first row, and why after the table', async () => {
    const article = await mount(ranking(leftOut([['AURA', 1], ['EZ', 2], ['KEKW', 1], ['LOL', 4]])))
    expect(article.querySelector('.data-answer')!.textContent).toBe('E0 was used most, of the emotes we could count: 4,000 times in 6 chats.')
    expect(article.querySelector('.data-proof')!.textContent).toBe('LOL, EZ and 2 more aren’t ranked. See why')
    expect(article.querySelector('.data-proof a')!.getAttribute('href')).toBe('#left-out')
    expect(before(article, '.data-proof', '.data-table--ranking')).toBe(true)
    expect(before(article, '.data-table--ranking', '#left-out')).toBe(true)
    expect([...article.querySelectorAll('.data-left li')].map((item) => item.textContent)).toEqual(['LOL Demo1, Demo2, Demo3 and Demo4', 'EZ Demo1 and Demo2', 'AURA Demo1', 'KEKW Demo1'])
    expect(article.textContent).toContain('Of the 90,000 emote counts in those minutes, we left out 1,200')
    // Few enough to name in full.
    expect((await mount(ranking(leftOut([['EZ', 2]])))).querySelector('.data-proof')!.textContent).toBe('EZ isn’t ranked. See why')
  })

  it('gives equal counts the same place', async () => {
    const rows = demo.demoRanking().rows.map((row, index) => index === 1 ? { ...row, uses: 4000 } : row)
    const article = await mount(page({ ...demo.demoRanking(), rows }))
    expect(article.querySelector('.data-answer')!.textContent).toBe('E0 and E1 were used most: 4,000 times each.')
    expect([...article.querySelectorAll('.data-table--ranking .data-table__place')].slice(0, 3).map((node) => node.textContent)).toEqual(['1', '1', '3'])
  })

  it('names both rules for being listed, and the names people also type', async () => {
    const rows = demo.demoRanking().rows.map((row, index) => index === 3 ? { ...row, code: 'classic' } : row)
    const text = (await mount(page({ ...demo.demoRanking(), rows }))).textContent!
    expect(text).toContain('at least 50 uses in at least four of the chats, and at least one letter from A to Z')
    expect(text).toContain('we don’t rank names like <3 or ???')
    expect(text).toContain('People also just type classic, so those counts can include more than the emote.')
  })

  it('names the limit in a link to a longer page, never every chat', async () => {
    const detail = demo.demoDetail(demo.demoRanking().rows[0], 'e0')
    const article = await mount(page({ ...demo.demoRanking(), rows: [{ ...detail, path: '/emotes/e0' }, ...demo.demoRanking().rows.slice(1)] }))
    expect(article.querySelector('#emote-e0 a[href="/emotes/e0"]')!.textContent).toBe('Daily totals and chats with 50+ uses for E0')
    expect(article.textContent).not.toContain('Every chat')
  })

  it('links a code to its chats and opens them from the address', async () => {
    const article = await mount(ranking())
    const target = article.querySelector<HTMLDetailsElement>('#emote-e1')!
    target.scrollIntoView = vi.fn()
    expect(article.querySelector('.data-table a[href="#emote-e1"]')!.textContent).toBe('E1')
    expect(target.open).toBe(false)
    await act(async () => { location.hash = '#emote-e1'; window.dispatchEvent(new HashChangeEvent('hashchange')) })
    expect(document.activeElement?.closest('details')?.id).toBe('emote-e1')
    expect(target.open).toBe(true)
    expect(target.textContent).toContain('We counted 1,490 uses in 6 chats, 5 of them with at least 50.')
    // Only a build that holds the longer page links to it.
    expect(target.querySelector('a[href^="/emotes/"]')).toBeNull()
  })

  it('opens a closed fold again from the link already in the address', async () => {
    const article = await mount(ranking())
    const target = article.querySelector<HTMLDetailsElement>('#emote-e1')!
    target.scrollIntoView = vi.fn()
    location.hash = '#emote-e1'
    target.open = false
    await act(async () => { article.querySelector<HTMLAnchorElement>('a[href="#emote-e1"]')!.click() })
    expect(target.open).toBe(true)
  })

  it('stays up when the address holds a broken escape', async () => {
    location.hash = '#emote-%'
    expect((await mount(ranking())).querySelector('h1')).not.toBeNull()
  })

  it('shows the code where a picture that stood alone won’t load', async () => {
    const article = await mount(page(demo.demoEmote('LUL', 1)))
    const picture = article.querySelector<HTMLImageElement>('.wp-answer img')!
    await act(async () => { picture.dispatchEvent(new Event('error')) })
    expect(article.querySelector('.wp-answer img')).toBeNull()
    expect(article.querySelector('h1')!.textContent).toContain('LUL')
  })
})

describe('an emote page', () => {
  it('says so when one chat sent most of the uses', async () => {
    const lul = demo.demoEmote('LUL', 0), answer = async (first: number) => (await mount(page(lul, { rows: lul.rows.map((row: object, index: number) => index ? row : { ...row, uses: first }) }))).querySelector('.data-answer')!.textContent
    expect(await answer(9000)).toContain('Demo1’s chat alone sent 75% of all of them.')
    expect(await answer(6000)).not.toContain('alone')
  })

  it('says when the total covers more chats than the table lists', async () => {
    const article = await mount(page(demo.demoEmote('LUL', 0), { allChats: 8 }))
    expect(article.querySelector('.data-answer')!.textContent).toContain('We counted 12,000 uses in 8 chats. The 5 with at least 50 are below.')
  })

  it('gives no total when a chat’s counts can’t be trusted, and says whose', async () => {
    const article = await mount(page(demo.demoUnsettled('KEKW', 0)))
    expect(article.querySelector('.data-answer')!.textContent).toBe('We can’t give a total for KEKW. In some saved minutes from Demo10’s chat, KEKW has the same count twice, and we can’t tell if that is one emote or two. Of the chats we could count, Demo1’s used it at the highest rate, 300.0 in every 1,000 messages.')
    expect(article.querySelector('.data-days')).toBeNull()
    expect(article.textContent).not.toMatch(/null|NaN|12,000|undefined/)
    await mount(page(demo.demoUnsettled('KEKW', 0), { unsettled: [demo.demoChat(8), demo.demoChat(9)] }))
    expect(host.querySelector('.data-answer')!.textContent).toContain('from Demo8’s and Demo9’s chats, KEKW')
  })

  it('gives each service only its own uses', async () => {
    const lul = demo.demoEmote('LUL', 0)
    expect((await mount(page(lul))).textContent).toContain('Counted under Twitch.')
    const [service] = lul.services
    await mount(page(lul, { services: [{ ...service, uses: 11_000 }, { ...service, provider: 'bttv', uses: 1000 }] }))
    expect(host.textContent).toContain('Counted under Twitch (11,000) and BetterTTV (1,000).')
  })

  it('warns that a code people also type as a word can count more than the emote', async () => {
    expect((await mount(page(demo.demoEmote('LOL', 0)))).textContent).toContain('People also just type LOL, so this count can include more than the emote.')
    expect((await mount(page(demo.demoEmote('KEKW', 0)))).textContent).not.toContain('People also just type')
  })

  it.each(['hi', 'Clap'])('warns about %s, an everyday word in the ranking', async (code) => {
    expect((await mount(page(demo.demoEmote(code, 0)))).textContent).toContain(`People also just type ${code}, so this count can include more than the emote.`)
  })

  it('says why a name has no link, only when one is missing it', async () => {
    const lul = demo.demoEmote('LUL', 0), note = 'Names without a link don’t have a page yet.'
    const rows = (path?: string) => lul.rows.map((row: object) => ({ ...row, path }))
    expect((await mount(page(lul, { rows: rows() }))).textContent).toContain(note)
    expect((await mount(page(lul, { rows: rows('/analytics/demo') }))).textContent).not.toContain(note)
  })

  it('gives a meaning only with its source', async () => {
    const lul = demo.demoEmote('LUL', 0)
    const article = await mount(page(lul))
    expect(article.querySelector('.data-answer')!.textContent).toBe('Demo1’s chat used LUL at the highest rate, 300.0 in every 1,000 messages. We counted 12,000 uses across the 5 of 10 chats that used it at least 50 times.')
    expect(article.textContent).not.toMatch(/\bmeaning\b|LUL means/i)
    const words = { say: 'LUL means laughing.', like: [{ code: 'KEKW', path: '/emotes/kekw', imageUrl: demo.DEMO_IMAGE }], qa: [{ q: 'Is LUL rude?', a: 'No.' }] }
    await mount(page(lul, { words: { ...words, sourceUrl: 'https://example.com/lul' } }))
    expect(host.querySelector('.wp-say')!.textContent).toBe('LUL means laughing. Source')
    expect(host.querySelector('.wp-say a')!.getAttribute('href')).toBe('https://example.com/lul')
    expect(host.querySelector('.wp-chips a')!.getAttribute('href')).toBe('/emotes/kekw')
    expect(host.querySelector('.wp-qa h3')!.textContent).toBe('Is LUL rude?')
    await mount(page(lul, { words, localOnly: true }))
    expect(host.querySelector('.wp-say')!.textContent).toBe('LUL means laughing. needs a source')
  })
})

describe('the wide emote pages', () => {
  it('reads one day at a time from the arrow keys, and goes back to the top day after', async () => {
    const article = await mount(page(demo.demoEmote('LUL', 1)))
    const chart = article.querySelector<HTMLElement>('[role="slider"]')!
    const line = article.querySelector('.wp-read')!
    const idle = line.textContent
    expect(idle).toMatch(/^Most in one day: [\d,]+ on \w{3} \d+$/)
    const press = (key: string) => act(async () => { chart.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })) })
    await press('Home')
    expect(chart.getAttribute('aria-valuenow')).toBe('1')
    expect(line.textContent).toBe(chart.getAttribute('aria-valuetext'))
    await press('ArrowLeft')
    expect(chart.getAttribute('aria-valuenow')).toBe('1')
    await press('ArrowRight')
    expect(chart.getAttribute('aria-valuenow')).toBe('2')
    await act(async () => { chart.focus(); chart.blur() })
    expect(line.textContent).toBe(idle)
  })

  it('lists chats by how many they sent, whatever their rate', async () => {
    const lul = demo.demoEmote('LUL', 1), all = lul.rows as unknown as { name: string; uses: number }[]
    // The chat with the lowest rate sent the most.
    const last = all.length - 1
    const rows = all.map((row, index) => index === last ? { ...row, uses: all[0]!.uses + 1_000 } : row)
    const article = await mount(page(lul, { rows }))
    const who = [...article.querySelectorAll('.wp-who li')]
    expect(who[0]!.querySelector('b')!.textContent).toBe(rows[last]!.name)
    expect(who[1]!.querySelector('b')!.textContent).toBe(rows[0]!.name)
    const sent = who.map((row) => Number(row.querySelector('.wp-n')!.textContent!.replace(/[^\d]/g, '')))
    expect(sent[0]).toBe(rows[last]!.uses)
    expect(sent).toEqual([...sent].sort((a, b) => b - a))
  })

  it('asks each question once, and keeps the written answer', async () => {
    const qa = [{ q: 'Who uses it most?', a: 'A written answer.' }]
    const article = await mount(page(demo.demoEmote('LUL', 1), { words: { say: 'LUL means laughing.', sourceUrl: 'https://example.com/lul', like: [], qa } }))
    const asked = [...article.querySelectorAll('.wp-qa h3')].map((heading) => heading.textContent)
    expect(asked.filter((q) => q === 'Who uses it most?')).toHaveLength(1)
    expect(asked.length).toBeGreaterThan(1)
    expect(article.querySelector('.wp-qa p')!.textContent).toBe('A written answer.')
  })

  it('finds an emote by its name or by the feeling, and says when there is none', async () => {
    const ranking = demo.demoRanking()
    ranking.rows[0] = demo.demoDetail(ranking.rows[0], 'e0')
    const article = await mount(page(ranking, { feelings: [{ name: 'Laughing', emotes: [{ code: 'E0', short: 'Laughing out loud', sourceUrl: 'https://example.com/e0' }] }] }))
    const box = article.querySelector<HTMLInputElement>('input[type="search"]')!
    const type = (value: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, value)
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const found = () => [...article.querySelectorAll('.wp-feelings b')].map((name) => name.textContent)
    await type('laugh')
    expect(found()).toEqual(['E0'])
    await type('e1')
    expect(found()).toContain('E1')
    expect(article.querySelector('.wp-feelings h2')!.textContent).toBe('Also in the ranking')
    await type('zzz')
    expect(found()).toEqual([])
    expect(article.querySelector('.wp-found')!.textContent).toBe('No emote like that here yet. Try a feeling, such as laughing.')
    await act(async () => [...article.querySelectorAll('button')].find((one) => one.textContent === 'Clear search')!.click())
    expect(box.value).toBe('')
    expect(document.activeElement).toBe(box)
  })

  it('opens the ranking at the emote’s own row when it has no page or section', async () => {
    const ranking = demo.demoRanking()
    const article = await mount(page(ranking, { feelings: [{ name: 'Laughing', emotes: [] }] }))
    expect(article.querySelectorAll('.wp-tops a')[4]!.getAttribute('href')).toBe('#rank-5')
    const row = article.querySelector<HTMLElement>('#rank-5')!
    row.scrollIntoView = vi.fn()
    await act(async () => { location.hash = '#rank-5'; window.dispatchEvent(new HashChangeEvent('hashchange')) })
    expect(row.closest('details')!.open).toBe(true)
    expect(document.activeElement).toBe(row)
  })
})
