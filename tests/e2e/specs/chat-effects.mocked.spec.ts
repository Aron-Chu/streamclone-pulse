import { test as base, expect } from '@playwright/test'
import { closeExtensionContext, launchExtensionContext, seedExtensionStorage, type LaunchedExtension } from '../helpers/extensionContext.ts'
import { installMockApi } from '../helpers/mockApi.ts'
import { CHAT_URL, evidencePath, registeredChatScripts, serveChatPage, setViewerSetting } from '../helpers/chatBadges.ts'
import { chatLine, type ChatFixtureStyle } from '../../fixtures/chat-badges/chatMarkup.ts'

/**
 * Chat effects, packaged: the worker registers the separate
 * content/chat-effects.js chunk for Twitch while "Show chat effects" is on (the
 * default), and a message that starts with a colour or a motion
 * (`gold:wave: hi`) shows the rest in that colour, moving once. Turning the
 * setting off removes every effect and the registration.
 *
 * Run headless with the chromium channel (PULSE_EXTENSION_HEADLESS=1,
 * PULSE_EXTENSION_BROWSER_CHANNEL=chromium). Nothing reaches Twitch or the
 * hosted API.
 */
const STYLES: ChatFixtureStyle[] = ['native', 'bttv', 'ffz', '7tv']

function lines(style: ChatFixtureStyle): string {
  return [
    chatLine(style, { login: 'viewer_one', text: 'gold:wave: GG that was insane' }),
    chatLine(style, { login: 'viewer_two', text: 'just chatting here' }),
    chatLine(style, { login: 'viewer_three', text: 'red: alert' }),
  ].join('')
}

type Fixtures = { extension: LaunchedExtension; style: { current: ChatFixtureStyle } }

const test = base.extend<Fixtures>({
  extension: async ({}, use) => {
    const launched = await launchExtensionContext({ viewport: { width: 760, height: 640 } })
    await use(launched)
    await closeExtensionContext(launched)
  },
  style: [async ({ extension }, use) => {
    const style = { current: 'native' as ChatFixtureStyle }
    const api = await installMockApi(extension.context, 'live-ready')
    await serveChatPage(extension.context, () => style.current, () => ({ width: 340, theme: 'dark', lines: lines(style.current) }))
    await seedExtensionStorage(extension.serviceWorker)
    await use(style)
    await api.dispose()
  }, { auto: true }],
})

async function effects(page: import('@playwright/test').Page) {
  return page.evaluate(() => ({
    style: document.getElementById('streampulse-chat-effects') !== null,
    copies: Array.from(document.querySelectorAll('.sp-fx'), copy => copy.textContent),
    colours: Array.from(document.querySelectorAll('[data-sp-fx-c]'), line => line.getAttribute('data-sp-fx-c')),
    moving: document.querySelectorAll('[data-sp-fx-m]').length,
    letters: document.querySelectorAll('.sp-fx-l').length,
  }))
}

