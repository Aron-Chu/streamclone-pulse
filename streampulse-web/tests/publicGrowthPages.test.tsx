import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Landing from '../src/routes/public/Landing'
import Recaps from '../src/routes/public/Recaps'
import FindTwitchMomentsGuide from '../src/routes/public/FindTwitchMomentsGuide'
import TwitchVodTimestampsGuide from '../src/routes/public/TwitchVodTimestampsGuide'
import { resolvePageMetadata } from '../src/lib/pageMetadata'
import { GROWTH_PAGES, TIMESTAMP_TOOL_PATH } from '../src/lib/growthPages'
import { captureTimestampLinkBuilt } from '../src/lib/productAnalytics'

vi.mock('../src/lib/productAnalytics', async importOriginal => ({
  ...await importOriginal<typeof import('../src/lib/productAnalytics')>(),
  captureTimestampLinkBuilt: vi.fn(),
}))
vi.mock('../src/ui/components/TimestampToolFeedback', () => ({ TimestampToolFeedback: () => <span data-testid="feedback-invitation" /> }))

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.mocked(captureTimestampLinkBuilt).mockClear() })
// The builder now opens the timestamps guide.
function tool() { render(<MemoryRouter><TwitchVodTimestampsGuide /></MemoryRouter>) }
function build() {
  fireEvent.change(screen.getByLabelText('Twitch VOD link or video ID'), { target: { value: '2916038039' } })
  fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '1:23:45' } })
  fireEvent.click(screen.getByRole('button', { name: 'Build timestamp link' }))
}
describe('public timestamp tool', () => {
  it('keeps a temporary list of distinct clean links in selection order', () => {
    tool(); build()
    fireEvent.click(screen.getByText('Add to replay list'))
    expect(screen.getByText('Added to list').closest('button')?.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '45' } })
    fireEvent.click(screen.getByText('Build timestamp link'))
    fireEvent.click(screen.getByText('Add to replay list'))
    const sheet = screen.getByLabelText<HTMLTextAreaElement>('Links for your editor')
    expect(sheet.value.split('\n')).toEqual(['https://www.twitch.tv/videos/2916038039?t=1h23m45s', 'https://www.twitch.tv/videos/2916038039?t=0h0m45s'])
    fireEvent.click(screen.getByText('Remove last link'))
    expect(sheet.value).toContain('1h23m45s')
    fireEvent.click(screen.getByText('Remove last link'))
    expect(sheet.isConnected).toBe(false)
  })
  it('offers a reversible lead-in, clamped to the beginning, without another build event', () => {
    tool(); build()
    const url = () => screen.getByLabelText<HTMLInputElement>('Timestamped Twitch link').value
    fireEvent.click(screen.getByText('Start 10 seconds earlier'))
    expect(url()).toContain('t=1h23m35s')
    expect(screen.getByText('Open on Twitch').getAttribute('href')).toBe(url())
    fireEvent.click(screen.getByText('Use original time (1:23:45)'))
    expect(url()).toContain('t=1h23m45s')
    expect(captureTimestampLinkBuilt).toHaveBeenCalledTimes(1)
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '5' } })
    fireEvent.click(screen.getByText('Build timestamp link'))
    fireEvent.click(screen.getByText('Include the start of the video'))
    expect(url()).toContain('t=0h0m0s')
  })
  it('announces an error and focuses the invalid source without producing an outbound link', () => {
    tool(); fireEvent.click(screen.getByRole('button', { name: 'Build timestamp link' }))
    expect(screen.getByRole('alert').textContent).toContain('Channel and clip links won’t work')
    expect(document.activeElement).toBe(screen.getByLabelText('Twitch VOD link or video ID'))
    // The message sits with the field it is about.
    expect(screen.getByRole('alert').parentElement).toBe(screen.getByLabelText('Twitch VOD link or video ID').parentElement)
    expect(screen.queryByRole('link', { name: 'Open on Twitch' })).toBeNull()
    expect(captureTimestampLinkBuilt).not.toHaveBeenCalled()
  })
  it('focuses Copy after Enter, selects the URL on focus and returns to a bad time after a correction', () => {
    tool()
    const video = screen.getByLabelText('Twitch VOD link or video ID')
    const time = screen.getByLabelText('Start time')
    fireEvent.change(video, { target: { value: '123456789' } })
    fireEvent.change(time, { target: { value: '1:23:45' } })
    time.focus()
    fireEvent.submit(time.closest('form')!)
    const output = screen.getByLabelText<HTMLTextAreaElement>('Timestamped Twitch link')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Copy link' }))
    output.focus()
    expect(document.activeElement).toBe(output)
    expect([output.selectionStart, output.selectionEnd]).toEqual([0, output.value.length])
    fireEvent.change(time, { target: { value: '1:99' } })
    fireEvent.submit(time.closest('form')!)
    expect(document.activeElement).toBe(time)
    expect(time.getAttribute('aria-describedby')).toContain(screen.getByRole('alert').id)
    expect(output.isConnected).toBe(false)
  })
  it('copies only the clean constructed link and clears stale output after an edit', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    tool(); build()
    expect(screen.queryByTestId('feedback-invitation')).toBeNull()
    expect(captureTimestampLinkBuilt).toHaveBeenCalledExactlyOnceWith()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Copy link' }))
    expect(screen.getByRole('link', { name: 'Open on Twitch' }).getAttribute('href')).toBe('https://www.twitch.tv/videos/2916038039?t=1h23m45s')
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('https://www.twitch.tv/videos/2916038039?t=1h23m45s'))
    expect(await screen.findByText('Link copied.')).toBeTruthy()
    expect(screen.getByTestId('feedback-invitation')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '5' } })
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull()
  })
  it.each(['resolve', 'reject'])('ignores a stale clipboard %s after rebuilding another link', async outcome => {
    let settle!: () => void
    const pending = new Promise<void>((resolve, reject) => { settle = () => outcome === 'resolve' ? resolve() : reject(new Error('denied')) })
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(() => pending) } })
    tool(); build(); fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Build timestamp link' }))
    const focusBefore = document.activeElement
    await act(async () => { settle(); await pending.catch(() => undefined) })
    expect(screen.getByRole('link', { name: 'Open on Twitch' }).getAttribute('href')).toContain('t=0h0m5s')
    expect(screen.queryByText('Link copied.')).toBeNull()
    expect(screen.queryByTestId('feedback-invitation')).toBeNull()
    expect(screen.queryByText(/Copy is unavailable here/)).toBeNull()
    expect(document.activeElement).toBe(focusBefore)
  })
  it('provides honest manual-copy recovery when clipboard access fails', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    tool(); build(); fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
    expect(await screen.findByText(/Copy is unavailable here/)).toBeTruthy()
    expect(screen.queryByTestId('feedback-invitation')).toBeNull()
    expect(document.activeElement).toBe(screen.getByLabelText('Timestamped Twitch link'))
  })
})

