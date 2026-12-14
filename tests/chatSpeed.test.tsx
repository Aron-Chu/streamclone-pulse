// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chatSpeed, createSpikeDetector, readEmote, readLines, seedChatSpeed, subscribeChatSeconds, subscribeChatSpeed } from '../src/content/chatSpeed.ts'
import { PulseBannerBackdrop } from '../src/ui/PulseBanner.tsx'
import { spikeLead, useSpikeNote } from '../src/ui/useChatSpeed.ts'
import { DEFAULT_PULSE_BANNER, addSpikeTally, getSpikeTally, normalizePulseSpikeEmotes, setPulseSpikeEmote } from '../src/shared/storage.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEKW = 'https://cdn.7tv.app/emote/01kekw/1x.webp'
const POG = 'https://static-cdn.jtvnw.net/emoticons/v2/88/default/dark/1.0'

/** Runs `perSecond` one second at a time; returns the speed after each. */
function feed(detector: ReturnType<typeof createSpikeDetector>, perSecond: number[], emotes: (second: number) => { name: string; src?: string }[] = () => []) {
  return perSecond.map((lines, second) => {
    detector.add(lines, emotes(second))
    return detector.tick(second * 1000)
  })
}

describe('the spike rules approved in the chat spike demo', () => {
  it('starts a spike at 2.5 times usual for two seconds, once chat has a usual speed', () => {
    const detector = createSpikeDetector()
    detector.seed(1)
    const out = feed(detector, [1, 1, 1, 6, 6, 6])
    expect(out.map(second => Boolean(second.spike))).toEqual([false, false, false, false, true, true])
    expect(out[4].started).toEqual({ at: 4000, leader: undefined })
    expect(out[5].started).toBeUndefined()
    // Lines a minute over the last three seconds.
    expect(out[5].perMinute).toBe(360)
  })

  it('starts nothing on a first look at a busy chat, before a seed or ten calm seconds', () => {
    const detector = createSpikeDetector()
    expect(feed(detector, [1, 1, 1, 8, 8, 8, 8]).some(second => second.spike)).toBe(false)
  })

  it('needs at least 1.5 lines a second, so a quiet chat doubling is no spike', () => {
    const detector = createSpikeDetector()
    detector.seed(0.3)
    expect(feed(detector, [0, 0, 0, 1, 1, 1, 1, 1]).some(second => second.spike)).toBe(false)
  })

  it('ends under 1.8 times usual for two seconds, then waits ten seconds before the next', () => {
    const detector = createSpikeDetector()
    detector.seed(1)
    const out = feed(detector, [1, 1, 1, 6, 6, 1, 1, 1, 1])
    expect(out.map(second => Boolean(second.spike))).toEqual([false, false, false, false, true, true, true, true, false])
    const after = feed(detector, [6, 6, 6, 6, 6, 6, 6, 6, 6])
    expect(after.some(second => second.spike)).toBe(false)
  })

  it('leaves out a pile bigger than four seconds of usual chat, as after a pause', () => {
    const detector = createSpikeDetector()
    detector.seed(1)
    expect(detector.add(9, [])).toBe(true)
    expect(detector.add(10, [])).toBe(false)
    detector.seed(5)
    expect(detector.add(19, [])).toBe(true)
    expect(detector.add(20, [])).toBe(false)
  })

  it('names the emote seen most in the last four seconds when it holds a third of them', () => {
    const led = createSpikeDetector()
    led.seed(1)
    const out = feed(led, [1, 1, 1, 6, 6], second => second >= 3 ? [{ name: 'KEKW', src: KEKW }, { name: 'KEKW', src: KEKW }, { name: 'Pog', src: POG }] : [])
    expect(out[4].spike?.leader).toEqual({ name: 'KEKW', src: KEKW })
    expect(spikeLead(out[4].spike!)).toBe('Spike · led by KEKW')

    const mixed = createSpikeDetector()
    mixed.seed(1)
    const names = ['a', 'b', 'c', 'd']
    const spread = feed(mixed, [1, 1, 1, 6, 6], second => second >= 3 ? names.map(name => ({ name })) : [])
    expect(spread[4].spike).toEqual({ at: 4000, leader: undefined })
    expect(spikeLead(spread[4].spike!)).toBe('Spike in chat')
  })
})

