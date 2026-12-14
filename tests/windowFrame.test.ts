import { describe, expect, it } from 'vitest'
import {
  isSenderAuthorizedForMessage,
  isWindowFrameSender,
  MESSAGE_SENDER_SCOPE,
  WINDOW_FRAME_MESSAGES,
  WINDOW_FRAME_IN_CHAT_MESSAGES,
  WINDOW_FRAME_SUPPORTER_MESSAGES,
  windowFrameSenderKind,
} from '../src/background/pulseBroadcastTargets.ts'
import { framedPageMayRun, inChatFrameMayRun, supporterFrameMayRun, windowFrameMayRun } from '../src/background/windowFrameRules.ts'
import type { BackgroundRequest } from '../src/shared/messages.ts'
import type { MyMomentsRequest } from '../src/shared/myMoments.ts'
import type { LibraryCommand, LibraryPreferences, MomentReference } from '../src/ui/library/model.ts'

const extensionId = 'abcdefghijklmnopabcdefghijklmnop'
const own = `chrome-extension://${extensionId}`
// What Chromium reports for the framed page (checked 5 Dec): the static
// address with its hash, our origin, a child frame, the Twitch tab.
const frame = {
  id: extensionId,
  url: `${own}/window-frame/index.html#all`,
  origin: own,
  frameId: 7,
  tab: { url: 'https://www.twitch.tv/xqc' },
}

describe('isWindowFrameSender', () => {
  it('accepts the framed page as Chromium reports it, with or without origin and hash', () => {
    expect(isWindowFrameSender(frame, extensionId)).toBe(true)
    expect(isWindowFrameSender({ ...frame, origin: undefined }, extensionId)).toBe(true)
    expect(isWindowFrameSender({ ...frame, url: `${own}/window-frame/index.html` }, extensionId)).toBe(true)
    expect(isWindowFrameSender({ ...frame, url: `${own}/window-frame/index.html#xqc` }, extensionId)).toBe(true)
    expect(isWindowFrameSender({ ...frame, tab: { url: 'https://twitch.tv/videos/123' } }, extensionId)).toBe(true)
  })

  it('refuses the tab itself and a sender with no frame', () => {
    expect(isWindowFrameSender({ ...frame, frameId: 0 }, extensionId)).toBe(false)
    expect(isWindowFrameSender({ ...frame, frameId: undefined }, extensionId)).toBe(false)
    expect(isWindowFrameSender({ ...frame, frameId: -1 }, extensionId)).toBe(false)
  })

  it('refuses any other page or file of ours, however the path is spelled', () => {
    for (const path of [
      '/options/index.html',
      '/popup/index.html',
      '/content/shadow.css',
      '/window-frame/index.htm',
      '/window-frame/',
      '/window-frame/index.html/',
      '/x/../options/index.html',
      '/window-frame/../options/index.html',
    ]) {
      expect(isWindowFrameSender({ ...frame, url: `${own}${path}` }, extensionId), path).toBe(false)
    }
    expect(isWindowFrameSender({ ...frame, url: `${own}/x/../window-frame/index.html` }, extensionId)).toBe(true)
  })

  it('refuses another extension, another origin and a lookalike host', () => {
    expect(isWindowFrameSender({ ...frame, id: 'other' }, extensionId)).toBe(false)
    expect(isWindowFrameSender({ ...frame, id: undefined }, extensionId)).toBe(false)
    expect(isWindowFrameSender({ ...frame, origin: 'https://www.twitch.tv' }, extensionId)).toBe(false)
    expect(isWindowFrameSender({ ...frame, origin: 'null' }, extensionId)).toBe(false)
    expect(isWindowFrameSender({ ...frame, url: `chrome-extension://${extensionId}.evil/window-frame/index.html` }, extensionId)).toBe(false)
    expect(isWindowFrameSender({ ...frame, url: 'chrome-extension://other/window-frame/index.html' }, extensionId)).toBe(false)
    expect(isWindowFrameSender({ ...frame, url: 'https://www.twitch.tv/window-frame/index.html' }, extensionId)).toBe(false)
    expect(isWindowFrameSender({ ...frame, url: undefined }, extensionId)).toBe(false)
    expect(isWindowFrameSender({ ...frame, url: 'not a url' }, extensionId)).toBe(false)
  })

  it('refuses a frame outside an HTTPS Twitch tab', () => {
    expect(isWindowFrameSender({ ...frame, tab: undefined }, extensionId)).toBe(false)
    expect(isWindowFrameSender({ ...frame, tab: { url: undefined } }, extensionId)).toBe(false)
    expect(isWindowFrameSender({ ...frame, tab: { url: 'http://www.twitch.tv/xqc' } }, extensionId)).toBe(false)
    expect(isWindowFrameSender({ ...frame, tab: { url: 'https://example.com/xqc' } }, extensionId)).toBe(false)
    expect(isWindowFrameSender({ ...frame, tab: { url: `${own}/options/index.html` } }, extensionId)).toBe(false)
  })
})