describe('public growth page content and metadata', () => {
  it('gives the real pages unique indexable self-canonicals', () => {
    for (const page of GROWTH_PAGES) expect(resolvePageMetadata(page.canonicalPath)).toMatchObject({ title: page.title, canonicalPath: page.canonicalPath, robots: page.robots })
    // The connector isn't open yet; every other page is for search.
    expect(GROWTH_PAGES.filter(page => page.robots !== 'index,follow').map(page => page.canonicalPath)).toEqual(['/docs/connector'])
    expect(new Set(GROWTH_PAGES.map(page => page.title)).size).toBe(GROWTH_PAGES.length)
    expect(resolvePageMetadata('/tools/nonexistent').robots).toBe('noindex,nofollow')
  })
  it('points the builder\'s old address at the guide it moved into', () => {
    const guide = GROWTH_PAGES.find(page => page.canonicalPath === '/guides/twitch-vod-timestamps')!
    expect(GROWTH_PAGES.map(page => page.canonicalPath as string)).not.toContain(TIMESTAMP_TOOL_PATH)
    expect(resolvePageMetadata(TIMESTAMP_TOOL_PATH)).toMatchObject({ title: guide.title, canonicalPath: guide.canonicalPath, robots: 'noindex,nofollow' })
  })
  it('shows a worked example matching the generated link and connects the next steps', () => {
    tool()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Create a Twitch VOD timestamp link')
    const example = screen.getByRole('figure')
    expect(example.textContent).toContain('1:23:45')
    build()
    const output = screen.getByLabelText<HTMLTextAreaElement>('Timestamped Twitch link')
    expect(output.readOnly).toBe(true)
    expect(example.textContent).toContain(new URL(output.value).search)
    expect(screen.getByRole('link', { name: /Find Twitch highlights/ }).getAttribute('href')).toBe('/guides/find-twitch-moments')
    expect(screen.getByRole('link', { name: /explore tracked channels/ }).getAttribute('href')).toBe('/analytics')
    expect(screen.getByRole('link', { name: /Browse Twitch stream recaps/ }).getAttribute('href')).toBe('/recaps')
  })
  it('opens the timestamps guide with the builder, before the explanations', () => {
    tool()
    const builder = screen.getByRole('button', { name: 'Build timestamp link' })
    const firstSection = screen.getAllByRole('heading', { level: 2 })[0]
    expect(builder.compareDocumentPosition(firstSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(document.getElementById('builder')).toBeTruthy()
  })
  it('walks one spike from the chart to a shared link', () => {
    render(<MemoryRouter><FindTwitchMomentsGuide /></MemoryRouter>)
    const page = document.querySelector('article')!.textContent!
    // One example, one count: the figure and the notes below it don't repeat the number.
    expect(page.match(/\b899\b/g)).toHaveLength(1)
    const example = screen.getByRole('heading', { name: 'Where would you start watching?' }).closest('.moments-guide__example')! as HTMLElement
    const steps = within(example).getAllByRole('listitem').map(step => step.textContent!)
    expect(steps).toHaveLength(4)
    // A spike is a jump, so the step gives the usual count and the peak.
    expect(steps[0]).toMatch(/xQc.*about 250 messages a minute to 899/)
    expect(steps[1]).toMatch(/gap/i)
    expect(steps[2]).toMatch(/few seconds off.*replay is gone/)
    expect(within(example).getByRole('link', { name: 'link builder' }).getAttribute('href')).toBe('/guides/twitch-vod-timestamps')
    // The ruler is decoration, so its meaning is written out.
    expect(within(example).getByRole('figure').textContent).toContain('not how busy chat was')
    // Chat counts can't say why people reacted.
    expect(page).not.toMatch(/what sparked it|setup for a joke|surprising play/)
  })
  it('explains the counts and connects the VOD workflow to the sample replay', () => {
    render(<MemoryRouter><FindTwitchMomentsGuide /></MemoryRouter>)
    const stats = screen.getByRole('heading', { name: 'How do I see Twitch chat activity minute by minute?' }).closest('section')!
    expect(stats.id).toBe('data-details')
    expect(stats.textContent).toContain('A gap means the measurement is missing')
    expect(stats.textContent).toMatch(/One person can send several messages/)
    expect(screen.getByText(/StreamPulse doesn’t edit clips automatically/)).toBeTruthy()
    expect(stats.textContent).toMatch(/only part of a stream was measured/)
    const review = screen.getByRole('heading', { name: 'How do I find highlights in a long Twitch VOD?' }).closest('section')!
    expect(review.id).toBe('review-moment')
    expect(review.textContent).toMatch(/Past streams.*Top moments.*expired Twitch VOD/)
    expect(screen.getByRole('link', { name: 'Watch the 20-second demo' }).getAttribute('href')).toBe('/#demo')
  })
  it('keeps the tracked-stream and local-bookmark limitations visible in the workflow guide', () => {
    render(<MemoryRouter><FindTwitchMomentsGuide /></MemoryRouter>)
    expect(screen.getByText(/won’t fill in streams we didn’t measure/)).toBeTruthy()
    expect(screen.getByText(/don’t follow you to another device/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'timestamp link builder' }).getAttribute('href')).toBe('/guides/twitch-vod-timestamps')
  })
  it('answers how long a VOD stays up once, straight after the form', () => {
    tool()
    const answer = screen.getByRole('heading', { name: 'How long does a Twitch VOD stay up?' })
    expect(screen.getAllByRole('heading', { level: 2 })[0]).toBe(answer)
    // The answer comes before the example figure, so a phone doesn't scroll past the figure to reach it.
    expect(document.getElementById('builder')!.nextElementSibling).toBe(answer)
    expect(answer.compareDocumentPosition(screen.getByRole('figure')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const page = document.querySelector('article')!.textContent!
    expect(page).toMatch(/Usually 7 days\. It’s 14 days for Affiliates and 60 for Partners, Prime and Turbo users\./)
    expect(page).toMatch(/past broadcasts were turned on before it started.*delete or restrict the video sooner/)
    expect(page).toMatch(/Saving the link doesn’t save the video.*doesn’t check that it still exists/)
    for (const once of [/\b7 days/g, /\b14 days/g, /Turbo/g, /past broadcasts were/g, /save the video/g]) expect(page.match(once), String(once)).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Twitch’s past broadcast rules' }).getAttribute('href')).toBe('https://help.twitch.tv/s/article/video-on-demand')
  })
  it('describes the guide the way its own page does', () => {
    expect(resolvePageMetadata('/guides/twitch-vod-timestamps')).toMatchObject({
      title: 'Twitch VOD Timestamp Link Maker | StreamPulse',
      description: 'Paste a Twitch VOD and a time to create a link that starts at that moment. See how long replays last and what to do if the video is gone.',
    })
    for (const page of GROWTH_PAGES) expect(page.description).not.toMatch(/[&<>]/)
  })
  it.each([['home', Landing], ['timestamps guide', TwitchVodTimestampsGuide], ['moments guide', FindTwitchMomentsGuide], ['recaps', Recaps]])('links to no draft page from the %s', (_name, Page) => {
    render(<MemoryRouter><Page /></MemoryRouter>)
    const paths = [...document.querySelectorAll('a[href]')].map(link => new URL(link.getAttribute('href')!, 'https://streampulse.stream').pathname)
    expect(paths.length).toBeGreaterThan(5)
    expect(paths.filter(path => /^\/(emotes|stream-times|chat-report)(\/|$)/.test(path))).toEqual([])
  })
})
