import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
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
    expect(screen.getByRole('alert').textContent).toContain('past-broadcast')
    expect(document.activeElement).toBe(screen.getByLabelText('Twitch VOD link or video ID'))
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
    for (const page of GROWTH_PAGES) expect(resolvePageMetadata(page.canonicalPath)).toMatchObject({ title: page.title, canonicalPath: page.canonicalPath, robots: 'index,follow' })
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
  it('explains the measured examples and connects the VOD workflow to the sample replay', () => {
    render(<MemoryRouter><FindTwitchMomentsGuide /></MemoryRouter>)
    const stats = screen.getByRole('heading', { name: 'How do I see Twitch chat activity minute by minute?' }).closest('section')!
    expect(stats.id).toBe('data-details')
    expect(stats.textContent).toContain('A gap means the measurement is missing')
    expect(screen.getByText(/xQc.*FASTER emote 132 times/)).toBeTruthy()
    expect(stats.textContent).toMatch(/132 uses of FASTER.*same viewer/)
    expect(screen.getByText(/StreamPulse doesn’t edit clips automatically/)).toBeTruthy()
    expect(stats.textContent).toMatch(/partial recap of IShowSpeed/)
    const review = screen.getByRole('heading', { name: 'How do I find highlights in a long Twitch VOD?' }).closest('section')!
    expect(review.id).toBe('review-moment')
    expect(review.textContent).toMatch(/Past streams.*Top moments.*expired Twitch VOD/)
    expect(screen.getByRole('link', { name: 'Try the interactive demo' }).getAttribute('href')).toBe('/#demo')
  })
  it('keeps the tracked-stream and local-bookmark limitations visible in the workflow guide', () => {
    render(<MemoryRouter><FindTwitchMomentsGuide /></MemoryRouter>)
    expect(screen.getByText(/does not reconstruct missing history/)).toBeTruthy()
    expect(screen.getByText(/not a cross-device backup/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'timestamp link builder' }).getAttribute('href')).toBe('/guides/twitch-vod-timestamps')
  })
  it('explains retention, alignment and restrictions with official source links', () => {
    render(<MemoryRouter><TwitchVodTimestampsGuide /></MemoryRouter>)
    expect(screen.getByText('7 days for most broadcasters.')).toBeTruthy()
    expect(screen.getByText('14 days for Affiliates.')).toBeTruthy()
    expect(screen.getByText('60 days for Partners, Prime and Turbo users.')).toBeTruthy()
    expect(screen.getByText(/doesn’t restore deleted replays/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Twitch’s on-demand content guide' }).getAttribute('href')).toBe('https://help.twitch.tv/s/article/video-on-demand')
  })
})