describe('isSenderAuthorizedForMessage for the framed page', () => {
  it('passes exactly the window-frame messages, for any channel, and nothing else of any scope', () => {
    const types = Object.keys(MESSAGE_SENDER_SCOPE)
    expect(types.filter(type => WINDOW_FRAME_MESSAGES.has(type)).sort()).toEqual(['MOMENT_MINUTE', 'MY_MOMENTS', 'OPEN_SETTINGS_HOST'])
    for (const type of types) {
      const allowed = WINDOW_FRAME_MESSAGES.has(type)
      expect(isSenderAuthorizedForMessage(type, undefined, frame, extensionId), type).toBe(allowed)
      expect(isSenderAuthorizedForMessage(type, 'xqc', frame, extensionId), type).toBe(allowed)
      expect(isSenderAuthorizedForMessage(type, 'shroud', frame, extensionId, '123', 'shroud'), type).toBe(allowed)
    }
  })

  it('still refuses unclassified types and other extensions', () => {
    for (const type of ['', '__proto__', 'toString', 'BADGE_COSMETICS']) {
      expect(isSenderAuthorizedForMessage(type, 'xqc', frame, extensionId)).toBe(false)
    }
    expect(isSenderAuthorizedForMessage('MY_MOMENTS', undefined, { ...frame, id: 'other' }, extensionId)).toBe(false)
  })

  it('gives another page of ours framed in a Twitch tab nothing', () => {
    const options = { ...frame, url: `${own}/options/index.html` }
    for (const type of Object.keys(MESSAGE_SENDER_SCOPE)) {
      expect(isSenderAuthorizedForMessage(type, 'xqc', options, extensionId), type).toBe(false)
    }
  })
})

