// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CHAT_EFFECTS_STYLE_ID, ChatEffectsDecorator, MAX_MOVING, chatEffectsCss, decorateLine, undecorateEffects } from '../src/content/chatEffectsDom.ts'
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
    for (const motion of ['wave', 'bounce', 'shake', 'slide']) {
      expect(css).toContain(`@keyframes sp-fx-${motion}-a`)
      expect(css).toContain(`@keyframes sp-fx-${motion}-b`)
    }
    // Shake moves letters only; emotes stay put.
    expect(css).not.toContain('[data-sp-fx-m="shake"] img[data-sp-fx-i]')
  })
})
