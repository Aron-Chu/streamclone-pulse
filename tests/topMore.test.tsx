// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { reactionLeadInOffset, type LiveHeatPoint } from '@streampulse/pulse-core'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gameLive } from '../src/background/hubSnapshot.ts'
import { HOSTED_CHUNK_FILES, injectHostedChunk } from '../src/background/injectChunk.ts'
import { MESSAGE_SENDER_SCOPE } from '../src/background/pulseBroadcastTargets.ts'
import type { ChatSecond } from '../src/content/chatSpeed.ts'
import { AWAY_LINE_KEY } from '../src/shared/awayLine.ts'
import { CHANT_LINE_KEY, CHAT_VOTE_KEY } from '../src/shared/chantLine.ts'
import type { HubLive } from '../src/shared/hubSnapshot.ts'
import type { PulsePayload } from '../src/shared/messages.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { TOP_MORE_SHARED_MODULES } from '../src/shared/topMoreContract.ts'
import { TOP_SLOT_SHARED_MODULES } from '../src/shared/topSlotContract.ts'
import { Away, Chant, Next, Vote } from '../src/ui/topSlot/TopMore.tsx'
import { AWAY_MS, awayLine, biggest, CHANT_MIN, chantEmotes, chantParts, chantRun, chantText as textOf, chatVote, clock, gameOf, nextMoment } from '../src/ui/topSlot/topMoreModel.ts'
import { contentScriptModules } from './helpers/contentGraph.ts'

// The top's smaller widgets (board widget-ideas ★N1-N4), content/top-more.js.
// Every channel, chat line and moment here is a test sample.

const bridge = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('../src/content/bridge.ts', () => ({ sendBackgroundMessage: bridge.send }))
const chat = vi.hoisted(() => ({ listener: null as null | ((second: ChatSecond) => void), login: '' }))
vi.mock('../src/content/chatSpeed.ts', () => ({
  subscribeChatSeconds: (login: string, listener: (second: ChatSecond) => void) => {
    chat.listener = listener
    chat.login = login
    return () => { chat.listener = null }
  },
}))
const vod = vi.hoisted(() => ({ playhead: null as null | { seconds: number; paused: boolean } }))
vi.mock('../src/hooks/useVodPlayhead.ts', async importOriginal => ({
  ...await importOriginal<typeof import('../src/hooks/useVodPlayhead.ts')>(),
  useVodPlayhead: () => vod.playhead,
}))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MIN = 60_000
const START = Date.parse('2026-12-07T10:00:00Z')

const point = (offsetSeconds: number, extra: Partial<LiveHeatPoint> = {}): LiveHeatPoint => ({
  minuteTs: new Date(START + offsetSeconds * 1000).toISOString(), offsetSeconds, score: 1, estimated: false,
  reason: 'chat_spike', reasonLabel: 'Chat spike', chatCount: 10, emoteCount: 0, topEmotes: [], collecting: false, ...extra,
} as LiveHeatPoint)
const payload = (extra: Partial<PulsePayload> = {}): PulsePayload => ({ startedAt: '2026-12-07T10:00:00Z', ...extra } as PulsePayload)
const hub = (login: string, viewers: number, category = 'Grand Theft Auto V'): HubLive => ({ login, displayName: login[0].toUpperCase() + login.slice(1), category, viewers })
const chantText = (node: Element): string => textOf(chantParts(node))
const KEKW = 'https://cdn.7tv.app/emote/kekw/2x.webp'
const message = (body: string, cls = 'chat-line__message'): Element => {
  const node = document.createElement('div')
  node.className = cls
  node.innerHTML = cls === 'seventv-message'
    ? `<span class="seventv-chat-message-body-text">${body}</span>`
    : `<span data-a-target="chat-line-message-body">${body}</span>`
  return node
}