describe('windowFrameMayRun', () => {
  const kept: LibraryPreferences = { captureHistory: true, retentionDays: 30 }
  const reference: MomentReference = { id: 'm1', channel: 'xqc', title: 'Stream', vodId: '123', offsetSeconds: 60 }
  const mutate = (command: LibraryCommand | Record<string, unknown>): MyMomentsRequest =>
    ({ type: 'MY_MOMENTS', action: 'mutate', scope: 'device', command } as MyMomentsRequest)

  it('lets the frame read', () => {
    expect(windowFrameMayRun({ type: 'MY_MOMENTS', action: 'load' }, kept)).toBe(true)
    expect(windowFrameMayRun({ type: 'MY_MOMENTS', action: 'recent' }, kept)).toBe(true)
  })

  it('lets the frame remove one save or one History entry, and undo either', () => {
    expect(windowFrameMayRun(mutate({ kind: 'unsave', id: 'm1' }), kept)).toBe(true)
    expect(windowFrameMayRun(mutate({ kind: 'remove-visit', reference }), kept)).toBe(true)
    expect(windowFrameMayRun(mutate({ kind: 'restore-visit', reference, jumpedAt: Date.now() }), kept)).toBe(true)
    expect(windowFrameMayRun(mutate({ kind: 'save', reference, savedAt: Date.now() - 1000 }), kept)).toBe(true)
  })

  it('refuses a fresh save: Save stays in the panel', () => {
    expect(windowFrameMayRun(mutate({ kind: 'save', reference }), kept)).toBe(false)
    expect(windowFrameMayRun(mutate({ kind: 'save', reference, savedAt: 0 }), kept)).toBe(false)
    expect(windowFrameMayRun(mutate({ kind: 'save', reference, savedAt: 1.5 }), kept)).toBe(false)
  })

  it('lets the frame write a note within the limit', () => {
    expect(windowFrameMayRun(mutate({ kind: 'edit', id: 'm1', note: 'clutch' }), kept)).toBe(true)
    expect(windowFrameMayRun(mutate({ kind: 'edit', id: 'm1', note: '' }), kept)).toBe(true)
    expect(windowFrameMayRun(mutate({ kind: 'edit', id: 'm1', note: 'x'.repeat(1001) }), kept)).toBe(false)
  })

  it('lets the frame keep History longer, never shorter, and never turn capture on or off', () => {
    expect(windowFrameMayRun(mutate({ kind: 'preferences', value: { captureHistory: true, retentionDays: 90 } }), kept)).toBe(true)
    expect(windowFrameMayRun(mutate({ kind: 'preferences', value: { captureHistory: true, retentionDays: 30 } }), kept)).toBe(false)
    expect(windowFrameMayRun(mutate({ kind: 'preferences', value: { captureHistory: true, retentionDays: 7 } }), kept)).toBe(false)
    expect(windowFrameMayRun(mutate({ kind: 'preferences', value: { captureHistory: false, retentionDays: 90 } }), kept)).toBe(false)
    expect(windowFrameMayRun(mutate({ kind: 'preferences', value: { captureHistory: true, retentionDays: 365 } }), kept)).toBe(false)
    expect(windowFrameMayRun(mutate({ kind: 'preferences', value: { captureHistory: true, retentionDays: 90, extra: 1 } }), kept)).toBe(false)
    expect(windowFrameMayRun(mutate({ kind: 'preferences', value: null }), kept)).toBe(false)
  })

  it('refuses everything that drops, moves or shares data', () => {
    for (const command of [
      { kind: 'clear-history' },
      { kind: 'history-sync', enabled: true },
      { kind: 'history-sync', enabled: false },
      { kind: 'import-device-saves' },
      { kind: 'import-device-history' },
      { kind: 'import-backup', saves: [], history: [] },
      { kind: 'create-collection', name: 'x' },
      { kind: 'interaction', event: {} },
      { kind: 'made-up' },
    ]) {
      expect(windowFrameMayRun(mutate(command), kept), command.kind).toBe(false)
    }
    expect(windowFrameMayRun({ type: 'MY_MOMENTS', action: 'first-sign-in' }, kept)).toBe(false)
    expect(windowFrameMayRun({ type: 'MY_MOMENTS', action: 'first-sign-in', answer: 'move' }, kept)).toBe(false)
    expect(windowFrameMayRun({ type: 'MOMENT_CAPTURE', action: 'status' }, kept)).toBe(false)
  })
})