const line = (inner: string, cls = 'chat-line__message') => {
  const node = document.createElement('div')
  node.className = cls
  node.innerHTML = inner
  return node
}

describe('reading emotes from the chat Twitch already draws', () => {
  it('reads the name from alt text and the picture from a known emote CDN only', () => {
    const img = (attrs: string) => line(`<img ${attrs}>`).querySelector('img')!
    expect(readEmote(img(`alt="KEKW" src="${KEKW}"`))).toEqual({ name: 'KEKW', src: KEKW })
    expect(readEmote(img(`alt="Pog" srcset="${POG} 1x, https://static-cdn.jtvnw.net/emoticons/v2/88/default/dark/2.0 2x"`))).toEqual({ name: 'Pog', src: POG })
    // Denied: another host, plain http, a port, a data URL. The name still counts; no picture is kept.
    for (const src of ['https://evil.example/kekw.png', 'http://cdn.7tv.app/emote/x/1x.webp', 'https://cdn.7tv.app:8443/emote/x/1x.webp', 'data:image/png;base64,AAAA', 'javascript:alert(1)']) {
      expect(readEmote(img(`alt="KEKW" src="${src}"`))).toEqual({ name: 'KEKW' })
    }
    expect(readEmote(img(`alt="" src="${KEKW}"`))).toBeUndefined()
    expect(readEmote(img(`alt="${'x'.repeat(41)}" src="${KEKW}"`))).toBeUndefined()
  })

  it('counts Twitch, 7TV, BTTV and FFZ lines and their emotes, and nothing else', () => {
    const wrapped = document.createElement('div')
    wrapped.append(line('<img class="chat-line__message--emote" alt="LUL" src="https://static-cdn.jtvnw.net/emoticons/v2/425618/default/dark/1.0">'))
    const read = readLines([
      wrapped,
      line(`<img class="seventv-chat-emote" alt="OMEGALUL" src="${KEKW}">`, 'seventv-message'),
      line('<img class="bttv-emote" alt="catJAM" src="https://cdn.betterttv.net/emote/5f1b0186cf6d2144653d2970/1x">'),
      line('<img class="ffz-emote" alt="monkaS" src="https://cdn.frankerfacez.com/emote/130762/1">'),
      // A badge is a picture in the line, not an emote.
      line('<img class="chat-badge" alt="Subscriber" src="https://static-cdn.jtvnw.net/badges/v1/x/1">'),
      // A notice is not a chat line.
      line('Welcome to the chat room!', 'chat-line__status'),
    ])
    expect(read.lines).toBe(5)
    expect(read.emotes.map(emote => emote.name)).toEqual(['LUL', 'OMEGALUL', 'catJAM', 'monkaS'])
  })
})