describe('what the smaller widgets show', () => {
  it('reads a chat line as typed, emotes by name, and nothing a chat effect drew', () => {
    expect(chantText(message('W <img class="chat-line__message--emote" alt="KEKW">'))).toBe('W KEKW')
    expect(chantText(message('<img class="seventv-chat-emote" alt="OMEGALUL"> go', 'seventv-message'))).toBe('OMEGALUL go')
    expect(chantText(message('LETS GO<span class="sp-fx" aria-hidden="true">LETS GO</span>'))).toBe('LETS GO')
    // The invisible character chat tools add to a repeat is not part of the message.
    expect(chantText(message(`W ${String.fromCodePoint(0xe0000)}`))).toBe('W')
    expect(chantText(message(`W${String.fromCharCode(0x34f)}`))).toBe('W')
    const removed = message('W')
    removed.classList.add('chat-line__message--deleted')
    expect(chantText(removed)).toBe('')
    expect(chantText(document.createElement('div'))).toBe('')
  })

  it('draws an emote chant as its emotes, each once, and leaves anything with words or no picture to the chat bubble', () => {
    const emote = (alt: string, src = KEKW) => `<img class="chat-line__message--emote" alt="${alt}" src="${src}">`
    expect(chantEmotes(chantParts(message(`${emote('KEKW')} ${emote('KEKW')} ${emote('Pog')}`)))).toEqual([{ name: 'KEKW', src: KEKW }, { name: 'Pog', src: KEKW }])
    expect(chantEmotes(chantParts(message(`W ${emote('KEKW')}`)))).toBeNull()
    // Only a known emote CDN's picture is ever drawn.
    expect(chantEmotes(chantParts(message(emote('KEKW', 'https://example.com/kekw.webp'))))).toBeNull()
    expect(chantEmotes(chantParts(message('LETS GO')))).toBeNull()
  })

  it('counts 1s and 2s as a vote once enough come from both sides, by each viewer\'s last one, until they stop', () => {
    const said = (who: string, body: string): Element => {
      const node = message(body)
      node.insertAdjacentHTML('afterbegin', `<span class="chat-author__display-name">${who}</span>`)
      return node
    }
    const vote = chatVote()
    // Six 1s and one 2: too few, and one side is a single line.
    expect(vote([..."abcdef"].map(who => said(who, '1')).concat(said('g', '2')), 0)).toBeNull()
    // A second 2 starts it, with those before it counted.
    expect(vote([said('h', '2 2')], 1_000)).toEqual({ ones: 6, twos: 2 })
    // a changes sides; b says it again; "12" and words are not votes.
    expect(vote([said('a', '2'), said('b', '111'), said('i', '12'), said('j', 'gg')], 2_000)).toEqual({ ones: 5, twos: 3 })
    // Votes stop: it goes 15 s after the last few, and the next one starts from nothing.
    expect(vote([], 14_000)).toEqual({ ones: 5, twos: 3 })
    expect(vote([], 17_500)).toBeNull()
    expect(vote([said('a', '1')], 18_000)).toBeNull()
  })

  it('does not take a chant of 1s, or a few 1s and 2s among other chat, for a vote', () => {
    const ones = chatVote()
    expect(ones(Array.from({ length: 20 }, () => message('1')), 0)).toBeNull()
    const few = chatVote()
    const lines = [...Array.from({ length: 40 }, () => message('hello')), ...Array.from({ length: 5 }, () => message('1')), ...Array.from({ length: 5 }, () => message('2'))]
    expect(few(lines, 0)).toBeNull()
  })

  it('counts identical messages in a row, any case, and breaks on anything else', () => {
    const run = chantRun()
    expect(['W', 'w', 'W'].map(text => run(text).n)).toEqual([1, 2, 3])
    expect(run('W').text).toBe('W')
    expect(run('L')).toEqual({ text: 'L', n: 1 })
    expect(run('')).toEqual({ text: '', n: 0 })
    expect(run('L').n).toBe(1)
    expect(CHANT_MIN).toBe(3)
  })

  it('ranks spikes as Top moments does: hello and goodbye spam last, then the score', () => {
    const a = point(100, { reactionScore: 4 })
    const b = point(200, { reactionScore: 9 })
    const edge = point(300, { reactionScore: 99, streamEdge: 'opening' })
    expect(biggest([a, edge, b])).toBe(b)
    expect(biggest([edge])).toBe(edge)
    expect(biggest([])).toBeUndefined()
  })

  it('says how many spikes came while you were away, waits for the panel to catch up, else says the tab slept', () => {
    const left = START + 2 * 3600_000
    const back = left + 12 * MIN
    const spikes = [point(7_000), point(7_500, { reactionScore: 5 }), point(7_700, { reactionScore: 9 }), point(7_600, { streamEdge: 'closing' })]
    expect(awayLine(left, left + AWAY_MS - 1, payload({ currentOffsetSeconds: 9_000 }), spikes, false)).toBeNull()
    expect(awayLine(left, back, payload({ currentOffsetSeconds: 7_200 }), spikes, false)).toBe('wait')
    expect(awayLine(left, back, payload({ currentOffsetSeconds: 7_200 }), spikes, true)).toEqual({ asleep: 12 })
    expect(awayLine(left, back, payload({ currentOffsetSeconds: 7_920 }), spikes, false)).toEqual({ n: 2, best: spikes[2] })
    expect(awayLine(left, back, payload({ currentOffsetSeconds: 7_920 }), [point(7_000)], false)).toBeNull()
    expect(awayLine(left, back, payload({ startedAt: undefined, currentOffsetSeconds: 7_920 }), spikes, false)).toBeNull()
  })

  it('finds the next moment ahead of the replay, hello and goodbye spam left out', () => {
    const near = point(600)
    const spikes = [point(100), near, point(300, { streamEdge: 'closing' }), point(2_000)]
    const next = nextMoment(spikes, 200)!
    expect(next.point).toBe(near)
    expect(next.label).toBe('chat spike')
    expect(next.in).toBe(reactionLeadInOffset(near, 5) - 200)
    expect(nextMoment(spikes, 5_000)).toBeNull()
  })

  it('writes a clock and the game being played', () => {
    expect(clock(192)).toBe('3:12')
    expect(clock(3_725)).toBe('1:02:05')
    expect(clock(-4)).toBe('0:00')
    expect(gameOf(payload({ games: [{ gameName: 'Just Chatting' }, { gameName: 'Grand Theft Auto V' }], category: 'Other' } as Partial<PulsePayload>))).toBe('Grand Theft Auto V')
    expect(gameOf(payload({ category: ' Grand Theft Auto V ' }))).toBe('Grand Theft Auto V')
    expect(gameOf(undefined)).toBeNull()
  })

  it('lists the same game from the hub, busiest first, without the channel being watched', () => {
    const live = [hub('a', 10), hub('caedrel', 99), hub('b', 50, 'grand theft auto v'), hub('c', 70, 'Just Chatting')]
    expect(gameLive(live, ' Grand Theft Auto V', 'caedrel').map(row => row.login)).toEqual(['b', 'a'])
  })
})