describe('the framed Supporter page (supporter-door 2A)', () => {
  const supporter = { ...frame, url: `${own}/window-frame/supporter.html` }

  it('is told apart from the framed My Moments page by its exact path', () => {
    expect(windowFrameSenderKind(frame, extensionId)).toBe('moments')
    expect(windowFrameSenderKind(supporter, extensionId)).toBe('supporter')
    expect(isWindowFrameSender(supporter, extensionId)).toBe(false)
    for (const path of ['/window-frame/supporter.htm', '/window-frame/Supporter.html', '/window-frame/supporter.html/', '/supporter.html']) {
      expect(windowFrameSenderKind({ ...supporter, url: `${own}${path}` }, extensionId), path).toBeNull()
    }
    expect(windowFrameSenderKind({ ...supporter, frameId: 0 }, extensionId)).toBeNull()
    expect(windowFrameSenderKind({ ...supporter, tab: { url: 'https://example.com/xqc' } }, extensionId)).toBeNull()
    expect(windowFrameSenderKind({ ...supporter, id: 'other' }, extensionId)).toBeNull()
    expect(windowFrameSenderKind({ ...supporter, origin: 'https://www.twitch.tv' }, extensionId)).toBeNull()
  })

  it('passes exactly its own list, and nothing from the My Moments list it does not share', () => {
    for (const type of Object.keys(MESSAGE_SENDER_SCOPE)) {
      expect(isSenderAuthorizedForMessage(type, 'xqc', supporter, extensionId), type).toBe(WINDOW_FRAME_SUPPORTER_MESSAGES.has(type))
    }
    expect(isSenderAuthorizedForMessage('MY_MOMENTS', undefined, supporter, extensionId)).toBe(false)
    expect(isSenderAuthorizedForMessage('SUPPORTER_RESTORE', undefined, supporter, extensionId)).toBe(false)
    expect(isSenderAuthorizedForMessage('SUPPORTER_ENTITLEMENT', undefined, frame, extensionId)).toBe(false)
  })

  it('may read, sign in, buy, manage billing and save looks', () => {
    const allowed: BackgroundRequest[] = [
      { type: 'SUPPORTER_ENTITLEMENT' },
      { type: 'SUPPORTER_APPEARANCE' },
      { type: 'SUPPORTER_ACCOUNT', action: 'status' },
      { type: 'SUPPORTER_ACCOUNT', action: 'poll' },
      { type: 'TWITCH_SIGN_IN', action: 'status' },
      { type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'interactive' },
      { type: 'SUPPORTER_BILLING', action: 'checkout' },
      { type: 'SUPPORTER_BILLING', action: 'portal' },
      { type: 'SUPPORTER_COSMETICS', enabled: true, finish: 'glass' },
      { type: 'SUPPORTER_FINISH_INTENT', finish: 'halo' },
      { type: 'SUPPORTER_CHAT_BADGE', action: 'status' },
      { type: 'OPEN_SETTINGS_HOST', section: 'supporter' } as BackgroundRequest,
    ]
    for (const message of allowed) expect(supporterFrameMayRun(message), JSON.stringify(message)).toBe(true)
  })

  it('may not switch accounts, sign out, link or unlink a website or change Seen in chat', () => {
    const refused = [
      { type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'interactive', forceVerify: true },
      { type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere' },
      { type: 'SUPPORTER_ACCOUNT', action: 'start' },
      { type: 'SUPPORTER_ACCOUNT', action: 'cancel' },
      { type: 'SUPPORTER_ACCOUNT', action: 'disconnect' },
      { type: 'SUPPORTER_CHAT_BADGE', action: 'on' },
      { type: 'SUPPORTER_CHAT_BADGE', action: 'off' },
      { type: 'SUPPORTER_RESTORE', action: 'start' },
      { type: 'MY_MOMENTS', action: 'load' },
    ] as BackgroundRequest[]
    for (const message of refused) expect(supporterFrameMayRun(message), JSON.stringify(message)).toBe(false)
  })
})

describe('the framed pages on Firefox', () => {
  // Firefox: the sender id is the add-on id, while pages live at this install's own moz-extension UUID.
  const geckoId = 'streampulse@example.test'
  const firefoxOrigin = 'moz-extension://0d3b9c1e-5a7f-4c2e-9b1d-6e8f2a4c7b10'
  const firefoxFrame = { ...frame, id: geckoId, url: `${firefoxOrigin}/window-frame/index.html#all`, origin: firefoxOrigin }

  it('knows both framed pages by the origin the worker reads from the runtime', () => {
    expect(windowFrameSenderKind(firefoxFrame, geckoId, firefoxOrigin)).toBe('moments')
    expect(windowFrameSenderKind({ ...firefoxFrame, url: `${firefoxOrigin}/window-frame/supporter.html` }, geckoId, firefoxOrigin)).toBe('supporter')
    expect(isSenderAuthorizedForMessage('MY_MOMENTS', undefined, firefoxFrame, geckoId, undefined, undefined, firefoxOrigin)).toBe(true)
  })

  it('still refuses a page at another install\'s origin', () => {
    const elsewhere = 'moz-extension://11111111-2222-4333-8444-555555555555'
    expect(windowFrameSenderKind({ ...firefoxFrame, url: `${elsewhere}/window-frame/index.html`, origin: elsewhere }, geckoId, firefoxOrigin)).toBeNull()
    expect(windowFrameSenderKind(firefoxFrame, geckoId)).toBeNull()
  })

  it('keeps Chrome\'s id origin whatever the runtime names as its own', () => {
    // Chrome may name a per-session address; the framed page still reports the static one.
    expect(windowFrameSenderKind(frame, extensionId, 'chrome-extension://per-session-id')).toBe('moments')
    expect(isWindowFrameSender(frame, extensionId, 'chrome-extension://per-session-id')).toBe(true)
    expect(isWindowFrameSender(firefoxFrame, geckoId, firefoxOrigin)).toBe(true)
  })
})

describe('the framed In chat page (widgets-clip round 2, 7A)', () => {
  const inChat = { ...frame, url: `${own}/window-frame/in-chat.html` }
  const supporter = { ...frame, url: `${own}/window-frame/supporter.html` }
  const content = { id: extensionId, frameId: 0, tab: { url: 'https://www.twitch.tv/xqc' } }
  const optionsPage = { id: extensionId, url: `${own}/options/index.html#supporter`, origin: own }
  // The worker's two checks, in its order (service-worker.ts, isAuthorizedRuntimeSender).
  const workerRuns = (message: BackgroundRequest, sender: typeof frame | typeof content | typeof optionsPage) =>
    isSenderAuthorizedForMessage(message.type, undefined, sender, extensionId) && framedPageMayRun(windowFrameSenderKind(sender, extensionId), message)
  const on = { type: 'SUPPORTER_CHAT_BADGE', action: 'on' } as BackgroundRequest
  const off = { type: 'SUPPORTER_CHAT_BADGE', action: 'off' } as BackgroundRequest
  const status = { type: 'SUPPORTER_CHAT_BADGE', action: 'status' } as BackgroundRequest

  it('is its own sender kind, by its exact path only', () => {
    expect(windowFrameSenderKind(inChat, extensionId)).toBe('in-chat')
    expect(isWindowFrameSender(inChat, extensionId)).toBe(false)
    for (const path of ['/window-frame/in-chat.htm', '/window-frame/In-chat.html', '/window-frame/in-chat.html/', '/in-chat.html', '/window-frame/inchat.html']) {
      expect(windowFrameSenderKind({ ...inChat, url: `${own}${path}` }, extensionId), path).toBeNull()
    }
    expect(windowFrameSenderKind({ ...inChat, frameId: 0 }, extensionId)).toBeNull()
    expect(windowFrameSenderKind({ ...inChat, tab: { url: 'https://example.com/xqc' } }, extensionId)).toBeNull()
    expect(windowFrameSenderKind({ ...inChat, id: 'other' }, extensionId)).toBeNull()
    expect(windowFrameSenderKind({ ...inChat, origin: 'https://www.twitch.tv' }, extensionId)).toBeNull()
  })

  it('passes exactly its own list: membership, Seen in chat and the StreamPulse page', () => {
    expect([...WINDOW_FRAME_IN_CHAT_MESSAGES].sort()).toEqual(['OPEN_SETTINGS_HOST', 'SUPPORTER_CHAT_BADGE', 'SUPPORTER_ENTITLEMENT'])
    for (const type of Object.keys(MESSAGE_SENDER_SCOPE)) {
      expect(isSenderAuthorizedForMessage(type, 'xqc', inChat, extensionId), type).toBe(WINDOW_FRAME_IN_CHAT_MESSAGES.has(type))
    }
  })

  it('may read membership and turn Seen in chat on and off', () => {
    for (const message of [on, off, status, { type: 'SUPPORTER_ENTITLEMENT' }, { type: 'SUPPORTER_ENTITLEMENT', held: true }, { type: 'OPEN_SETTINGS_HOST', section: 'supporter' }] as BackgroundRequest[]) {
      expect(inChatFrameMayRun(message), JSON.stringify(message)).toBe(true)
      expect(workerRuns(message, inChat), JSON.stringify(message)).toBe(true)
    }
  })

  it('may not change the wave, the looks, the account, billing or My Moments', () => {
    const refused = [
      { type: 'SUPPORTER_CHAT_BADGE', action: 'style', wave: 'calm' },
      { type: 'SUPPORTER_COSMETICS', enabled: true, finish: 'glass' },
      { type: 'SUPPORTER_FINISH_INTENT', finish: 'halo' },
      { type: 'SUPPORTER_APPEARANCE' },
      { type: 'SUPPORTER_ACCOUNT', action: 'status' },
      { type: 'SUPPORTER_BILLING', action: 'checkout' },
      { type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'interactive' },
      { type: 'MY_MOMENTS', action: 'load' },
    ] as BackgroundRequest[]
    for (const message of refused) {
      expect(inChatFrameMayRun(message), JSON.stringify(message)).toBe(false)
      expect(workerRuns(message, inChat), JSON.stringify(message)).toBe(false)
    }
  })

  it('the Supporter frame, the My Moments frame and a content script still may not turn Seen in chat on or off', () => {
    for (const message of [on, off]) {
      expect(workerRuns(message, supporter), `supporter ${JSON.stringify(message)}`).toBe(false)
      expect(workerRuns(message, frame), `moments ${JSON.stringify(message)}`).toBe(false)
      expect(workerRuns(message, content), `content ${JSON.stringify(message)}`).toBe(false)
    }
    // The Supporter frame keeps its read; the StreamPulse page itself keeps both.
    expect(workerRuns(status, supporter)).toBe(true)
    expect(workerRuns(on, optionsPage)).toBe(true)
    expect(workerRuns(off, optionsPage)).toBe(true)
  })
})