test.describe('Chat effects', () => {
  for (const chat of STYLES) {
    test(`${chat}: a prefixed message takes its colour and motion; others are left as typed`, async ({ extension, style }, testInfo) => {
      style.current = chat
      const page = extension.page
      await page.goto(CHAT_URL, { waitUntil: 'load' })
      await expect.poll(async () => (await effects(page)).copies, { timeout: 20_000 }).toEqual(['GG that was insane', 'alert'])
      const seen = await effects(page)
      expect(seen).toMatchObject({ style: true, colours: ['gold', 'red'], moving: 1, letters: 15 })
      // Twitch's own text is still there, as typed, for screen readers and copying.
      expect(await page.locator('[data-sp-fx-src]').first().textContent()).toBe('gold:wave: GG that was insane')
      expect(await registeredChatScripts(extension.serviceWorker)).toContain('pulse-chat-effects')
      await page.locator('.chat-column').screenshot({ path: evidencePath(testInfo, `chat-effects-${chat}-dark-340.png`) })
    })
  }

  test('a new message plays as it arrives; turning the setting off removes everything, on brings it back', async ({ extension }) => {
    const page = extension.page
    await page.goto(CHAT_URL, { waitUntil: 'load' })
    await expect.poll(async () => (await effects(page)).copies.length, { timeout: 20_000 }).toBe(2)
    await page.evaluate(html => {
      document.querySelector('[role="log"]')!.insertAdjacentHTML('beforeend', html)
    }, chatLine('native', { login: 'viewer_four', text: 'cyan:bounce: new one' }))
    await expect.poll(() => page.evaluate(() => document.querySelector('[data-sp-fx-c="cyan"]')?.getAttribute('data-sp-fx-p') ?? null)).toBe('a')
    const fxAnimations = () => page.evaluate(() => document.getAnimations().map(animation => (animation as CSSAnimation).animationName ?? '').filter(name => name.startsWith('sp-fx-')))
    // The new line's letters really animate (bounce), a bounded number of times.
    expect(await fxAnimations()).toContain('sp-fx-bounce-a')
    // Lines already on screen when the script started stay still.
    expect(await page.evaluate(() => document.querySelector('[data-sp-fx-c="gold"]')?.getAttribute('data-sp-fx-p'))).toBe('s')
    // Reduced motion: colour only; pointing at a line plays nothing.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const gold = page.locator('[data-sp-fx-c="gold"]')
    await expect(gold.locator('.sp-fx-l')).toHaveCount(0)
    await gold.locator('.sp-fx').first().hover()
    await expect(page.locator('[data-sp-fx-p]')).toHaveCount(0)
    expect(await fxAnimations()).toEqual([])
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(gold).toHaveAttribute('data-sp-fx-p', 's')
    await expect(gold.locator('.sp-fx-l').first()).toBeVisible()

    await setViewerSetting(extension.serviceWorker, { chatEffectsEnabled: false })
    await expect.poll(async () => effects(page)).toMatchObject({ style: false, copies: [], colours: [], moving: 0 })
    expect(await page.locator('[data-sp-fx-src], [data-sp-fx-i]').count()).toBe(0)
    await expect.poll(() => registeredChatScripts(extension.serviceWorker)).not.toContain('pulse-chat-effects')

    await setViewerSetting(extension.serviceWorker, { chatEffectsEnabled: true })
    await expect.poll(async () => (await effects(page)).colours, { timeout: 20_000 }).toEqual(['gold', 'red', 'cyan'])
  })

  test('neon: one tube round the whole message, emote included, strikes on as it arrives and rests lit; a moving line\'s letters shine as their motion ends', async ({ extension }, testInfo) => {
    const page = extension.page
    await page.goto(CHAT_URL, { waitUntil: 'load' })
    await expect.poll(async () => (await effects(page)).copies.length, { timeout: 20_000 }).toBe(2)
    await page.evaluate(([sign, moving]) => {
      const log = document.querySelector('[role="log"]')!
      log.insertAdjacentHTML('beforeend', sign + moving)
      // An emote mid-message, as Twitch draws one, so the tube has to go round it too.
      const fragment = log.querySelectorAll('.text-fragment')[log.querySelectorAll('.text-fragment').length - 2]
      const emote = document.createElement('img')
      emote.className = 'chat-line__message--emote'
      emote.alt = 'Kappa'
      emote.width = 28
      emote.height = 28
      emote.src = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 28 28%22%3E%3Ccircle cx=%2214%22 cy=%2214%22 r=%2212%22 fill=%22%23f5c542%22/%3E%3C/svg%3E'
      const after = document.createElement('span')
      after.className = 'text-fragment'
      after.textContent = ' what a clutch'
      fragment.after(emote, after)
    }, [chatLine('native', { login: 'viewer_four', text: 'neon: GG ' }), chatLine('native', { login: 'viewer_five', text: 'gold:wave: shine on' })])
    await expect.poll(() => page.evaluate(() => document.querySelector('[data-sp-fx-c="neon"]')?.getAttribute('data-sp-fx-p') ?? null)).toBe('a')
    const tube = await page.evaluate(() => {
      const line = document.querySelector('[data-sp-fx-c="neon"]')!
      const body = line.querySelector('[data-sp-fx-t]')!
      const emote = body.querySelector('img')!.getBoundingClientRect()
      const boxes = Array.from(body.getClientRects())
      return {
        tubes: line.querySelectorAll('[data-sp-fx-t]').length,
        emoteInside: boxes.some(box => box.left <= emote.left && box.right >= emote.right),
        names: document.getAnimations().filter(a => (a as CSSAnimation).effect && ((a as CSSAnimation).effect as KeyframeEffect).target === body).map(a => (a as CSSAnimation).animationName),
        letters: getComputedStyle(line.querySelector('.sp-fx')!).color,
      }
    })
    expect(tube).toMatchObject({ tubes: 1, emoteInside: true, letters: 'rgb(255, 230, 247)' })
    expect(tube.names).toEqual(['sp-fx-ns-a', 'sp-fx-nr-a', 'sp-fx-nd-a'])
    // The moving line's letters wave, then each shines once.
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-sp-fx-c="gold"][data-sp-fx-p="a"] .sp-fx-l')!).animationName)).toBe('sp-fx-wave-a, sp-fx-sh-a')
    // At rest it stays lit: the tube is drawn, and nothing is still playing.
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => /^sp-fx-(n[srd]|sh)-/.test((a as CSSAnimation).animationName ?? '') && a.playState === 'running').length), { timeout: 6_000 }).toBe(0)
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-sp-fx-t]')!).boxShadow)).toContain('inset')
    await page.locator('.chat-column').screenshot({ path: evidencePath(testInfo, 'chat-effects-neon-dark-340.png') })
    // Pointing at it strikes it on again.
    await page.locator('[data-sp-fx-c="neon"] .sp-fx').first().hover()
    expect(await page.evaluate(() => document.querySelector('[data-sp-fx-c="neon"]')?.getAttribute('data-sp-fx-p'))).toBe('b')
    // Reduced motion: lit and still.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-sp-fx-t]')!).animationName)).toBe('none')
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-sp-fx-t]')!).boxShadow)).toContain('inset')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
  })

  test('a preview floats above the chat box while you type and never writes to it; No motion keeps lines still', async ({ extension }, testInfo) => {
    const page = extension.page
    await page.goto(CHAT_URL, { waitUntil: 'load' })
    await expect.poll(async () => (await effects(page)).copies.length, { timeout: 20_000 }).toBe(2)
    // Twitch's chat box, as the signed-out page draws it (a plain editable stands in for Slate).
    await page.evaluate(() => {
      document.querySelector('[role="log"]')!.insertAdjacentHTML('afterend', '<div class="chat-input" style="padding:0 10px 10px"><div class="chat-input__textarea" style="border-radius:6px;background:#2f2f35;padding:8px 10px"><div data-a-target="chat-input" data-test-selector="chat-input" contenteditable="true" class="chat-wysiwyg-input__editor" role="textbox" style="outline:none;min-height:20px"></div></div></div>')
    })
    const box = page.locator('[data-a-target="chat-input"]')
    await box.click()
    await page.keyboard.type('gold:wave: hi chat')
    const card = page.locator('.sp-fx-pv')
    await expect(card).toBeVisible()
    await expect(card.locator('.sp-fx-pv-k')).toHaveText('StreamPulse preview')
    await expect.poll(() => page.evaluate(() => document.querySelector('.sp-fx-pv-ln')?.getAttribute('data-sp-fx-p') ?? null)).toBe('a')
    expect(await card.locator('.sp-fx').textContent()).toBe('hi chat')
    // It sits just above the box, over the newest lines, and the box is exactly as typed.
    const [cardAt, boxAt] = await Promise.all([card.boundingBox(), page.locator('.chat-input__textarea').boundingBox()])
    expect(cardAt!.y + cardAt!.height).toBeLessThanOrEqual(boxAt!.y)
    expect(await box.textContent()).toBe('gold:wave: hi chat')
    await page.locator('.chat-column').screenshot({ path: evidencePath(testInfo, 'chat-effects-preview-dark-340.png') })
    await page.keyboard.press('Escape')
    await expect(card).toHaveCount(0)
    expect(await box.textContent()).toBe('gold:wave: hi chat')

    await setViewerSetting(extension.serviceWorker, { chatEffectsEnabled: 'colours' })
    await page.evaluate(html => {
      document.querySelector('[role="log"]')!.insertAdjacentHTML('beforeend', html)
    }, chatLine('native', { login: 'viewer_four', text: 'cyan:bounce: still' }) + chatLine('native', { login: 'viewer_five', text: 'wave: plain' }))
    // Colours stay; nothing moves, and a motion word alone leaves the message plain.
    await expect.poll(async () => effects(page), { timeout: 20_000 }).toMatchObject({ style: true, copies: ['GG that was insane', 'alert', 'still', 'plain'], colours: ['gold', 'red', 'cyan'], moving: 0, letters: 0 })
  })

  test('the FX button, left of the emote button, writes the effect words at the start through the editor itself and never sends', async ({ extension }, testInfo) => {
    const page = extension.page
    await page.goto(CHAT_URL, { waitUntil: 'load' })
    await expect.poll(async () => (await effects(page)).copies.length, { timeout: 20_000 }).toBe(2)
    // Twitch's signed-in chat box, low in the column as on Twitch: Slate's markup, its icon row, and a stand-in for Slate itself. Like Slate, the
    // stand-in cancels every beforeinput, edits its own text from getTargetRanges(), and draws the box from that text,
    // so the box only ever shows what the editor's own text says.
    await page.evaluate(() => {
      document.querySelector('[role="log"]')!.insertAdjacentHTML('afterend', '<div class="chat-input" style="padding:0 10px 10px;margin-top:320px"><div class="chat-input__textarea" style="position:relative;border-radius:6px;background:#2f2f35"><div class="chat-wysiwyg-input-box"><div style="padding:10px 76px 10px 10px"><div class="chat-wysiwyg-input__editor" data-a-target="chat-input" data-test-selector="chat-input" contenteditable="true" role="textbox" data-slate-editor="true" style="outline:none;min-height:20px;white-space:pre-wrap"><div data-slate-node="element"><span data-slate-node="text"><span data-slate-leaf="true"></span></span></div></div></div></div><div style="position:absolute;right:4px;top:4px;display:flex"><div><button data-a-target="bits-button" aria-label="Cheer" style="width:32px;height:32px">B</button></div><div><button data-a-target="emote-picker-button" aria-label="Emote picker" style="width:32px;height:32px">E</button></div></div></div></div>')
      const editor = document.querySelector<HTMLElement>('[data-a-target="chat-input"]')!
      const leaf = editor.querySelector('[data-slate-leaf]')!
      const slate = { text: '', kinds: [] as string[] }
      ;(window as unknown as { slate: typeof slate }).slate = slate
      const at = (node: Node, offset: number) => {
        const before = document.createRange()
        before.setStart(editor, 0)
        before.setEnd(node, offset)
        return before.toString().replace(/﻿/g, '').length
      }
      const draw = (caret: number) => {
        leaf.innerHTML = slate.text ? '<span data-slate-string="true"></span>' : '<span data-slate-zero-width="n" data-slate-length="0">﻿</span>'
        leaf.firstElementChild!.textContent = slate.text || '﻿'
        const node = leaf.firstElementChild!.firstChild!
        document.getSelection()!.setBaseAndExtent(node, slate.text ? caret : 0, node, slate.text ? caret : 0)
      }
      editor.addEventListener('beforeinput', event => {
        event.preventDefault()
        slate.kinds.push(event.inputType)
        const [range] = event.getTargetRanges()
        if (!range || !/^(insertText|deleteByCut|deleteContentBackward)$/.test(event.inputType)) return
        let [from, to] = [at(range.startContainer, range.startOffset), at(range.endContainer, range.endOffset)]
        if (event.inputType === 'deleteContentBackward' && from === to) from = Math.max(0, from - 1)
        const data = event.inputType === 'insertText' ? event.data ?? '' : ''
        slate.text = slate.text.slice(0, from) + data + slate.text.slice(to)
        draw(from + data.length)
      })
      draw(0)
    })
    const slate = () => page.evaluate(() => (window as unknown as { slate: { text: string; kinds: string[] } }).slate)
    const box = page.locator('[data-a-target="chat-input"]')
    const fx = page.locator('.sp-fx-bt')
    await expect(fx).toBeVisible()
    await expect(fx).toHaveAttribute('aria-label', 'Chat effects (StreamPulse)')
    // Just left of the emote button, and the typed text stays clear of it.
    expect(await page.evaluate(() => document.querySelector('.sp-fx-bt-at')!.nextElementSibling!.querySelector('[data-a-target="emote-picker-button"]') !== null)).toBe(true)
    const [fxAt, emoteAt] = await Promise.all([fx.boundingBox(), page.locator('[data-a-target="emote-picker-button"]').boundingBox()])
    expect(fxAt!.x + fxAt!.width).toBeLessThanOrEqual(emoteAt!.x)
    const clear = await page.evaluate(() => {
      const row = document.querySelector('.chat-wysiwyg-input-box>div')!.getBoundingClientRect()
      return row.right - parseFloat(getComputedStyle(document.querySelector('.chat-wysiwyg-input-box>div')!).paddingRight) - document.querySelector('.sp-fx-bt')!.getBoundingClientRect().left
    })
    expect(clear).toBeLessThanOrEqual(0)

    await box.click()
    await page.keyboard.type('hi chat')
    expect((await slate()).text).toBe('hi chat')
    await fx.click()
    const picker = page.locator('.sp-fx-pk')
    await expect(picker).toBeVisible()
    await expect(picker.locator('.sp-fx-ch')).toHaveCount(37)
    const part = (name: string) => picker.getByRole('tab', { name: new RegExp(`^${name}`) }).click()
    // One part's choices at a time; Frame first.
    await expect(picker.locator('.sp-fx-ch[data-k="a"]').first()).toBeVisible()
    await expect(picker.locator('.sp-fx-ch[data-k="c"]').first()).toBeHidden()
    await expect(picker.locator('.sp-fx-pk-l')).toHaveText('you: hi chat')
    // The right-hand artwork used to cover the sample (especially the sun
    // and the cassette reels). Measure the actual glyphs at chat widths.
    for (const width of [208, 272, 340]) {
      await page.locator('.chat-column').evaluate((el, px) => { el.style.width = px + 'px' }, width)
      const overlaps = await picker.evaluate(card => {
        const pieces = { outrun: 'c', vhs: 'd', tape: 'b', rune: 'b', holo: 'd', ink: 'b', ticket: 'b' }
        return Object.entries(pieces).flatMap(([name, piece]) => {
          const tile = card.querySelector(`.sp-fx-ch[data-v="${name}"]`)!
          const text = document.createRange()
          text.selectNodeContents(tile.querySelector('.sp-fx')!)
          const mark = tile.querySelector('.sp-fr > .' + piece)!.getBoundingClientRect()
          const letters = text.getBoundingClientRect()
          return letters.width > 0 && mark.width > 0 && letters.right + 1 <= mark.left ? [] : [name]
        })
      })
      expect(overlaps, `frame artwork over GG at ${width}px`).toEqual([])
    }
    // The caret stayed in the box while picking.
    await part('Colour')
    await picker.locator('.sp-fx-ch[data-v="gold"]').click()
    await expect.poll(async () => (await slate()).text).toBe('gold: hi chat')
    const dots = await picker.locator('[data-k="c"]').evaluateAll(all => all.map(e => e.getBoundingClientRect()).map(d => [Math.round(d.width), Math.round(d.height), Math.round(d.top)]))
    await part('Motion')
    await picker.locator('.sp-fx-ch[data-v="wave"]').click()
    await expect.poll(async () => (await slate()).text).toBe('gold:wave: hi chat')
    expect(await box.textContent()).toBe('gold:wave: hi chat')
    expect(await picker.locator('.sp-fx-ch[aria-pressed="true"]').evaluateAll(chips => chips.map(c => c.getAttribute('data-v')))).toEqual(['gold', 'wave'])
    // ★B Preview first: the line, then the three parts, each with what is picked, then the choices of one.
    await expect(picker.locator('.sp-fx-sl em')).toHaveText(['gold', 'wave', 'none'], { ignoreCase: true })
    const tops = await picker.evaluate(card => ['.sp-fx-pk-l', '.sp-fx-sl', '[role="tabpanel"][aria-label="Motion"]', '.sp-fx-ft', '.sp-fx-pk-t'].map(s => card.querySelector(s)!.getBoundingClientRect().top))
    expect([...tops].sort((x, y) => x - y)).toEqual(tops)
    // The colours are one row of round dots; the nine motions are tiles, three to a row.
    const layout = await picker.evaluate(card => {
      const box = (e: Element) => e.getBoundingClientRect()
      const tiles = Array.from(card.querySelectorAll('[data-k="m"]'), box)
      return {
        tileRows: tiles.map(t => Math.round(t.top)).map((top, _, all) => [...new Set(all)].indexOf(top)),
        tileHeight: Math.min(...tiles.map(t => t.height)),
      }
    })
    expect(dots.map(([w, h]) => [w, h])).toEqual(Array(8).fill([26, 26]))
    expect(new Set(dots.map(([, , top]) => top)).size).toBe(1)
    expect(layout.tileRows).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2])
    expect(layout.tileHeight).toBeGreaterThanOrEqual(48)
    // Each tile plays its own motion in the picked colour, and really moves; whisper takes no colour.
    expect(await picker.evaluate(card => ['wave', 'decode', 'whisper'].map(v => card.querySelector(`[data-v="${v}"] > .sp-fx-pv-ln`)!.getAttribute('data-sp-fx-c')))).toEqual(['gold', 'gold', null])
    await expect.poll(() => picker.evaluate(card => getComputedStyle(card.querySelector('[data-v="bounce"] .sp-fx-l')!).animationName)).toMatch(/^sp-fx-bounce-([ab]), sp-fx-sh-\1$/)
    // The line shows what StreamPulse viewers would see, before anything is sent.
    await expect.poll(() => page.evaluate(() => document.querySelector('.sp-fx-pk-l .sp-fx-pv-ln')?.getAttribute('data-sp-fx-p') ?? null)).toBe('a')
    expect(await page.evaluate(() => {
      const line = document.querySelector('.sp-fx-pk-l .sp-fx-pv-ln')!
      return [line.getAttribute('data-sp-fx-c'), line.getAttribute('data-sp-fx-m'), line.querySelector('.sp-fx')?.textContent]
    })).toEqual(['gold', 'wave', 'hi chat'])
    // Its letters really move: a picker colour once had a motion's timing name and left every letter still (11 Dec).
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.sp-fx-pk-l .sp-fx-l')!).animationName)).toMatch(/^sp-fx-wave-([ab]), sp-fx-sh-\1$/)
    // Whisper's grey replaces the colour, as in chat.
    await picker.locator('.sp-fx-ch[data-v="whisper"]').click()
    await expect.poll(async () => (await slate()).text).toBe('whisper: hi chat')
    await part('Colour')
    await picker.locator('.sp-fx-ch[data-v="cyan"]').click()
    await part('Motion')
    await picker.locator('.sp-fx-ch[data-v="bounce"]').click()
    await expect.poll(async () => (await slate()).text).toBe('cyan:bounce: hi chat')
    // A frame goes in after them, and the line wears it.
    await part('Frame')
    await picker.locator('.sp-fx-ch[data-v="sign"]').click()
    await expect.poll(async () => (await slate()).text).toBe('cyan:bounce:sign: hi chat')
    await expect(picker.locator('.sp-fx-pk-l [data-sp-fx-a="sign"]')).toHaveCount(1)
    const [pickerAt, boxAt] = await Promise.all([picker.boundingBox(), page.locator('.chat-input__textarea').boundingBox()])
    expect(pickerAt!.y + pickerAt!.height).toBeLessThanOrEqual(boxAt!.y)
    await page.locator('.chat-column').screenshot({ path: evidencePath(testInfo, 'chat-effects-fx-picker-dark-340.png') })
    // The same chips again take the words out.
    await picker.locator('.sp-fx-ch[data-v="sign"]').click()
    await part('Colour')
    await picker.locator('.sp-fx-ch[data-v="cyan"]').click()
    await part('Motion')
    await picker.locator('.sp-fx-ch[data-v="bounce"]').click()
    await expect.poll(async () => (await slate()).text).toBe('hi chat')
    const { kinds } = await slate()
    expect(kinds).toContain('deleteByCut')
    // Every change went through the editor; nothing was sent.
    expect(kinds.filter(kind => !/^(insertText|deleteByCut)$/.test(kind))).toEqual([])

    // Esc closes and goes back to the box, caret at the end, still unsent.
    await page.keyboard.press('Escape')
    await expect(picker).toHaveCount(0)
    await expect(fx).toHaveAttribute('aria-expanded', 'false')
    await page.keyboard.type('!')
    expect((await slate()).text).toBe('hi chat!')

    // By keyboard: the button opens on the first chip of the part shown last, Enter picks, and the focus stays on the chips.
    await fx.focus()
    await page.keyboard.press('Enter')
    await expect(picker.locator('.sp-fx-ch[data-k="m"]').first()).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await slate()).text).toBe('wave: hi chat!')
    await expect(picker.locator('.sp-fx-ch[data-k="m"]').first()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(picker).toHaveCount(0)

    // Off: no button.
    await setViewerSetting(extension.serviceWorker, { chatEffectsEnabled: false })
    await expect(fx).toHaveCount(0)
  })
})
