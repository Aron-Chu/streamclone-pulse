// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { ChatBadgeList } from '../src/background/chatBadgeList.ts'
import { ChatBadgeOptIn } from '../src/background/chatBadgeOptIn.ts'
import { CHAT_BADGE_CONSENT_VERSION, type ChatBadgeEntry } from '../src/shared/chatBadges.ts'
import { ChatBadgeDecorator } from '../src/content/chatBadgeDom.ts'
import { chatContainer, chatLine, FIXTURE_LIST, FIXTURE_PEOPLE } from './fixtures/chat-badges/chatMarkup.ts'
import { makeDoc, publicKeyFor, signList, TEST_KID } from './helpers/chatBadgeSigner.ts'

const NOW = 1_800_000_000

describe('shared supporter appearance, offline proof', () => {
  it('shares only independently opted-in crests and withdraws each without affecting the other', async () => {
    const published = new Map<string, ChatBadgeEntry>()
    let seq = 1
    let payload = signList(makeDoc([], { iat: NOW, seq }))
    let nowMs = NOW * 1000
    const fetchList = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(payload, { status: 200 }))
    const makeViewer = (style: 'native' | '7tv' | 'ffz') => {
      const doc = document.implementation.createHTMLDocument('local fixture')
      doc.body.innerHTML = chatContainer(style, FIXTURE_PEOPLE.slice(0, 3).map(person => chatLine(style, person)).join(''))
      let stored: unknown
      const worker = new ChatBadgeList({
        fetch: fetchList as unknown as typeof globalThis.fetch,
        origin: 'https://example.invalid',
        keys: () => [{ kid: TEST_KID, key: publicKeyFor() }],
        environments: ['sandbox'],
        subtle: webcrypto.subtle as unknown as SubtleCrypto,
        now: () => nowMs,
        random: () => 0.5,
        read: async () => stored,
        write: async value => { stored = value },
        enabled: async () => true,
      })
      return { doc, worker, decorator: new ChatBadgeDecorator(doc) }
    }
    const alice = makeViewer('native')
    const bob = makeViewer('7tv')
    const guest = makeViewer('ffz')
    const viewers = [alice, bob, guest]

    // Only the server and Twitch confirmation are simulated. Each viewer has
    // a separate list cache and DOM. The guest has no account or own overlay.
    function publisher(list: ChatBadgeList, entry: ChatBadgeEntry) {
      const [twitchUserId, login] = entry
      const wave = entry[4] === 1 ? 'ripple' : 'smooth'
      return new ChatBadgeOptIn({
        list, now: () => nowMs, wave: async () => wave,
        confirm: async badge => {
          expect(badge).toEqual({ consentVersion: CHAT_BADGE_CONSENT_VERSION, wave })
          published.set(twitchUserId, entry)
          return { ok: true, own: entry }
        },
        request: async body => {
          expect(body).toEqual({ enabled: false })
          published.delete(twitchUserId)
          return { status: 200, body: { withdrawn: { twitchUserId, login } } }
        },
        link: vi.fn(), unlink: vi.fn(), invalidate: vi.fn(), snapshot: async () => undefined,
      })
    }
    const a = publisher(alice.worker, FIXTURE_LIST[0])
    const b = publisher(bob.worker, FIXTURE_LIST[1])

    async function expectChat(viewer: typeof alice, paints: (string | null)[]) {
      const result = await viewer.worker.ask()
      if (paints.every(p => p === null)) expect(result).toEqual({ type: 'CHAT_BADGES', off: true })
      viewer.decorator.setList('u' in result ? result.u : [])
      viewer.decorator.start()
      const lines = Array.from(viewer.doc.querySelectorAll('.chat-line__message, .seventv-message'))
      expect(lines.map(line => line.querySelector('[data-sp-paint]')?.getAttribute('data-sp-paint') ?? null)).toEqual(paints)
      expect(lines.map(line => line.querySelectorAll('.sp-cb-crest').length)).toEqual(paints.map(p => p ? 1 : 0))
    }

    async function publishAndCheck(paints: (string | null)[]) {
      nowMs += 1000
      payload = signList(makeDoc([...published.values()], { iat: nowMs / 1000, seq: ++seq }))
      for (const viewer of viewers) {
        await viewer.worker.refresh()
        await expectChat(viewer, paints)
      }
    }

    // Message order is Alice, an unlisted chatter, Bob.
    const neither = [null, null, null]
    const onlyAlice = ['1', null, null]
    const both = ['1', null, '2']
    const onlyBob = [null, null, '2']
    try {
      for (const viewer of viewers) await expectChat(viewer, neither)
      expect(await a.on()).toMatchObject({ ok: true, own: 'on' })
      await expectChat(alice, onlyAlice)
      await expectChat(bob, neither)
      await publishAndCheck(onlyAlice)

      expect(await b.on()).toMatchObject({ ok: true, own: 'on' })
      await expectChat(bob, both)
      await expectChat(alice, onlyAlice)
      await publishAndCheck(both)

      expect(await a.off()).toMatchObject({ ok: true, own: 'off' })
      await expectChat(alice, onlyBob)
      await expectChat(bob, both)
      await expectChat(guest, both)
      await publishAndCheck(onlyBob)

      expect(await b.off()).toMatchObject({ ok: true, own: 'off' })
      await expectChat(bob, neither)
      await expectChat(alice, onlyBob)
      await publishAndCheck(neither)

      // Every download is the same public GET, independent of chat and identity.
      expect(fetchList).toHaveBeenCalledTimes(viewers.length * seq)
      for (const [url, init] of fetchList.mock.calls) {
        expect(url).toBe('https://example.invalid/v1/billing/badges')
        expect(init).toMatchObject({ method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer' })
        expect(init?.body).toBeUndefined()
        expect(Array.from(new Headers(init?.headers).keys())).toEqual([])
      }
    } finally {
      for (const viewer of viewers) viewer.decorator.stop()
    }
  })
})
