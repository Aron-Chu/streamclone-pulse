// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CHANT_MIN, CHAT_EFFECTS_STYLE_ID, ChatEffectsDecorator, FAST_LINES, FAST_MS, FRAME_MS, MAX_MOVING, MAX_PLAYING_FRAMES, chatEffectsCss, decorateLine, undecorateEffects } from '../src/content/chatEffectsDom.ts'
import { chatFramesCss } from '../src/content/chatFramesCss.ts'
import { chatRoomCss } from '../src/content/chatRoomCss.ts'
import { CHAT_EFFECT_FRAMES } from '../src/shared/chatEffects.ts'
import { FRAME_FAMILIES } from '../src/shared/chatFrameFamilies.ts'
import type { ChatStyle } from '../src/content/chatLines.ts'
import { chatContainer, chatLine, type ChatFixtureLine, type ChatFixtureStyle } from './fixtures/chat-badges/chatMarkup.ts'

const STYLES: ReadonlyArray<readonly [ChatFixtureStyle, ChatStyle]> = [['native', 'native'], ['bttv', 'native'], ['ffz', 'native'], ['7tv', '7tv']]
const LINE = { native: '.chat-line__message', '7tv': '.seventv-message' } as const

function mount(style: ChatFixtureStyle, lines: ChatFixtureLine[]): Element[] {
  document.body.innerHTML = chatContainer(style, lines.map(line => chatLine(style, line)).join(''))
  return Array.from(document.querySelectorAll(style === '7tv' ? LINE['7tv'] : LINE.native))
}

function letters(line: Element): string[] {
  return Array.from(line.querySelectorAll('.sp-fx-l'), letter => letter.getAttribute('data-sp-fx-i') ?? '')
}

afterEach(() => {
  document.body.innerHTML = ''
  document.getElementById(CHAT_EFFECTS_STYLE_ID)?.remove()
})

