import { describe, expect, it } from 'vitest'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'

describe('parseBackgroundRequest', () => {
  it('preserves clip stream identity across the background boundary', () => {
    const request = {
      type: 'GET_CLIP', login: 'xqc', streamId: 'stream-1', vodId: '123',
      startedAt: '2026-09-17T12:00:00Z', endedAt: '2026-09-17T14:00:00Z', isLive: false,
    }
    expect(parseBackgroundRequest({ ...request, pageText: 'discard' })).toEqual(request)
  })
  it('accepts known typed messages with valid logins', () => {
    expect(parseBackgroundRequest({ type: 'TRACK', login: 'xQc' })).toEqual({
      type: 'TRACK',
      login: 'xqc',
    })
    expect(parseBackgroundRequest({ type: 'GET_PULSE', login: 'xqc', window: 'full' })).toEqual({
      type: 'GET_PULSE',
      login: 'xqc',
      watch: undefined,
      window: 'full',
      streamId: undefined,
    })
    expect(parseBackgroundRequest({ type: 'GET_PULSE', login: 'xqc', fresh: true })).toMatchObject({ fresh: true })
    expect(parseBackgroundRequest({ type: 'GET_PULSE', login: 'xqc', fresh: 'yes' })).not.toHaveProperty('fresh')
    expect(parseBackgroundRequest({ type: 'HEALTH' })).toEqual({ type: 'HEALTH', force: undefined })
    expect(parseBackgroundRequest({ type: 'HEALTH', force: true })).toEqual({ type: 'HEALTH', force: true })
    expect(parseBackgroundRequest({ type: 'GET_UPDATE_CHECK_CAPABILITY' })).toEqual({ type: 'GET_UPDATE_CHECK_CAPABILITY' })
    expect(parseBackgroundRequest({ type: 'CHECK_FOR_UPDATE' })).toEqual({ type: 'CHECK_FOR_UPDATE' })
    expect(parseBackgroundRequest({ type: 'OPEN_SETTINGS_HOST' })).toEqual({ type: 'OPEN_SETTINGS_HOST' })
    expect(parseBackgroundRequest({ type: 'OPEN_SETTINGS_HOST', section: 'updates' })).toEqual({
      type: 'OPEN_SETTINGS_HOST',
      section: 'updates',
    })
    expect(parseBackgroundRequest({ type: 'OPEN_SETTINGS_HOST', section: 'help' })).toEqual({
      type: 'OPEN_SETTINGS_HOST',
      section: 'help',
    })
    expect(parseBackgroundRequest({ type: 'OPEN_SETTINGS_HOST', section: 'account' })).toEqual({ type: 'OPEN_SETTINGS_HOST', section: 'account' })
    // A place inside a section: Pulse with Background & motion open.
    expect(parseBackgroundRequest({ type: 'OPEN_SETTINGS_HOST', section: 'pulse-background' })).toEqual({ type: 'OPEN_SETTINGS_HOST', section: 'pulse-background' })
    // My Moments on History: the panel toast's View after a moment joined it.
    expect(parseBackgroundRequest({ type: 'OPEN_SETTINGS_HOST', section: 'moments-history' })).toEqual({ type: 'OPEN_SETTINGS_HOST', section: 'moments-history' })
    expect(parseBackgroundRequest({ type: 'OPEN_SETTINGS_HOST', section: 'moments-storage' })).toEqual({ type: 'OPEN_SETTINGS_HOST', section: 'moments-storage' })
    expect(parseBackgroundRequest({ type: 'OPEN_SETTINGS_HOST', section: 'moments-saved' })).toBeNull()
    // D2: community pages are plain links now, so the worker opens none by name.
    expect(parseBackgroundRequest({ type: 'OPEN_COMMUNITY_LINK', link: 'discord' })).toBeNull()
    expect(parseBackgroundRequest({
      type: 'GET_PULSE_VOD',
      vodId: '2806037629',
      streamId: '317150146039',
      window: 'recent',
    })).toEqual({
      type: 'GET_PULSE_VOD',
      vodId: '2806037629',
      streamId: '317150146039',
      window: 'recent',
    })
  })

  it('passes a VOD channel login through, and drops a placeholder instead of refusing the VOD', () => {
    expect(parseBackgroundRequest({ type: 'GET_PULSE_VOD', vodId: '2894307326', login: 'OhnePixel' }))
      .toEqual({ type: 'GET_PULSE_VOD', vodId: '2894307326', streamId: undefined, window: undefined, login: 'ohnepixel' })
    expect(parseBackgroundRequest({ type: 'GET_PULSE_VOD', vodId: '2894307326', login: '__vod__:2894307326' }))
      .toEqual({ type: 'GET_PULSE_VOD', vodId: '2894307326', streamId: undefined, window: undefined })
  })

  it('drops raw page and chat fields from outbound pulse requests', () => {
    expect(parseBackgroundRequest({
      type: 'GET_PULSE',
      login: 'xQc',
      window: 'recent',
      streamId: 'stream-1',
      rawPageHtml: '<main>private</main>',
      chatMessages: [{ text: 'private message' }],
      pageText: 'private page copy',
    })).toEqual({
      type: 'GET_PULSE',
      login: 'xqc',
      watch: undefined,
      window: 'recent',
      streamId: 'stream-1',
    })
  })

  it('rejects non-objects, unknown types, and invalid logins', () => {
    expect(parseBackgroundRequest(null)).toBeNull()
    expect(parseBackgroundRequest('TRACK')).toBeNull()
    expect(parseBackgroundRequest({ type: 'EXPLODE' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'OPEN_OPTIONS' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'OPEN_SETTINGS_HOST', url: 'https://attacker.example' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'OPEN_SETTINGS_HOST', path: '/attacker' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'OPEN_SETTINGS_HOST', section: 'attacker' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'TRACK', login: '../../etc' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'TRACK', login: 'a' })).toBeNull()
  })

  it('validates FETCH_EMOTE_IMAGE url presence (host checks happen in fetch)', () => {
    expect(parseBackgroundRequest({ type: 'FETCH_EMOTE_IMAGE' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'FETCH_EMOTE_IMAGE', url: '  ' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'FETCH_EMOTE_IMAGE', url: 'https://cdn.7tv.app/x.webp' })).toEqual({
      type: 'FETCH_EMOTE_IMAGE',
      url: 'https://cdn.7tv.app/x.webp',
    })
  })

  it('requires stream/vod ids for hint and backfill messages', () => {
    expect(parseBackgroundRequest({ type: 'HINT_VOD', login: 'xqc' })).toBeNull()
    expect(
      parseBackgroundRequest({ type: 'HINT_VOD', login: 'xqc', streamId: '1', vodId: 'v1' }),
    ).toEqual({ type: 'HINT_VOD', login: 'xqc', streamId: '1', vodId: 'v1' })
    expect(parseBackgroundRequest({ type: 'LOAD_MISSED_MOMENTS', login: 'xqc' })).toBeNull()
    expect(
      parseBackgroundRequest({ type: 'LOAD_MISSED_MOMENTS', login: 'xqc', streamId: '1' }),
    ).toEqual({
      type: 'LOAD_MISSED_MOMENTS',
      login: 'xqc',
      streamId: '1',
      vodId: undefined,
      fromOffsetSeconds: undefined,
      toOffsetSeconds: undefined,
    })
  })

  it('requires login binding for always-tracked and backfill status requests', () => {
    expect(parseBackgroundRequest({ type: 'GET_ALWAYS_TRACKED' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'GET_PULSE_BACKFILL_STATUS', jobId: 'job-1' })).toBeNull()
    expect(parseBackgroundRequest({ type: 'GET_ALWAYS_TRACKED', login: 'XQC' })).toEqual({
      type: 'GET_ALWAYS_TRACKED',
      login: 'xqc',
    })
    expect(parseBackgroundRequest({
      type: 'GET_PULSE_BACKFILL_STATUS',
      jobId: 'job-1',
      login: 'XQC',
    })).toEqual({
      type: 'GET_PULSE_BACKFILL_STATUS',
      jobId: 'job-1',
      login: 'xqc',
    })
  })

  it('normalizes optional LIST_BOOKMARKS login and rejects invalid logins', () => {
    expect(parseBackgroundRequest({ type: 'LIST_BOOKMARKS' })).toEqual({
      type: 'LIST_BOOKMARKS',
      login: undefined,
      streamId: undefined,
      vodId: undefined,
    })
    expect(parseBackgroundRequest({ type: 'LIST_BOOKMARKS', login: 'XQC' })).toEqual({
      type: 'LIST_BOOKMARKS',
      login: 'xqc',
      streamId: undefined,
      vodId: undefined,
    })
    expect(parseBackgroundRequest({ type: 'LIST_BOOKMARKS', login: 'a' })).toBeNull()
  })

  it('keeps bookmark sender VOD context separate from list filters', () => {
    expect(parseBackgroundRequest({ type: 'LIST_BOOKMARKS', login: 'xqc', streamId: '123', contextVodId: '987' }))
      .toEqual({ type: 'LIST_BOOKMARKS', login: 'xqc', streamId: '123', vodId: undefined, contextVodId: '987' })
    for (const contextVodId of ['', 'abc', 987, null]) {
      expect(parseBackgroundRequest({ type: 'LIST_BOOKMARKS', contextVodId })).toBeNull()
    }
  })

  it('parses a panel bookmark removal with its channel and stream identity', () => {
    expect(parseBackgroundRequest({ type: 'REMOVE_BOOKMARK', id: 'bk', login: 'XQC', streamId: '123', contextVodId: '987' }))
      .toEqual({ type: 'REMOVE_BOOKMARK', id: 'bk', login: 'xqc', streamId: '123', vodId: undefined, contextVodId: '987' })
    expect(parseBackgroundRequest({ type: 'REMOVE_BOOKMARK', id: 'bk', login: 'xqc', vodId: '987' }))
      .toEqual({ type: 'REMOVE_BOOKMARK', id: 'bk', login: 'xqc', streamId: undefined, vodId: '987' })
    for (const bad of [{ login: 'xqc' }, { id: 'bk' }, { id: 'bk', login: 'a' }, { id: 'a'.repeat(201), login: 'xqc' }, { id: 'bk', login: 'xqc', contextVodId: 'abc' }]) {
      expect(parseBackgroundRequest({ type: 'REMOVE_BOOKMARK', ...bad })).toBeNull()
    }
  })

  it('passes a minute ask with the channel and VOD the panel names, and nothing malformed', () => {
    expect(parseBackgroundRequest({ type: 'MOMENT_MINUTE', streamId: '321911879770', offsetSeconds: 754 }))
      .toEqual({ type: 'MOMENT_MINUTE', streamId: '321911879770', offsetSeconds: 754 })
    expect(parseBackgroundRequest({ type: 'MOMENT_MINUTE', streamId: '321911879770', offsetSeconds: 754, login: 'XQC', contextVodId: '2806037629' }))
      .toEqual({ type: 'MOMENT_MINUTE', streamId: '321911879770', offsetSeconds: 754, login: 'xqc', contextVodId: '2806037629' })
    for (const bad of [{ login: 'not valid' }, { login: 7 }, { login: 'xqc', contextVodId: 'abc' }, { contextVodId: 2806037629 }, { streamId: 'abc' }, { offsetSeconds: 7.5 }]) {
      expect(parseBackgroundRequest({ type: 'MOMENT_MINUTE', streamId: '321911879770', offsetSeconds: 754, ...bad })).toBeNull()
    }
  })

  it('keeps the removed id an Undo save names, and nothing malformed', () => {
    const bookmark = { login: 'xqc', streamId: '123', offsetSeconds: 120, source: 'extension' }
    expect(parseBackgroundRequest({ type: 'SAVE_BOOKMARK', bookmark, restoreOf: 'bk' })).toMatchObject({ type: 'SAVE_BOOKMARK', restoreOf: 'bk' })
    expect(parseBackgroundRequest({ type: 'SAVE_BOOKMARK', bookmark })).not.toHaveProperty('restoreOf')
    for (const restoreOf of ['', 7, 'a'.repeat(201)]) {
      expect(parseBackgroundRequest({ type: 'SAVE_BOOKMARK', bookmark, restoreOf })).toBeNull()
    }
  })

  it('accepts a numeric sender VOD id on LIST_PAST_VODS and rejects anything else (LIFE-4)', () => {
    expect(parseBackgroundRequest({ type: 'LIST_PAST_VODS', login: 'XQC', liveStreamId: 's1', isLive: true, contextVodId: '987' }))
      .toEqual({ type: 'LIST_PAST_VODS', login: 'xqc', liveStreamId: 's1', isLive: true, contextVodId: '987' })
    expect(parseBackgroundRequest({ type: 'LIST_PAST_VODS', login: 'xqc' }))
      .toEqual({ type: 'LIST_PAST_VODS', login: 'xqc', liveStreamId: undefined, isLive: undefined })
    for (const contextVodId of ['', 'abc', 987, null]) {
      expect(parseBackgroundRequest({ type: 'LIST_PAST_VODS', login: 'xqc', contextVodId })).toBeNull()
    }
  })

  it('accepts APPEND_PULSE_DEBUG and CLEAR_PULSE_DEBUG_LOG', () => {
    expect(parseBackgroundRequest({ type: 'CLEAR_PULSE_DEBUG_LOG' })).toEqual({
      type: 'CLEAR_PULSE_DEBUG_LOG',
    })
    expect(parseBackgroundRequest({ type: 'APPEND_PULSE_DEBUG' })).toBeNull()
    expect(
      parseBackgroundRequest({
        type: 'APPEND_PULSE_DEBUG',
        entry: { ts: 1, step: 'ui.coverage', message: 'hi', level: 'info' },
      }),
    ).toEqual({
      type: 'APPEND_PULSE_DEBUG',
      entry: { ts: 1, step: 'ui.coverage', message: 'hi', level: 'info' },
    })
  })

  it('accepts REPORT_EXTENSION_DIAGNOSTIC without trusting payload surface/release', () => {
    expect(
      parseBackgroundRequest({
        type: 'REPORT_EXTENSION_DIAGNOSTIC',
        feature: 'overlay',
        event: 'render_error',
        error: 'type_error',
        surface: 'popup',
        release: 'evil@9.9.9',
        frames: [{ bundle: 'content/twitch.js', line: 1, column: 2 }],
      }),
    ).toEqual({
      type: 'REPORT_EXTENSION_DIAGNOSTIC',
      feature: 'overlay',
      event: 'render_error',
      error: 'type_error',
      frames: [{ bundle: 'content/twitch.js', line: 1, column: 2 }],
    })
  })

  it('accepts only the exact TWITCH_SIGN_IN shapes', () => {
    expect(parseBackgroundRequest({ type: 'TWITCH_SIGN_IN', action: 'status' })).toEqual({ type: 'TWITCH_SIGN_IN', action: 'status' })
    expect(parseBackgroundRequest({ type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'interactive' })).toEqual({ type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'interactive' })
    expect(parseBackgroundRequest({ type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'silent', forceVerify: false })).toEqual({ type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'silent' })
    expect(parseBackgroundRequest({ type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'interactive', forceVerify: true })).toEqual({ type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'interactive', forceVerify: true })
    // Choosing another account always needs the window.
    expect(parseBackgroundRequest({ type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'silent', forceVerify: true })).toBeNull()
    for (const bad of [
      { type: 'TWITCH_SIGN_IN' },
      { type: 'TWITCH_SIGN_IN', action: 'sign_in' },
      { type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'popup' },
      { type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'interactive', forceVerify: 'yes' },
      { type: 'TWITCH_SIGN_IN', action: 'status', mode: 'silent' },
      { type: 'TWITCH_SIGN_IN', action: 'sign_out' },
      ...['url', 'authorizeUrl', 'redirectUri', 'surface', 'idToken', 'flowSecret', 'token'].map(field => ({ type: 'TWITCH_SIGN_IN', action: 'sign_in', mode: 'interactive', [field]: 'attacker' })),
    ]) expect(parseBackgroundRequest(bad)).toBeNull()
  })

  it('download and delete stay unknown in a build without the switch', () => {
    for (const message of [
      { type: 'TWITCH_SIGN_IN', action: 'export_account' },
      { type: 'TWITCH_SIGN_IN', action: 'export_account', confirm: true },
      { type: 'TWITCH_SIGN_IN', action: 'delete_account', confirm: 'delete my account' },
      { type: 'TWITCH_SIGN_IN', action: 'delete_account_check' },
    ]) expect(parseBackgroundRequest(message)).toBeNull()
  })

  it('accepts only the exact Sign out everywhere shapes', () => {
    expect(parseBackgroundRequest({ type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere' })).toEqual({ type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere' })
    expect(parseBackgroundRequest({ type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere', confirm: false })).toEqual({ type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere' })
    expect(parseBackgroundRequest({ type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere', confirm: true })).toEqual({ type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere', confirm: true })
    for (const bad of [
      { type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere', confirm: 'yes' },
      { type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere', mode: 'interactive' },
      ...['accountId', 'token', 'url', 'path'].map(field => ({ type: 'TWITCH_SIGN_IN', action: 'sign_out_everywhere', [field]: 'attacker' })),
    ]) expect(parseBackgroundRequest(bad)).toBeNull()
  })
  it('passes a page answering the change signal as a held membership read, and nothing else', () => {
    for (const type of ['SUPPORTER_ENTITLEMENT', 'SUPPORTER_APPEARANCE'] as const) {
      expect(parseBackgroundRequest({ type })).toEqual({ type })
      expect(parseBackgroundRequest({ type, held: true })).toEqual({ type, held: true })
      for (const bad of [{ type, held: false }, { type, held: 'yes' }, { type, held: true, fresh: true }, { type, fresh: true }]) expect(parseBackgroundRequest(bad)).toBeNull()
    }
  })
})
