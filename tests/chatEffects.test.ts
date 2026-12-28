import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CHAT_EFFECT_COLOURS,
  CHAT_EFFECTS_KEY,
  DEFAULT_CHAT_EFFECTS,
  chatEffectsMode,
  getChatEffectsEnabled,
  getChatEffectsMode,
  parseChatEffect,
  readChatEffectPrefix,
  setChatEffectsMode,
} from '../src/shared/chatEffects.ts'

describe('chat effects: the prefix', () => {
  it('reads a colour, a motion, or a colour then a motion, as the looks board does', () => {
    expect(parseChatEffect('gold:wave: GG that was insane')).toEqual({ colour: 'gold', motion: 'wave', frame: null, body: 'GG that was insane' })
    expect(parseChatEffect('wave: hello chat')).toEqual({ colour: null, motion: 'wave', frame: null, body: 'hello chat' })
    expect(parseChatEffect('red: alert')).toEqual({ colour: 'red', motion: null, frame: null, body: 'alert' })
    expect(parseChatEffect('cyan:slide:no space')).toEqual({ colour: 'cyan', motion: 'slide', frame: null, body: 'no space' })
  })

  it('reads the words in lowercase only, so capitalised first words stay as typed', () => {
    expect(readChatEffectPrefix('gold:wave: GG')).toEqual({ colour: 'gold', motion: 'wave', frame: null, length: 11 })
    expect(readChatEffectPrefix('gold: GG')).toEqual({ colour: 'gold', motion: null, frame: null, length: 6 })
    expect(readChatEffectPrefix('wave: hi')).toEqual({ colour: null, motion: 'wave', frame: null, length: 6 })
    expect(readChatEffectPrefix('gold:GG')).toEqual({ colour: 'gold', motion: null, frame: null, length: 5 })
    for (const text of ['White: Nf3', 'Red: top', 'Gold: 12k', 'Wave: 14', 'GOLD: hi', 'Gold:wave: x', 'GOLD:Wave: Hi']) {
      expect(readChatEffectPrefix(text), text).toBeNull()
      expect(parseChatEffect(text), text).toBeNull()
    }
    // A lowercase colour then a capitalised word: the colour applies, the word stays in the message.
    expect(parseChatEffect('gold:Wave: x')).toEqual({ colour: 'gold', motion: null, frame: null, body: 'Wave: x' })
  })

  it('needs the colour before the motion; a motion first takes no colour', () => {
    expect(parseChatEffect('wave:gold: hi')).toEqual({ colour: null, motion: 'wave', frame: null, body: 'gold: hi' })
  })

  it('reads a frame last, on its own or after a colour and a motion; any other order leaves the word in the message', () => {
    expect(parseChatEffect('gold:wave:sign: GG')).toEqual({ colour: 'gold', motion: 'wave', frame: 'sign', body: 'GG' })
    expect(parseChatEffect('fire: GG')).toEqual({ colour: null, motion: null, frame: 'fire', body: 'GG' })
    expect(parseChatEffect('red:crt: GG')).toEqual({ colour: 'red', motion: null, frame: 'crt', body: 'GG' })
    expect(readChatEffectPrefix('roll:vhs: GG')).toEqual({ colour: null, motion: 'roll', frame: 'vhs', length: 10 })
    expect(parseChatEffect('sign:gold: GG')).toEqual({ colour: null, motion: null, frame: 'sign', body: 'gold: GG' })
    expect(parseChatEffect('Fire: GG')).toBeNull()
  })

  it('leaves ordinary messages alone', () => {
    for (const text of ['hello: there', 'gg', 'note: gold:wave: hi', ':wave: hi', 'constructor: x', 'toString: x', '']) {
      expect(readChatEffectPrefix(text), text).toBeNull()
    }
  })

  it('needs something after the prefix', () => {
    expect(parseChatEffect('gold:')).toBeNull()
    expect(parseChatEffect('gold:wave:   ')).toBeNull()
    expect(readChatEffectPrefix('gold:wave: ')).toEqual({ colour: 'gold', motion: 'wave', frame: null, length: 11 })
  })
})

describe('chat effects: colours', () => {
  const luminance = (hex: string) => {
    const n = parseInt(hex.slice(1), 16)
    return [n >> 16, n >> 8 & 255, n & 255].map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0)
  }
  const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

  it('every colour reads as body text (4.5:1) on Twitch chat in both themes', () => {
    for (const [name, [dark, light]] of Object.entries(CHAT_EFFECT_COLOURS)) {
      for (const bg of ['#18181b', '#0e0e10']) expect(contrast(dark, bg), `${name} ${dark} on ${bg}`).toBeGreaterThanOrEqual(4.5)
      for (const bg of ['#ffffff', '#f7f7f8']) expect(contrast(light, bg), `${name} ${light} on ${bg}`).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('chat effects: the setting', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  function stubSync(stored: Record<string, unknown>, fail = false) {
    const set = vi.fn(async () => undefined)
    vi.stubGlobal('chrome', {
      storage: { sync: { get: vi.fn(async () => { if (fail) throw new Error('storage unavailable'); return stored }), set } },
    })
    return set
  }

  it('is on by default, off only when switched off, and on when storage cannot be read', async () => {
    expect(DEFAULT_CHAT_EFFECTS).toBe(true)
    stubSync({})
    expect(await getChatEffectsEnabled()).toBe(true)
    stubSync({ [CHAT_EFFECTS_KEY]: false })
    expect(await getChatEffectsEnabled()).toBe(false)
    stubSync({}, true)
    expect(await getChatEffectsEnabled()).toBe(true)
  })

  it('reads All, No motion or Off from the one key, so 0.3.0 saves keep meaning what they did', async () => {
    expect(chatEffectsMode(undefined)).toBe('all')
    expect(chatEffectsMode(true)).toBe('all')
    expect(chatEffectsMode('colours')).toBe('colours')
    expect(chatEffectsMode(false)).toBe('off')
    expect(chatEffectsMode('something else')).toBe('all')
    stubSync({ [CHAT_EFFECTS_KEY]: 'colours' })
    expect(await getChatEffectsMode()).toBe('colours')
    // The worker registers the script for No motion too.
    expect(await getChatEffectsEnabled()).toBe(true)
    stubSync({}, true)
    expect(await getChatEffectsMode()).toBe('all')
  })

  it('saves to its own key: true for All, the word for No motion, false for Off', async () => {
    const set = stubSync({})
    await setChatEffectsMode('off')
    expect(set).toHaveBeenLastCalledWith({ chatEffectsEnabled: false })
    await setChatEffectsMode('colours')
    expect(set).toHaveBeenLastCalledWith({ chatEffectsEnabled: 'colours' })
    await setChatEffectsMode('all')
    expect(set).toHaveBeenLastCalledWith({ chatEffectsEnabled: true })
  })
})