describe('content/top-more.js', () => {
  it('injects the fixed script into the sender’s own tab, and takes a game name and at most one channel', async () => {
    const executeScript = vi.fn(async () => [])
    expect(HOSTED_CHUNK_FILES.TOP_MORE_SCRIPT).toBe('content/top-more.js')
    expect(await injectHostedChunk({ executeScript }, { id: 'ext', frameId: 0, tab: { id: 3 } as chrome.tabs.Tab }, 'TOP_MORE_SCRIPT')).toBe(true)
    expect(executeScript).toHaveBeenCalledWith({ target: { tabId: 3, frameIds: [0] }, world: 'ISOLATED', files: ['content/top-more.js'] })
    expect(parseBackgroundRequest({ type: 'TOP_MORE_SCRIPT' })).toEqual({ type: 'TOP_MORE_SCRIPT' })
    expect(parseBackgroundRequest({ type: 'TOP_MORE_SCRIPT', files: ['evil.js'] })).toBeNull()
    expect(parseBackgroundRequest({ type: 'GAME_LIVE', category: ' Grand Theft Auto V ' })).toEqual({ type: 'GAME_LIVE', category: 'Grand Theft Auto V' })
    expect(parseBackgroundRequest({ type: 'GAME_LIVE', category: 'Grand Theft Auto V', login: 'Caedrel' })).toEqual({ type: 'GAME_LIVE', category: 'Grand Theft Auto V', login: 'caedrel' })
    expect(parseBackgroundRequest({ type: 'GAME_LIVE', category: 'x', login: ['a', 'b'] })).toBeNull()
    expect(parseBackgroundRequest({ type: 'GAME_LIVE', category: '' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'GAME_LIVE', category: 'x'.repeat(201) })).toBeNull()
    expect(parseBackgroundRequest({ type: 'GAME_LIVE', category: 'x', list: ['a'] })).toBeNull()
    for (const type of ['TOP_MORE_SCRIPT', 'GAME_LIVE'] as const) expect(MESSAGE_SENDER_SCOPE[type]).toBe('twitch-any')
  })

  it('stays out of the content script and top-slot.js, and takes only what the top’s host hands over', () => {
    const graph = contentScriptModules()
    expect(graph.filter(file => /TopMore\.tsx|topMoreModel\.ts|content\/topMore\.ts/.test(file))).toEqual([])
    const topSlot = readFileSync(resolve(root, 'src/ui/topSlot/TopSlot.tsx'), 'utf8')
    expect(topSlot).not.toMatch(/from '\.\/TopMore\.tsx'|from '\.\/topMoreModel\.ts'/)
    for (const [file, names] of Object.entries(TOP_MORE_SHARED_MODULES)) {
      expect(TOP_SLOT_SHARED_MODULES).toHaveProperty([file])
      expect((TOP_SLOT_SHARED_MODULES as Record<string, Record<string, string>>)[file]).toMatchObject(names)
    }
  })

  const chunkPath = resolve(root, 'dist/content/top-more.js')
  const topPath = resolve(root, 'dist/content/top-slot.js')
  it.skipIf(!existsSync(chunkPath) || !existsSync(topPath))('in a build, top-more.js takes React from the top and neither top-slot.js nor twitch.js carries it', () => {
    const chunk = readFileSync(chunkPath, 'utf8')
    expect(chunk).toContain('__pulseTopSlotHost')
    expect(chunk).toContain('pulse-away')
    expect(chunk.includes('react.transitional.element')).toBe(false)
    expect(readFileSync(topPath, 'utf8')).not.toContain('pulse-away')
    expect(readFileSync(resolve(root, 'dist/content/twitch.js'), 'utf8')).not.toContain('pulse-away')
  })
})