describe('watching one channel at a time', () => {
  let hidden = false
  beforeEach(() => {
    vi.useFakeTimers()
    hidden = false
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
    document.body.innerHTML = '<div class="seventv-chat-list"></div>'
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })
  const list = () => document.querySelector('.seventv-chat-list')!
  async function say(count: number, emote = '') {
    for (let i = 0; i < count; i++) list().append(line(emote, 'seventv-message'))
    await Promise.resolve()
  }
  const second = async (count: number, emote = '') => { await say(count, emote); vi.advanceTimersByTime(1000) }

  it('reads while something listens, per channel, and stops when the last listener leaves', async () => {
    const listener = vi.fn()
    const stop = subscribeChatSpeed('alpha', listener, document)
    await second(2, `<img class="seventv-chat-emote" alt="KEKW" src="${KEKW}">`)
    await second(2)
    expect(chatSpeed('alpha')?.perMinute).toBe(120)
    expect(chatSpeed('beta')).toBeUndefined()
    expect(listener).toHaveBeenCalled()
    stop()
    listener.mockClear()
    await second(5)
    expect(listener).not.toHaveBeenCalled()
    // Another channel starts over.
    const next = subscribeChatSpeed('beta', () => {}, document)
    expect(chatSpeed('alpha')).toBeUndefined()
    next()
  })

  it('hands each second the lines it read, in order, for Chant now (widget-ideas ★N3)', async () => {
    const got: Element[][] = []
    const stop = subscribeChatSeconds('delta', second => got.push(second.added ?? []))
    vi.advanceTimersByTime(1000)
    list().append(line('first', 'seventv-message'), line('second', 'seventv-message'))
    await Promise.resolve()
    vi.advanceTimersByTime(1000)
    vi.advanceTimersByTime(1000)
    expect(got.map(nodes => nodes.map(node => node.textContent))).toEqual([[], ['first', 'second'], []])
    stop()
  })

  it('does not count lines Twitch piles up while the tab is hidden', async () => {
    const stop = subscribeChatSpeed('gamma', () => {}, document)
    seedChatSpeed(1)
    for (let i = 0; i < 3; i++) await second(1)
    hidden = true
    // Each batch is under the pile guard, so only the hidden-tab rule keeps these out.
    for (let i = 0; i < 3; i++) await second(8)
    hidden = false
    for (let i = 0; i < 3; i++) await second(1)
    expect(chatSpeed('gamma')?.spike).toBeUndefined()
    expect(chatSpeed('gamma')?.perMinute).toBe(60)
    stop()
  })

  it('plays a Supporter celebration when their emote leads a live spike, once', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const draw = (emote: string) => act(async () => root.render(
      <PulseBannerBackdrop value={{ ...DEFAULT_PULSE_BANNER, mode: 'still' }} perks chat="delta" celebrate={{ emote, kind: 'burst' }} />))
    await draw('KEKW')
    seedChatSpeed(1)
    const kekw = `<img class="seventv-chat-emote" alt="KEKW" src="${KEKW}">`
    for (let i = 0; i < 3; i++) await act(() => second(1))
    for (let i = 0; i < 2; i++) await act(() => second(6, kekw))
    const fx = host.querySelector('.pulse-spike-fx')
    expect(fx?.getAttribute('data-kind')).toBe('burst')
    expect([...fx!.querySelectorAll('img')].map(img => img.getAttribute('src'))).toEqual(Array(12).fill(KEKW))
    expect(fx!.querySelector('img')!.getAttribute('alt')).toBe('')
    // Drawn again mid-spike (a panel view switch), it does not play twice.
    await act(async () => root.render(<div />))
    await draw('KEKW')
    expect(host.querySelector('.pulse-spike-fx')).toBeNull()
    // Another emote's spike, or none, plays nothing.
    await draw('Pog')
    expect(host.querySelector('.pulse-spike-fx')).toBeNull()
    act(() => root.unmount())
  })

  it('plays nothing for a Supporter whose backdrop is off, or anyone else', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    seedChatSpeed(1)
    await act(async () => root.render(<>
      <PulseBannerBackdrop value={{ ...DEFAULT_PULSE_BANNER, mode: 'off' }} perks chat="epsilon" celebrate={{ emote: 'KEKW', kind: 'rain' }} />
      <PulseBannerBackdrop value={{ ...DEFAULT_PULSE_BANNER, mode: 'afterglow' }} perks={false} chat="epsilon" celebrate={{ emote: 'KEKW', kind: 'rain' }} />
    </>))
    seedChatSpeed(1)
    const kekw = `<img class="seventv-chat-emote" alt="KEKW" src="${KEKW}">`
    for (let i = 0; i < 3; i++) await act(() => second(1))
    for (let i = 0; i < 2; i++) await act(() => second(6, kekw))
    expect(chatSpeed('epsilon')?.spike?.leader?.name).toBe('KEKW')
    expect(host.querySelector('.pulse-spike-fx')).toBeNull()
    act(() => root.unmount())
  })
})

