// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MomentMedia, MomentSignal, safeEmoteArtUrl, safePresentationUrl } from './MomentMedia.tsx'
import { MomentStats, MomentEmotes, emoteShare } from './MomentStats.tsx'
import { demoReference } from '../../../docs/pulse-extension/monetization-mockups/library-workflow/demoRepository.ts'
import { demoContexts } from '../../../docs/pulse-extension/monetization-mockups/library-workflow/demoContexts.ts'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let root: Root | undefined
let container: HTMLDivElement
async function render(node: ReactNode) {
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
  await act(async () => root!.render(node))
}
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.replaceChildren() })

describe('Moment media and statistics', () => {
  it('labels approximate frames and falls back to the clock on expired artwork', async () => {
    await render(<MomentMedia moment={demoReference} presentation={{ image: { url: 'https://example.com/frame.webp', sampledOffsetSeconds: 6130 } }} />)
    const img = container.querySelector('img')!
    expect(img.alt).toContain('near 1:42:10')
    expect(container.querySelector('.pl-media-clock')?.textContent).toBe('1:42:18')
    await act(async () => img.dispatchEvent(new Event('error')))
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('.pl-media-frame[data-empty] .pl-media-clock')?.textContent).toBe('1:42:18')
  })
  it('shows a list row without a frame as the same frame, the time chip in its corner and no status repeated', async () => {
    await render(<MomentMedia moment={demoReference} />)
    expect(container.querySelector('.pl-media-frame[data-empty] .pl-media-clock')?.textContent).toBe('1:42:18')
    expect(container.querySelector('.pl-media-none')?.textContent).toBe('No picture')
    expect(container.textContent).not.toContain('Preview image unavailable')
    await act(async () => root!.render(<MomentMedia moment={{ ...demoReference, availability: 'unavailable' }} />))
    // The row's chip says the replay may be gone; the frame does not repeat it.
    expect(container.textContent).not.toContain('Source unavailable')
    expect(container.querySelector('.pl-media-clock')?.textContent).toBe('1:42:18')
  })
  it('shows chat’s top emote when no frame was kept, and No picture when that fails too', async () => {
    const emote = { url: 'https://cdn.7tv.app/emote/01ABC/2x.webp', name: 'catJAM' }
    await render(<MomentMedia moment={demoReference} presentation={{ emote }} />)
    const img = container.querySelector<HTMLImageElement>('img.pl-media-emote')!
    expect(img.getAttribute('src')).toBe(emote.url)
    expect(img.alt).toContain('catJAM')
    expect(container.querySelector('.pl-media-frame')?.getAttribute('data-stand-in')).toBe('emote')
    expect(container.querySelector('.pl-media-none')).toBeNull()
    expect(container.querySelector('.pl-media-clock')?.textContent).toBe('1:42:18')
    await act(async () => img.dispatchEvent(new Event('error')))
    expect(container.querySelector('.pl-media-frame[data-empty] .pl-media-none')?.textContent).toBe('No picture')
  })
  it('prefers the kept frame over the emote, and ignores emote art from other hosts', async () => {
    await render(<MomentMedia moment={demoReference} presentation={{ image: { url: 'https://example.com/frame.webp', sampledOffsetSeconds: 6130 }, emote: { url: 'https://cdn.7tv.app/emote/01ABC/2x.webp', name: 'catJAM' } }} />)
    expect(container.querySelector('img.pl-media-emote')).toBeNull()
    expect(container.querySelector('img')?.getAttribute('src')).toBe('https://example.com/frame.webp')
    await act(async () => root!.render(<MomentMedia moment={demoReference} presentation={{ emote: { url: 'https://example.com/e.png', name: 'x' } }} />))
    expect(container.querySelector('.pl-media-none')?.textContent).toBe('No picture')
    expect(safeEmoteArtUrl('https://static-cdn.jtvnw.net/emoticons/v2/25/static/dark/2.0')).toBeDefined()
    expect(safeEmoteArtUrl('http://cdn.7tv.app/emote/a/2x.webp')).toBeUndefined()
  })
  it('rejects unsafe links and does not invent a baseline', async () => {
    for (const url of ['javascript:alert(1)', 'https://user:pass@example.com', 'http://example.com', 'broken']) expect(safePresentationUrl(url)).toBeUndefined()
    // No backend comparison, no line about it.
    await render(<MomentSignal />)
    expect(container.textContent).toBe('')
    await act(async () => root!.render(<MomentSignal presentation={{ signal: { label: '3.1× usual chat', basis: 'vs the stream median' } }} />))
    expect(container.textContent).toContain('3.1× usual chat')
  })
  it('uses a same-minute emote denominator and allows density above 100', async () => {
    expect(emoteShare(156, 520)).toBe('30.0%')
    expect(emoteShare(0, 520)).toBe('0.0%')
    for (const total of [null, 0, NaN, -1, 100]) expect(emoteShare(156, total)).toBeNull()
    const context = demoContexts.two
    if (context.kind !== 'ready') throw new Error('Missing fixture')
    await render(<MomentStats context={context.value} />)
    expect(container.textContent).toContain('125.0')
    expect(container.textContent).toContain('not a percentage of viewers')
  })
  it('preserves emote names, providers and counts on CDN failure', async () => {
    const context = demoContexts.two
    if (context.kind !== 'ready') throw new Error('Missing fixture')
    await render(<MomentEmotes context={context.value} />)
    const img = container.querySelector('img')!
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer')
    await act(async () => img.dispatchEvent(new Event('error')))
    expect(container.textContent).toContain('forsenPls')
    expect(container.textContent).toContain('7TV')
    expect(container.textContent).toContain('156 uses')
    expect(container.textContent).not.toContain('/min')
  })
  it('puts each emote on one line in Overview and leaves the measuring notes to Analysis', async () => {
    const context = demoContexts.two
    if (context.kind !== 'ready') throw new Error('Missing fixture')
    expect(emoteShare(156, 520, 0)).toBe('30%')
    await render(<><MomentStats context={context.value} compact /><MomentEmotes context={context.value} compact /></>)
    expect(container.querySelector('.pl-emote-usage')?.textContent).toBe('156 uses · 30%')
    for (const text of ['density', 'How these rates are measured', 'About emote usage']) expect(container.textContent).not.toContain(text)
  })
  it('keeps missing viewer counts unavailable, not zero', async () => {
    const context = demoContexts.one
    if (context.kind !== 'ready') throw new Error('Missing fixture')
    await render(<MomentStats context={context.value} />)
    expect(container.querySelector('dd')?.textContent).toBe('Not available')
  })
})