describe('chat effects: one line', () => {
  for (const [fixture, style] of STYLES) {
    it(`${fixture}: colours and moves the message, then restores it exactly`, () => {
      const [line] = mount(fixture, [{ login: 'viewer_one', text: 'gold:wave: hello chat' }])
      const before = document.body.innerHTML
      expect(decorateLine(line, style, 'a')).toBe(true)
      expect(line.getAttribute('data-sp-fx-c')).toBe('gold')
      expect(line.getAttribute('data-sp-fx-m')).toBe('wave')
      expect(line.getAttribute('data-sp-fx-p')).toBe('a')
      expect(line.getAttribute('data-sp-fx-k')).toBe('1')
      const copy = line.querySelector('.sp-fx')
      expect(copy?.getAttribute('aria-hidden')).toBe('true')
      expect(copy?.textContent).toBe('hello chat')
      // Twitch's own text stays in the page as typed, for screen readers and copying.
      expect(line.querySelector('[data-sp-fx-src]')?.textContent).toBe('gold:wave: hello chat')
      expect(letters(line)).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8'])
      expect(line.querySelectorAll('.sp-fx-w')).toHaveLength(2)
      undecorateEffects(document)
      expect(document.body.innerHTML).toBe(before)
    })
  }

  it('leaves a plain message, a deleted one and one that only mentions a word untouched', () => {
    const [plain, deleted, mid] = mount('native', [
      { login: 'a', text: 'hello chat' },
      { login: 'b', text: 'gold:wave: gone' },
      { login: 'c', text: 'gold: after a mention' },
    ])
    deleted.classList.add('chat-line__message--deleted')
    // Twitch shows a mention as its own fragment before the text.
    const mention = document.createElement('span')
    mention.className = 'mention-fragment'
    mention.textContent = '@someone '
    mid.querySelector('.text-fragment')?.before(mention)
    const before = document.body.innerHTML
    for (const line of [plain, deleted, mid]) expect(decorateLine(line, 'native', 'a')).toBe(false)
    expect(document.body.innerHTML).toBe(before)
  })

  it('reads the words in lowercase only: capitalised first words keep the line exactly as typed', () => {
    const plain = ['White: Nf3', 'Red: top', 'Gold: 12k', 'Wave: 14', 'GOLD: hi', 'Gold:wave: x']
    const lines = mount('native', plain.map((text, i) => ({ login: `p${i}`, text })))
    const before = document.body.innerHTML
    for (const line of lines) expect(decorateLine(line, 'native', 'a')).toBe(false)
    expect(document.body.innerHTML).toBe(before)
    for (const [i, line] of lines.entries()) expect(line.querySelector('.text-fragment')?.textContent).toBe(plain[i])

    const effects: ReadonlyArray<readonly [string, string | null, string | null, string]> = [
      ['gold:wave: GG', 'gold', 'wave', 'GG'],
      ['gold: GG', 'gold', null, 'GG'],
      ['wave: hi', null, 'wave', 'hi'],
      ['gold:GG', 'gold', null, 'GG'],
    ]
    const decorated = mount('native', effects.map(([text], i) => ({ login: `e${i}`, text })))
    for (const [i, line] of decorated.entries()) {
      const [, colour, motion, rest] = effects[i]
      expect(decorateLine(line, 'native', 'a'), effects[i][0]).toBe(true)
      expect(line.getAttribute('data-sp-fx-c')).toBe(colour)
      expect(line.getAttribute('data-sp-fx-m')).toBe(motion)
      expect(line.querySelector('.sp-fx')?.textContent).toBe(rest)
    }
  })

  it('a colour alone colours the message and moves nothing', () => {
    const [line] = mount('native', [{ login: 'a', text: 'red: alert' }])
    expect(decorateLine(line, 'native', 'a')).toBe(true)
    expect(line.getAttribute('data-sp-fx-c')).toBe('red')
    expect(line.hasAttribute('data-sp-fx-m')).toBe(false)
    expect(line.hasAttribute('data-sp-fx-p')).toBe(false)
    expect(line.querySelector('.sp-fx')?.textContent).toBe('alert')
    expect(letters(line)).toEqual([])
  })

  it('neon puts one tube round the whole message, emotes included, that strikes on as it arrives; No motion keeps it lit and still', () => {
    const [live, still, moving] = mount('native', [
      { login: 'a', text: 'neon: GG ' },
      { login: 'b', text: 'neon: GG' },
      { login: 'c', text: 'neon:wave: GG' },
    ])
    const emote = document.createElement('img')
    emote.className = 'chat-line__message--emote'
    const after = document.createElement('span')
    after.className = 'text-fragment'
    after.textContent = ' clutch'
    live.querySelector('.text-fragment')?.after(emote, after)
    const before = document.body.innerHTML
    expect(decorateLine(live, 'native', 'a')).toBe(true)
    expect(live.getAttribute('data-sp-fx-c')).toBe('neon')
    expect(live.hasAttribute('data-sp-fx-m')).toBe(false)
    // The tube sits on Twitch's message body, so the emote is inside the one sign.
    const tube = live.querySelector('[data-sp-fx-t]')!
    expect(tube.matches('[data-a-target="chat-line-message-body"], .message')).toBe(true)
    expect(tube.contains(emote)).toBe(true)
    expect(live.querySelectorAll('[data-sp-fx-t]')).toHaveLength(1)
    // It has a phase, so it strikes on now and again when pointed at.
    expect(live.getAttribute('data-sp-fx-p')).toBe('a')
    expect(decorateLine(still, 'native', 'a', false)).toBe(true)
    expect(still.querySelector('[data-sp-fx-t]')).not.toBeNull()
    expect(still.hasAttribute('data-sp-fx-p')).toBe(false)
    expect(decorateLine(moving, 'native', 's')).toBe(true)
    expect(moving.getAttribute('data-sp-fx-m')).toBe('wave')
    expect(moving.getAttribute('data-sp-fx-p')).toBe('s')
    expect(moving.querySelector('[data-sp-fx-t]')).not.toBeNull()
    undecorateEffects(document)
    expect(document.body.innerHTML).toBe(before)
  })

  it('a motion alone moves the message in its usual colour', () => {
    const [line] = mount('native', [{ login: 'a', text: 'bounce: yes' }])
    expect(decorateLine(line, 'native', 's')).toBe(true)
    expect(line.hasAttribute('data-sp-fx-c')).toBe(false)
    expect(line.getAttribute('data-sp-fx-m')).toBe('bounce')
    expect(line.getAttribute('data-sp-fx-p')).toBe('s')
  })

  it('emotes take their turn with the letters, except in a shake', () => {
    for (const motion of ['wave', 'shake']) {
      const [line] = mount('native', [{ login: 'a', text: `${motion}: hi ` }])
      const emote = document.createElement('img')
      emote.className = 'chat-line__message--emote'
      emote.alt = 'Kappa'
      const after = document.createElement('span')
      after.className = 'text-fragment'
      after.textContent = ' yo'
      line.querySelector('.text-fragment')?.after(emote, after)
      const before = document.body.innerHTML
      expect(decorateLine(line, 'native', 'a')).toBe(true)
      expect(emote.getAttribute('data-sp-fx-i')).toBe(motion === 'wave' ? '2' : null)
      expect(letters(line)).toEqual(motion === 'wave' ? ['0', '1', '3', '4'] : ['0', '1', '2', '3'])
      // Emotes stay Twitch's own pictures: never copied.
      expect(line.querySelectorAll('img')).toHaveLength(1)
      undecorateEffects(document)
      expect(document.body.innerHTML).toBe(before)
    }
  })

  it('a longer message plays faster, and a very long one only takes the colour', () => {
    const [medium, long, longPlain] = mount('native', [
      { login: 'a', text: `wave: ${'abcde '.repeat(6)}` },
      { login: 'b', text: `gold:wave: ${'a'.repeat(MAX_MOVING + 1)}` },
      { login: 'c', text: `wave: ${'a'.repeat(MAX_MOVING + 1)}` },
    ])
    expect(decorateLine(medium, 'native', 'a')).toBe(true)
    expect(medium.getAttribute('data-sp-fx-k')).toBe('2')
    expect(decorateLine(long, 'native', 'a')).toBe(true)
    expect(long.getAttribute('data-sp-fx-c')).toBe('gold')
    expect(long.hasAttribute('data-sp-fx-m')).toBe(false)
    expect(letters(long)).toEqual([])
    expect(decorateLine(longPlain, 'native', 'a')).toBe(false)
  })

  it('a text run another extension filled with its own pieces leaves the line as typed', () => {
    const [line] = mount('native', [{ login: 'a', text: 'gold:wave: hi ' }])
    const bttvEmote = document.createElement('img')
    bttvEmote.className = 'bttv-emote'
    line.querySelector('.text-fragment')?.append(bttvEmote)
    const before = document.body.innerHTML
    expect(decorateLine(line, 'native', 'a')).toBe(false)
    expect(document.body.innerHTML).toBe(before)
  })

  it('whisper is a look: grey italics at any length, in place of a colour, never split into letters', () => {
    const lines = mount('native', [
      { login: 'a', text: 'whisper: psst' },
      { login: 'b', text: 'gold:whisper: psst' },
      { login: 'c', text: `whisper: ${'a'.repeat(MAX_MOVING + 1)}` },
    ])
    const before = document.body.innerHTML
    for (const line of lines) {
      // No motion (motions off) keeps it.
      expect(decorateLine(line, 'native', 'a', false)).toBe(true)
      expect(line.getAttribute('data-sp-fx-m')).toBe('whisper')
      expect(line.hasAttribute('data-sp-fx-p')).toBe(false)
      expect(line.hasAttribute('data-sp-fx-c')).toBe(false)
      expect(letters(line)).toEqual([])
    }
    expect(lines[1].querySelector('.sp-fx')?.textContent).toBe('psst')
    undecorateEffects(document)
    expect(document.body.innerHTML).toBe(before)
  })

  it('pulse beats the whole message at once, emotes included', () => {
    const [line] = mount('native', [{ login: 'a', text: 'pulse: hype' }])
    expect(decorateLine(line, 'native', 'a')).toBe(true)
    expect(line.getAttribute('data-sp-fx-m')).toBe('pulse')
    expect(letters(line)).toEqual(['0', '1', '2', '3'])
    // No per-letter delay, unlike wave.
    expect(chatEffectsCss()).toContain('{animation:sp-fx-pulse-a .8s cubic-bezier(.3,.7,.4,1) 2 both}')
  })

  it('decode scrambles its letters once as it arrives, then settles to the message', () => {
    vi.useFakeTimers()
    try {
      const [live, still] = mount('native', [{ login: 'a', text: 'decode: gg wp' }, { login: 'b', text: 'decode: gg wp' }])
      const scrambled = (line: Element) => line.querySelectorAll('.sp-fx-l[data-sp-fx-g]').length
      expect(decorateLine(live, 'native', 'a')).toBe(true)
      expect(decorateLine(still, 'native', 's')).toBe(true)
      expect(scrambled(live)).toBe(4)
      expect(scrambled(still)).toBe(0)
      // The symbols are drawn from an attribute: the text stays the message throughout.
      expect(live.querySelector('.sp-fx')?.textContent).toBe('gg wp')
      vi.advanceTimersByTime(200)
      expect(scrambled(live)).toBeGreaterThan(0)
      expect(scrambled(live)).toBeLessThan(4)
      vi.advanceTimersByTime(400)
      expect(scrambled(live)).toBe(0)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('decode does not scramble under reduced motion', () => {
    vi.useFakeTimers()
    const view = document.defaultView!
    Object.defineProperty(view, 'matchMedia', { configurable: true, value: (query: string) => ({ matches: query.includes('reduce') }) })
    try {
      const [line] = mount('native', [{ login: 'a', text: 'decode: gg' }])
      expect(decorateLine(line, 'native', 'a')).toBe(true)
      expect(line.querySelectorAll('[data-sp-fx-g]')).toHaveLength(0)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      delete (view as { matchMedia?: unknown }).matchMedia
      vi.useRealTimers()
    }
  })

  it('No motion keeps the colour, drops the motion and still hides a motion word', () => {
    const [both, motion, plain] = mount('native', [
      { login: 'a', text: 'gold:wave: hi' },
      { login: 'b', text: 'wave: hi' },
      { login: 'c', text: 'hello: there' },
    ])
    const before = document.body.innerHTML
    expect(decorateLine(both, 'native', 'a', false)).toBe(true)
    expect(both.getAttribute('data-sp-fx-c')).toBe('gold')
    expect(both.hasAttribute('data-sp-fx-m')).toBe(false)
    expect(letters(both)).toEqual([])
    expect(decorateLine(motion, 'native', 'a', false)).toBe(true)
    expect(motion.hasAttribute('data-sp-fx-c')).toBe(false)
    expect(motion.hasAttribute('data-sp-fx-m')).toBe(false)
    expect(motion.querySelector('.sp-fx')?.textContent).toBe('hi')
    expect(decorateLine(plain, 'native', 'a', false)).toBe(false)
    undecorateEffects(document)
    expect(document.body.innerHTML).toBe(before)
  })
})

describe('chat effects: the chat', () => {
  let decorator: ChatEffectsDecorator | null = null
  afterEach(() => { decorator?.stop(); decorator = null })

  const settle = () => new Promise(resolve => setTimeout(resolve, 0))

  it('lines already on screen stay still, new ones play once, and pointing at one plays it again', async () => {
    const [old] = mount('native', [{ login: 'a', text: 'gold:wave: earlier' }, { login: 'b', text: 'just chatting' }])
    const before = document.body.innerHTML
    decorator = new ChatEffectsDecorator(document)
    decorator.start()
    expect(document.getElementById(CHAT_EFFECTS_STYLE_ID)).not.toBeNull()
    expect(old.getAttribute('data-sp-fx-p')).toBe('s')

    const container = document.querySelector('[role="log"]')!
    container.insertAdjacentHTML('beforeend', chatLine('native', { login: 'c', text: 'cyan:slide: just now' }))
    await settle()
    const fresh = container.lastElementChild!.matches(LINE.native) ? container.lastElementChild! : container.lastElementChild!.querySelector(LINE.native)!
    expect(fresh.getAttribute('data-sp-fx-p')).toBe('a')
    expect(fresh.getAttribute('data-sp-fx-c')).toBe('cyan')

    const over = (target: Element) => target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    over(old.querySelector('.sp-fx-l')!)
    expect(old.getAttribute('data-sp-fx-p')).toBe('a')
    over(old.querySelectorAll('.sp-fx-l')[3])
    expect(old.getAttribute('data-sp-fx-p')).toBe('a')
    over(container)
    over(old.querySelector('.sp-fx-l')!)
    expect(old.getAttribute('data-sp-fx-p')).toBe('b')
    // Leaving the chat (for the box or the video) and coming back to the same line plays it again.
    container.dispatchEvent(new MouseEvent('mouseleave'))
    over(old.querySelector('.sp-fx-l')!)
    expect(old.getAttribute('data-sp-fx-p')).toBe('a')

    // A neon line that doesn't move strikes on again when pointed at, as a moving line plays again.
    container.insertAdjacentHTML('beforeend', chatLine('native', { login: 'd', text: 'neon: lit' }))
    await settle()
    const sign = container.lastElementChild!.matches(LINE.native) ? container.lastElementChild! : container.lastElementChild!.querySelector(LINE.native)!
    expect(sign.getAttribute('data-sp-fx-p')).toBe('a')
    over(sign.querySelector('.sp-fx')!)
    expect(sign.getAttribute('data-sp-fx-p')).toBe('b')
    container.lastElementChild!.remove()

    decorator.stop()
    decorator = null
    expect(document.getElementById(CHAT_EFFECTS_STYLE_ID)).toBeNull()
    container.lastElementChild!.remove()
    expect(document.body.innerHTML).toBe(before)
  })

  it('a batch of history lines arriving at once keeps its colour but stays still', async () => {
    mount('native', [{ login: 'a', text: 'just chatting' }])
    decorator = new ChatEffectsDecorator(document)
    decorator.start()
    const container = document.querySelector('[role="log"]')!
    const history = Array.from({ length: 12 }, (_, i) => chatLine('native', { login: `h${i}`, text: `gold:wave: old line ${i}` })).join('')
    container.insertAdjacentHTML('beforeend', history)
    await settle()
    const lines = Array.from(container.querySelectorAll(LINE.native)).slice(1)
    expect(lines).toHaveLength(12)
    for (const line of lines) {
      expect(line.getAttribute('data-sp-fx-c')).toBe('gold')
      expect(line.getAttribute('data-sp-fx-p')).toBe('s')
    }

    // A couple of live lines together still play.
    container.insertAdjacentHTML('beforeend', chatLine('native', { login: 'x', text: 'cyan:slide: live one' }) + chatLine('native', { login: 'y', text: 'red:shake: live two' }))
    await settle()
    const live = Array.from(container.querySelectorAll(LINE.native)).slice(-2)
    expect(live.map(line => line.getAttribute('data-sp-fx-p'))).toEqual(['a', 'a'])

    decorator.stop()
    decorator = null
  })

  it('very fast chat comes in still, colour and frame kept; entrances come back when it slows down', async () => {
    mount('native', [{ login: 'a', text: 'hi' }])
    const clock = vi.spyOn(Date, 'now')
    let now = 1_000_000
    clock.mockImplementation(() => now)
    decorator = new ChatEffectsDecorator(document)
    decorator.start()
    const container = document.querySelector('[role="log"]')!
    const say = async (text: string) => {
      container.insertAdjacentHTML('beforeend', chatLine('native', { login: 'v', text }))
      await settle()
      return Array.from(container.querySelectorAll(LINE.native)).at(-1)!
    }
    // Ten lines a second: the first ones play, then the chat counts as very fast.
    for (let i = 1; i < FAST_LINES; i++) { await say(`line ${i}`); now += FAST_MS / FAST_LINES - 1 }
    const fast = await say('gold:wave:sign: fast')
    expect(fast.getAttribute('data-sp-fx-p')).toBe('s')
    expect(fast.getAttribute('data-sp-fx-c')).toBe('gold')
    expect(fast.getAttribute('data-sp-fx-a')).toBe('sign')
    // Pointing at it still plays it.
    fast.querySelector('.sp-fx-l')!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    expect(fast.getAttribute('data-sp-fx-p')).toBe('a')
    now += FAST_MS
    expect((await say('gold:wave: calm again')).getAttribute('data-sp-fx-p')).toBe('a')
    clock.mockRestore()
  })

  describe('chants', () => {
    const BODY = '[data-a-target="chat-line-message-body"]'
    function chat(motions = true) {
      mount('native', [{ login: 'a', text: 'hello' }])
      decorator = new ChatEffectsDecorator(document)
      decorator.start(motions)
      const container = document.querySelector('[role="log"]')!
      const say = async (login: string, text: string) => {
        container.insertAdjacentHTML('beforeend', chatLine('native', { login, text }))
        await settle()
        return Array.from(container.querySelectorAll(LINE.native)).at(-1)!
      }
      return { container, say }
    }
    const rail = (lines: Element[]) => lines.map(line => line.getAttribute('data-sp-fx-r'))
    const count = (line: Element) => line.querySelector(BODY)!.getAttribute('data-sp-fx-n')

    it('three of the same message in a row get a rail and a count, and the count moves to the newest', async () => {
      const { say } = chat()
      const one = await say('b', 'W')
      const two = await say('c', 'w ')
      expect(rail([one, two])).toEqual([null, null])
      const three = await say('d', 'W')
      expect(rail([one, two, three])).toEqual(['f', 'm', 'l'])
      expect(count(three)).toBe(String(CHANT_MIN))
      const four = await say('e', 'W')
      expect(rail([one, two, three, four])).toEqual(['f', 'm', 'm', 'l'])
      expect(count(three)).toBeNull()
      expect(count(four)).toBe('4')

      // A different message ends the run: it dims and keeps its count.
      const other = await say('f', 'something else')
      for (const line of [one, two, three, four]) expect(line.hasAttribute('data-sp-fx-o')).toBe(true)
      expect(count(four)).toBe('4')
      expect(other.hasAttribute('data-sp-fx-r')).toBe(false)
      expect(other.hasAttribute('data-sp-fx-o')).toBe(false)

      // Stopping takes every chant mark off.
      decorator!.stop()
      decorator = null
      expect(document.querySelector('[data-sp-fx-r], [data-sp-fx-o], [data-sp-fx-n]')).toBeNull()
    })

    it('two in a row is not a chant, and an emote counts as its name', async () => {
      const { say } = chat()
      const a = await say('b', 'gg')
      const b = await say('c', 'gg')
      await say('d', 'nice')
      expect(rail([a, b])).toEqual([null, null])
      expect(a.hasAttribute('data-sp-fx-o')).toBe(false)

      // Emote-only lines: the key is the emote's name.
      const container = document.querySelector('[role="log"]')!
      const lines: Element[] = []
      for (const login of ['k1', 'k2', 'k3']) {
        container.insertAdjacentHTML('beforeend', chatLine('native', { login, text: '' }))
        const line = Array.from(container.querySelectorAll(LINE.native)).at(-1)!
        const img = document.createElement('img')
        img.className = 'chat-line__message--emote'
        img.alt = 'Kappa'
        line.querySelector(BODY)!.replaceChildren(img)
        await settle()
        lines.push(line)
      }
      expect(rail(lines)).toEqual(['f', 'm', 'l'])
    })

    it('a repeat with the invisible character chat tools add still counts', async () => {
      const { say } = chat()
      // Twitch refuses the same message twice in 30 s, so chat tools tag a repeat with an invisible character.
      const tag = String.fromCodePoint(0xe0000)
      const joiner = String.fromCharCode(0x34f)
      const zeroWidth = String.fromCharCode(0x200b)
      const lines = [await say('b', 'Pog'), await say('b', `Pog ${tag}`), await say('c', `Pog${joiner}`), await say('d', `${zeroWidth}Pog`)]
      expect(rail(lines)).toEqual(['f', 'm', 'm', 'l'])
      expect(count(lines[3])).toBe('4')
    })

    it('a fast chat adding many lines at once keeps counting, still', async () => {
      const { container, say } = chat()
      const run = [await say('b', 'LUL'), await say('c', 'LUL'), await say('d', 'LUL')]
      container.insertAdjacentHTML('beforeend', Array.from({ length: 12 }, (_, i) => chatLine('native', { login: `f${i}`, text: 'LUL' })).join(''))
      await settle()
      const lines = Array.from(container.querySelectorAll(LINE.native)).slice(-15)
      expect(lines.slice(0, 3)).toEqual(run)
      expect(rail(lines)).toEqual(['f', ...Array<string>(13).fill('m'), 'l'])
      expect(count(lines[14])).toBe('15')
      expect(container.querySelectorAll('[data-sp-fx-n]')).toHaveLength(1)
      expect(container.querySelector('[data-sp-fx-o]')).toBeNull()

      // 30 at once is still a fast chat.
      container.insertAdjacentHTML('beforeend', Array.from({ length: 30 }, (_, i) => chatLine('native', { login: `g${i}`, text: 'LUL' })).join(''))
      await settle()
      expect(count(Array.from(container.querySelectorAll(LINE.native)).at(-1)!)).toBe('45')
    })

    it('lines already on screen never start a chant', async () => {
      mount('native', [{ login: 'a', text: 'W' }, { login: 'b', text: 'W' }, { login: 'c', text: 'W' }])
      decorator = new ChatEffectsDecorator(document)
      decorator.start()
      const container = document.querySelector('[role="log"]')!
      container.insertAdjacentHTML('beforeend', chatLine('native', { login: 'd', text: 'W' }))
      await settle()
      expect(container.querySelector('[data-sp-fx-r], [data-sp-fx-n]')).toBeNull()
    })

    it('history arriving ends a run, and No motion has no chants', async () => {
      const { container, say } = chat()
      const run = [await say('b', 'LUL'), await say('c', 'LUL'), await say('d', 'LUL')]
      // Over 30 at once is history (Twitch's recent messages are often about 50).
      container.insertAdjacentHTML('beforeend', Array.from({ length: 31 }, (_, i) => chatLine('native', { login: `h${i}`, text: 'LUL' })).join(''))
      await settle()
      for (const line of run) expect(line.hasAttribute('data-sp-fx-o')).toBe(true)
      expect(container.querySelectorAll('[data-sp-fx-r]')).toHaveLength(3)

      decorator!.start(false)
      expect(document.querySelector('[data-sp-fx-r], [data-sp-fx-o], [data-sp-fx-n]')).toBeNull()
      const quiet = [await say('e', 'W'), await say('f', 'W'), await say('g', 'W')]
      expect(rail(quiet)).toEqual([null, null, null])
    })
  })

  it('a message Twitch changes afterwards goes back to exactly what Twitch shows', async () => {
    const [line] = mount('native', [{ login: 'a', text: 'gold:wave: soon removed' }])
    decorator = new ChatEffectsDecorator(document)
    decorator.start()
    expect(line.hasAttribute('data-sp-fx')).toBe(true)
    line.querySelector('[data-sp-fx-src]')!.textContent = 'message deleted by a moderator'
    await settle()
    expect(line.hasAttribute('data-sp-fx')).toBe(false)
    expect(line.querySelector('.sp-fx, [data-sp-fx-src], [data-sp-fx-i]')).toBeNull()
    expect(line.querySelector('.text-fragment')?.textContent).toBe('message deleted by a moderator')
  })

  it('a message a moderator removes by marking its class goes back to the plain line; other class changes leave it', async () => {
    const [line, other] = mount('native', [{ login: 'a', text: 'gold:wave: soon removed' }, { login: 'b', text: 'cyan: still here' }])
    const plain = line.outerHTML
    decorator = new ChatEffectsDecorator(document)
    decorator.start()
    expect(line.hasAttribute('data-sp-fx')).toBe(true)
    expect(other.hasAttribute('data-sp-fx')).toBe(true)
    // A class that is not a deletion (a hover look, say) changes nothing.
    other.classList.add('chat-line__message--hovered')
    // Twitch's "show removed messages" keeps the text and marks the line.
    line.classList.add('chat-line__message--deleted')
    await settle()
    expect(line.hasAttribute('data-sp-fx')).toBe(false)
    expect(line.querySelector('.sp-fx, [data-sp-fx-src], [data-sp-fx-i]')).toBeNull()
    line.classList.remove('chat-line__message--deleted')
    expect(line.outerHTML).toBe(plain)
    expect(other.getAttribute('data-sp-fx-c')).toBe('cyan')
    // A mark on a descendant (7TV marks the message body) counts too.
    const [seven] = mount('7tv', [{ login: 'c', text: 'gold: on 7tv' }])
    decorator.attach()
    expect(seven.hasAttribute('data-sp-fx')).toBe(true)
    seven.querySelector('.seventv-chat-message-body-text')?.parentElement?.classList.add('seventv-message-deleted')
    await settle()
    expect(seven.hasAttribute('data-sp-fx')).toBe(false)
  })

  it('a container swap drops the old chat’s waiting lines and their timer', () => {
    vi.useFakeTimers()
    try {
      // 7TV's list first; 320 lines, so 20 wait for the next task.
      document.body.innerHTML = chatContainer('7tv', Array.from({ length: 320 }, (_, i) => chatLine('7tv', { login: `v${i}`, text: `gold: line ${i}` })).join(''))
      decorator = new ChatEffectsDecorator(document)
      decorator.start()
      // The 2 s container check and the backlog's task.
      expect(vi.getTimerCount()).toBe(2)
      // 7TV goes (its list stays in the page, unlisted) and Twitch's own chat is found instead.
      document.querySelector('.seventv-chat-list')!.className = 'seventv-gone'
      decorator.attach()
      expect(vi.getTimerCount()).toBe(1)
      vi.advanceTimersByTime(0)
      // The oldest 20 were never touched, under either chat's rules.
      const lines = Array.from(document.querySelectorAll('.seventv-message'))
      expect(lines.slice(0, 20).every(line => !line.hasAttribute('data-sp-fx'))).toBe(true)
      expect(lines.slice(20).every(line => line.hasAttribute('data-sp-fx'))).toBe(true)
    } finally {
      decorator?.stop()
      decorator = null
      vi.useRealTimers()
    }
  })

  it('a line an older copy of the script just cleared comes back still, not all playing at once', async () => {
    const [line] = mount('native', [{ login: 'a', text: 'gold:wave: on screen' }])
    decorator = new ChatEffectsDecorator(document)
    decorator.start()
    expect(line.getAttribute('data-sp-fx-p')).toBe('s')
    // An orphaned copy from before an extension reload removes everything it sees, phases included.
    undecorateEffects(document)
    await settle()
    expect(line.getAttribute('data-sp-fx-m')).toBe('wave')
    expect(line.getAttribute('data-sp-fx-p')).toBe('s')
  })
})

describe('chat effects: stylesheet', () => {
  it('plays a bounded number of times, keeps to reduced motion, and has a restart copy of each motion', () => {
    const css = chatEffectsCss()
    expect(css).not.toMatch(/infinite/)
    expect(css).toContain('@media (prefers-reduced-motion:reduce)')
    for (const motion of ['wave', 'bounce', 'shake', 'slide', 'pulse', 'roll', 'scroll']) {
      expect(css).toContain(`@keyframes sp-fx-${motion}-a`)
      expect(css).toContain(`@keyframes sp-fx-${motion}-b`)
    }
    // Shake moves letters only; emotes stay put.
    expect(css).not.toContain('[data-sp-fx-m="shake"] img[data-sp-fx-i]')
  })

  it('★A3: each letter shines once as its motion ends, in both phases; decode and whisper have no shine', () => {
    const css = chatEffectsCss()
    for (const motion of ['wave', 'bounce', 'shake', 'slide', 'pulse', 'roll', 'scroll']) {
      for (const phase of ['a', 'b']) {
        const rule = css.match(new RegExp(`\\[data-sp-fx-p="${phase}"\\]\\[data-sp-fx-m="${motion}"\\] \\.sp-fx-l\\{animation:([^}]*)\\}`))
        expect(rule?.[1]).toContain(`sp-fx-${motion}-${phase} `)
        expect(rule?.[1]).toContain(`,sp-fx-sh-${phase} .55s ease calc(`)
      }
    }
    expect(css).toContain('@keyframes sp-fx-sh-a{')
    expect(css).toContain('@keyframes sp-fx-sh-b{')
    // Emotes move but never shine.
    expect(css).toContain('[data-sp-fx-p="a"][data-sp-fx-m="wave"] img[data-sp-fx-i]{animation:sp-fx-wave-a ')
    expect(css).not.toMatch(/img\[data-sp-fx-i\]\{animation:[^}]*sp-fx-sh/)
    expect(css).not.toMatch(/data-sp-fx-m="(decode|whisper)"[^{]*\{[^}]*sp-fx-sh/)
  })

  it('★N2: the neon tube strikes on, a light runs along it and it rests lit, in both phases; reduced motion keeps it still and lit', () => {
    const css = chatEffectsCss() + chatFramesCss()
    expect(css).toContain('[data-sp-fx-t]{--sp-nt:')
    expect(css).toContain('box-shadow:var(--sp-nr)}')
    for (const phase of ['a', 'b']) {
      expect(css).toContain(`[data-sp-fx-p="${phase}"] [data-sp-fx-t]{animation:sp-fx-ns-${phase} .9s linear both,sp-fx-nr-${phase} 1.1s`)
      expect(css).toContain(`@keyframes sp-fx-nd-${phase}{from{box-shadow:var(--sp-nl)}to{box-shadow:var(--sp-nr)}}`)
    }
    // Light chat: a darker tube and run (white would not show on white), with no glow round the letters.
    expect(css).toContain('html.tw-root--theme-light [data-sp-fx-t]{--sp-nt:none;--sp-ns:#db27773d;')
    expect(css).toContain('var(--sp-ns,#ffffff52) 50%')
    expect(css).toContain('@media (prefers-reduced-motion:reduce){.sp-fx-l,img[data-sp-fx-i],[data-sp-fx-t],[data-sp-fx-m="whisper"] .sp-fx{animation:none!important}}')
  })

  it('keeps Chants and the preview in the chat\'s own sheet, so Settings doesn\'t carry them', () => {
    const lesson = chatEffectsCss()
    const room = chatRoomCss()
    for (const rule of ['[data-sp-fx-r]', '[data-sp-fx-n]::after', '.sp-fx-pv']) {
      expect(lesson).not.toContain(rule)
      expect(room).toContain(rule)
    }
    expect(room).not.toMatch(/infinite/)
  })

  it('names none of the picker\'s colours as a motion\'s timing, so lines in the picker still move', () => {
    // The picker's line sits inside .sp-fx-pk; a colour under a motion's name (--sp-k was one) made its timing invalid.
    const read = new Set([...chatEffectsCss().matchAll(/var\((--sp-[a-z0-9]+)/g)].map(match => match[1]))
    const set = new Set([...chatRoomCss().matchAll(/[{;](--sp-[a-z0-9]+):/g)].map(match => match[1]))
    expect(read.has('--sp-k')).toBe(true)
    expect(set.has('--sp-n')).toBe(true)
    expect([...set].filter(name => read.has(name))).toEqual([])
  })

  it('the chat gets the effects\' sheet, then the one chat-frames.js hands over', () => {
    const decorator = new ChatEffectsDecorator(document, chatRoomCss())
    decorator.start()
    expect(document.getElementById(CHAT_EFFECTS_STYLE_ID)?.textContent).toBe(chatEffectsCss() + chatRoomCss())
    decorator.stop()
  })
})

describe('chat effects: frames', () => {
  let decorator: ChatEffectsDecorator | null = null
  afterEach(() => { decorator?.stop(); decorator = null })

  it('draws one hidden element with four pieces behind the line, and takes it away again', () => {
    const [line] = mount('native', [{ login: 'a', text: 'gold:wave:sign: gg' }])
    expect(decorateLine(line, 'native')).toBe(true)
    expect(line.getAttribute('data-sp-fx-a')).toBe('sign')
    expect(line.getAttribute('data-sp-fx-c')).toBe('gold')
    expect(line.getAttribute('data-sp-fx-m')).toBe('wave')
    const frame = line.querySelector('.sp-fr')!
    expect(frame.getAttribute('aria-hidden')).toBe('true')
    expect([...frame.children].map(piece => piece.className)).toEqual(['a', 'b', 'c', 'd'])
    line.setAttribute('data-sp-fx-q', '')
    undecorateEffects(document)
    expect(line.querySelector('.sp-fr, .sp-fx')).toBeNull()
    expect(line.getAttributeNames().filter(name => name.startsWith('data-sp-fx'))).toEqual([])
  })

  it('keeps a frame at rest with No motion, and whisper takes none', () => {
    const [still, quiet] = mount('native', [{ login: 'a', text: 'fire: gg' }, { login: 'b', text: 'whisper:fire: gg' }])
    expect(decorateLine(still, 'native', 'a', false)).toBe(true)
    expect(still.getAttribute('data-sp-fx-a')).toBe('fire')
    expect(still.hasAttribute('data-sp-fx-p')).toBe(false)
    decorateLine(quiet, 'native')
    expect(quiet.hasAttribute('data-sp-fx-a')).toBe(false)
    expect(quiet.querySelector('.sp-fr')).toBeNull()
  })

  it(`plays at most ${MAX_PLAYING_FRAMES} at once: the oldest settles early, and pointing at it plays it again`, async () => {
    mount('native', [{ login: 'a', text: 'hi' }])
    decorator = new ChatEffectsDecorator(document)
    decorator.start()
    const container = document.querySelector('[role="log"]')!
    container.insertAdjacentHTML('beforeend', ['b', 'c', 'd', 'e'].map(login => chatLine('native', { login, text: 'fire: gg' })).join(''))
    await new Promise(resolve => setTimeout(resolve, 0))
    const lines = [...container.querySelectorAll('[data-sp-fx-a]')]
    expect(lines.map(line => line.getAttribute('data-sp-fx-p'))).toEqual(['s', 'a', 'a', 'a'])
    lines[0].querySelector('.sp-fx')!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    expect(lines.map(line => line.getAttribute('data-sp-fx-p'))).toEqual(['a', 's', 'a', 'a'])
    expect(FRAME_MS).toBeGreaterThan(2_000)
  })

  it('shares the motion limit across frames, letters, neon, decode and repeated hover', async () => {
    mount('native', [{ login: 'a', text: 'hi' }])
    decorator = new ChatEffectsDecorator(document)
    decorator.start()
    const log = document.querySelector('[role="log"]')!
    const add = (list: string[]) => log.insertAdjacentHTML('beforeend', list.map((word, i) =>
      chatLine('native', { login: 'user' + i, text: word + ': test' })).join(''))
    const moving = () => log.querySelectorAll('[data-sp-fx-p="a"],[data-sp-fx-p="b"]')
    add(['decode', 'roll', 'neon', 'wave:trail', 'scroll:crt', 'bounce'])
    await new Promise(resolve => setTimeout(resolve, 80))
    expect(moving()).toHaveLength(MAX_PLAYING_FRAMES)
    expect(log.querySelector('[data-sp-fx-g]')).toBeNull()
    const copies = [...log.querySelectorAll('.sp-fx')]
    for (const i of [0, 1, 0, 3, 2]) {
      copies[i].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      expect(moving()).toHaveLength(MAX_PLAYING_FRAMES)
      expect(copies[i].closest('[data-sp-fx]')?.getAttribute('data-sp-fx-p')).toMatch(/^[ab]$/)
    }
    expect(copies.every(c => c.textContent === 'test')).toBe(true)
    decorator.stop()
    expect(log.querySelector('.sp-fx,[data-sp-fx],.sp-fr')).toBeNull()
  })

  it('has a drawing for every frame word, a still picture under reduced motion, and a family for each in Settings', () => {
    const css = chatFramesCss()
    for (const frame of CHAT_EFFECT_FRAMES) expect(css, frame).toContain(`[data-sp-fx-a="${frame}"]`)
    expect(css).not.toMatch(/infinite/)
    // Drawn here: nothing is fetched.
    expect(css.replace(/url\("data:image\/svg\+xml,/g, '')).not.toMatch(/url\((?!%23)/)
    expect(css).toContain('@media (prefers-reduced-motion:reduce)')
    expect(FRAME_FAMILIES.flatMap(([, frames]) => frames.map(([word]) => word)).sort()).toEqual([...CHAT_EFFECT_FRAMES].sort())
  })
})