describe('spike emotes and spike counts are kept on this computer', () => {
  let sync: Record<string, unknown>
  let local: Record<string, unknown>
  beforeEach(() => {
    sync = {}
    local = {}
    const area = (store: () => Record<string, unknown>) => ({
      get: vi.fn(async (key: string) => (key in store() ? { [key]: store()[key] } : {})),
      set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(store(), structuredClone(items)) }),
    })
    vi.stubGlobal('chrome', { runtime: { id: 'test-extension' }, storage: { sync: area(() => sync), local: area(() => local) } })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('keeps one emote and celebration per channel, and drops anything malformed', async () => {
    expect(normalizePulseSpikeEmotes({
      good: { emote: ' KEKW ', kind: 'glow' },
      'Bad Login': { emote: 'KEKW', kind: 'rain' },
      long: { emote: 'x'.repeat(41), kind: 'rain' },
      kind: { emote: 'Pog', kind: 'fireworks' },
      blank: { emote: '  ', kind: 'rain' },
    })).toEqual({ good: { emote: 'KEKW', kind: 'glow' } })
    expect(normalizePulseSpikeEmotes(['nope'])).toEqual({})
    expect(await setPulseSpikeEmote('alpha', { emote: 'KEKW', kind: 'rain' })).toEqual({ alpha: { emote: 'KEKW', kind: 'rain' } })
    expect(await setPulseSpikeEmote('beta', { emote: 'Pog', kind: 'burst' })).toEqual({ beta: { emote: 'Pog', kind: 'burst' }, alpha: { emote: 'KEKW', kind: 'rain' } })
    expect(await setPulseSpikeEmote('alpha', null)).toEqual({ beta: { emote: 'Pog', kind: 'burst' } })
    // At most 40 channels, newest kept.
    for (let i = 0; i < 45; i++) await setPulseSpikeEmote(`chan${i}`, { emote: 'KEKW', kind: 'rain' })
    const kept = normalizePulseSpikeEmotes(sync.pulseSpikeEmotes)
    expect(Object.keys(kept)).toHaveLength(40)
    expect(kept.chan44).toBeDefined()
    expect(kept.beta).toBeUndefined()
  })

  it('counts each spike once per stream, and starts over on a new stream', async () => {
    await addSpikeTally('alpha', 's1', 1000, 'KEKW')
    await addSpikeTally('alpha', 's1', 1000, 'KEKW')
    await addSpikeTally('alpha', 's1', 20_000)
    await addSpikeTally('alpha', 's1', 40_000, 'KEKW')
    expect(await getSpikeTally('alpha')).toEqual({ stream: 's1', spikes: 3, led: { KEKW: 2 }, last: 40_000 })
    await addSpikeTally('alpha', 's2', 50_000, 'Pog')
    expect(await getSpikeTally('alpha')).toEqual({ stream: 's2', spikes: 1, led: { Pog: 1 }, last: 50_000 })
  })

  it('says how many spikes you were there for, on that stream only', async () => {
    await addSpikeTally('alpha', 's1', 1000, 'KEKW')
    await addSpikeTally('alpha', 's1', 20_000, 'KEKW')
    await addSpikeTally('alpha', 's1', 40_000)
    await addSpikeTally('beta', 's9', 1000)
    const notes: Record<string, string | undefined> = {}
    function Note({ login, stream }: { login: string; stream: string }) {
      notes[`${login}/${stream}`] = useSpikeNote(login, stream)
      return null
    }
    const root = createRoot(document.createElement('div'))
    await act(async () => root.render(<><Note login="alpha" stream="s1" /><Note login="beta" stream="s9" /><Note login="alpha" stream="s0" /></>))
    expect(notes).toEqual({ 'alpha/s1': 'You were there for 3 spikes, 2 led by KEKW.', 'beta/s9': 'You were there for 1 spike.', 'alpha/s0': undefined })
    act(() => root.unmount())
  })
})