describe('the smaller widgets on the top', () => {
  let host: HTMLDivElement
  let view: Root
  let sync: Record<string, unknown>
  let hidden: ReturnType<typeof vi.spyOn>

  const flush = async (): Promise<void> => {
    for (let i = 0; i < 4; i++) await act(async () => { await Promise.resolve() })
  }
  const draw = async (node: ReactNode): Promise<void> => {
    await act(async () => { view.render(<div className="pulse-top">{node}</div>) })
    await flush()
  }
  const click = async (el: Element | null): Promise<void> => {
    await act(async () => { (el as HTMLElement).click() })
    await flush()
  }
  const tick = async (ms: number): Promise<void> => {
    await act(async () => { vi.advanceTimersByTime(ms) })
    await flush()
  }
  const text = (selector: string): string | null | undefined => host.querySelector(selector)?.textContent

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(START + 2 * 3600_000)
    hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    sync = {}
    vi.stubGlobal('chrome', { storage: {
      sync: { get: vi.fn(async (key: string) => ({ [key]: sync[key] })) },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    } })
    host = document.createElement('div')
    document.body.append(host)
    view = createRoot(host)
  })

  afterEach(() => {
    act(() => view.unmount())
    host.remove()
    bridge.send.mockReset()
    chat.listener = null
    vod.playhead = null
    hidden.mockRestore()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  describe('Chat\'s chanting (★N3, over the emote tile)', () => {
    const second = async (...lines: Element[]): Promise<void> => {
      await act(async () => { chat.listener!({ perMinute: 60, emotes: [], added: lines }) })
      await flush()
    }

    it('is not there without a chant, shows one of three or more in a row, and never cuts its count', async () => {
      await draw(<Chant chat="caedrel" />)
      expect(chat.login).toBe('caedrel')
      expect(host.querySelector('.pulse-chant')).toBeNull()
      expect(host.textContent).toBe('')
      await second(message('W'), message('w'))
      expect(host.querySelector('.pulse-chant')).toBeNull()
      await second(message('W'))
      expect(text('.pulse-chant .pulse-sr-only')?.trim()).toBe('Chat is chanting W')
      expect(text('.pulse-chant-say')).toBe('W')
      expect(text('.pulse-chant b')).toBe('×3')
      const long = 'OMEGALUL '.repeat(12).trim()
      await second(...Array.from({ length: 38 }, () => message(long)))
      expect(text('.pulse-chant-say')).toBe(long)
      expect(host.querySelector('.pulse-chant')!.getAttribute('title')).toBe(long)
      expect(text('.pulse-chant b')).toBe('×38')
    })

    it('shows the emote itself, never its name, for a chant of one', async () => {
      await draw(<Chant chat="caedrel" Emote={({ emote, size }) => <img alt={emote.name} src={emote.src} width={size} />} />)
      const line = () => message(`<img class="chat-line__message--emote" alt="KEKW" src="${KEKW}">`)
      await second(line(), line(), line(), line())
      expect(host.querySelectorAll('.pulse-chant img')).toHaveLength(1)
      expect(host.querySelector('.pulse-chant img')!.getAttribute('src')).toBe(KEKW)
      expect(host.querySelector('.pulse-chant-say')).toBeNull()
      expect(text('.pulse-chant b')).toBe('×4')
      expect(text('.pulse-chant .pulse-top-fit')).toBe('in a row')
    })

    it('is not there, and reads no chat, with its switch off (★H1)', async () => {
      sync[CHANT_LINE_KEY] = false
      await draw(<Chant chat="caedrel" />)
      expect(chat.listener).toBeNull()
      expect(host.querySelector('.pulse-chant')).toBeNull()
      // It follows the switch while shown, and stops following it when it goes.
      const storage = (globalThis as unknown as { chrome: { storage: { onChanged: { addListener: ReturnType<typeof vi.fn>; removeListener: ReturnType<typeof vi.fn> } } } }).chrome.storage.onChanged
      const listener = storage.addListener.mock.calls.at(-1)![0]
      await draw(null)
      expect(storage.removeListener).toHaveBeenCalledWith(listener)
    })

    it('is on when the switch cannot be read, as it is by default', async () => {
      vi.stubGlobal('chrome', { storage: {
        sync: { get: vi.fn(async () => { throw new Error('storage gone') }) },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      } })
      await draw(<Chant chat="caedrel" />)
      expect(chat.login).toBe('caedrel')
      expect(chat.listener).not.toBeNull()
    })

    it('is not there without a channel to read', async () => {
      await draw(<Chant />)
      expect(chat.listener).toBeNull()
      expect(host.querySelector('.pulse-chant')).toBeNull()
    })

    it('keeps a chant ten seconds after it breaks, then it is gone', async () => {
      await draw(<Chant chat="caedrel" />)
      await second(message('W'), message('W'), message('W'))
      await tick(1_000)
      await second(message('hello'))
      expect(text('.pulse-chant-say')).toBe('W')
      expect(text('.pulse-chant b')).toBe('×3')
      await tick(8_000)
      await second(message('again'))
      expect(host.querySelector('.pulse-chant')).not.toBeNull()
      await tick(1_000)
      await second(message('more'))
      expect(host.querySelector('.pulse-chant')).toBeNull()
    })

    it('is gone when no chat has been read for three seconds, and comes back with chat', async () => {
      await draw(<Chant chat="caedrel" />)
      await second(message('W'), message('W'), message('W'))
      expect(host.querySelector('.pulse-chant')).not.toBeNull()
      await tick(3_000)
      expect(host.querySelector('.pulse-chant')).toBeNull()
      expect(host.textContent).toBe('')
      await second(message('back'))
      expect(text('.pulse-chant-say')).toBe('W')
      expect(text('.pulse-chant b')).toBe('×3')
    })
  })

  describe('Chat\'s voting', () => {
    const vote = [...Array.from({ length: 8 }, () => message('1')), ...Array.from({ length: 5 }, () => message('2'))]
    const second = async (lines: Element[]): Promise<void> => {
      await act(async () => { chat.listener!({ perMinute: 60, emotes: [], added: lines }) })
      await flush()
    }

    it('shows each side\'s share, adding up to 100%, and says it in words', async () => {
      await draw(<Vote chat="caedrel" />)
      await second([message('hello')])
      expect(host.textContent).toBe('')
      await second(vote)
      expect(text('.pulse-vote')).toBe('162%238%')
      expect(host.querySelector('.pulse-vote')!.getAttribute('aria-label')).toBe('Chat is voting: 1, 62%. 2, 38%.')
    })

    it('reads no chat with its switch off', async () => {
      sync[CHAT_VOTE_KEY] = false
      await draw(<Vote chat="caedrel" />)
      expect(chat.listener).toBeNull()
    })
  })

  describe('While you were away (★N1)', () => {
    const spikes = [point(7_000), point(7_500, { reactionScore: 5 }), point(7_700, { reactionScore: 9 })]
    const before = payload({ currentOffsetSeconds: 7_200 })
    const after = payload({ currentOffsetSeconds: 7_920 })

    const leave = async (onJump = vi.fn(), minutes = 12): Promise<typeof onJump> => {
      // Each absence starts two hours into the sample stream, whatever ran before.
      vi.setSystemTime(START + 2 * 3600_000)
      hidden.mockReturnValue(true)
      await draw(<Away payload={before} spikes={spikes} onJump={onJump} />)
      await tick(minutes * MIN)
      hidden.mockReturnValue(false)
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
      await flush()
      return onJump
    }

    it('counts the spikes missed once the panel catches up, and Show jumps to the biggest', async () => {
      const onJump = await leave()
      expect(host.querySelector('.pulse-away')).toBeNull()
      await draw(<Away payload={after} spikes={spikes} onJump={onJump} />)
      expect(text('.pulse-away')).toBe('2 spikeswhile you were awayShow×')
      expect(host.querySelector('.pulse-away')!.getAttribute('role')).toBe('status')
      await click([...host.querySelectorAll('.pulse-away button')].find(button => button.textContent === 'Show')!)
      expect(onJump).toHaveBeenCalledWith(spikes[2])
      expect(host.querySelector('.pulse-away')).toBeNull()
    })

    it('leaves after 30 seconds, or on ×', async () => {
      await leave()
      await draw(<Away payload={after} spikes={spikes} onJump={vi.fn()} />)
      await tick(29_000)
      expect(host.querySelector('.pulse-away')).not.toBeNull()
      await tick(1_000)
      expect(host.querySelector('.pulse-away')).toBeNull()
      act(() => view.unmount())
      view = createRoot(host)
      await leave()
      await draw(<Away payload={after} spikes={spikes} onJump={vi.fn()} />)
      await click(host.querySelector('.pulse-away-x'))
      expect(host.querySelector('.pulse-away')).toBeNull()
    })

    it('says the tab was asleep when the panel’s figures never reach the return', async () => {
      await leave()
      await tick(60_000)
      expect(text('.pulse-away')).toBe('The tab was asleep for 12 min×')
    })

    it('shows nothing under five minutes away, when nothing happened, or when switched off', async () => {
      await leave(vi.fn(), 4)
      await draw(<Away payload={after} spikes={spikes} onJump={vi.fn()} />)
      expect(host.querySelector('.pulse-away')).toBeNull()
      act(() => view.unmount())
      view = createRoot(host)
      await leave()
      await draw(<Away payload={after} spikes={[point(7_000)]} onJump={vi.fn()} />)
      expect(host.querySelector('.pulse-away')).toBeNull()
      act(() => view.unmount())
      view = createRoot(host)
      sync[AWAY_LINE_KEY] = false
      await leave()
      await draw(<Away payload={after} spikes={spikes} onJump={vi.fn()} />)
      expect(host.querySelector('.pulse-away')).toBeNull()
    })
  })

  describe('Next moment, in replay (★N4)', () => {
    it('says the next moment ahead and how far, and Jump seeks to it', async () => {
      const near = point(600)
      const onJump = vi.fn()
      vod.playhead = { seconds: 400, paused: false }
      await draw(<Next payload={payload({ vodOriginDeltaSeconds: 0 })} spikes={[point(100), near, point(2_000)]} onJump={onJump} />)
      expect(text('.pulse-next')).toBe(`Next moment ${clock(reactionLeadInOffset(near, 5))}Jump`)
      await click(host.querySelector('.pulse-next button'))
      expect(onJump).toHaveBeenCalledWith(near)
    })

    it('goes away when no moment is ahead', async () => {
      vod.playhead = { seconds: 5_000, paused: false }
      await draw(<Next payload={payload({ vodOriginDeltaSeconds: 0 })} spikes={[point(100), point(600)]} onJump={vi.fn()} />)
      expect(host.querySelector('.pulse-next')).toBeNull()
    })
  })
})
