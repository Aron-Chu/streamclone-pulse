import { beforeAll, describe, expect, it, vi } from 'vitest'

// This file is the switch-on build; every other test file runs with it off.
vi.mock('../src/shared/accountSelfService.ts', () => ({
  ACCOUNT_SELF_SERVICE_ENABLED: true,
  ACCOUNT_DELETE_PHRASE: 'delete my account',
}))

import { isSenderAuthorizedForMessage } from '../src/background/pulseBroadcastTargets.ts'
import { EXPORT_MAX_BYTES } from '../src/background/twitchSignIn.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'

const MiB = 1024 * 1024
/** Chrome's own runtime message limit; the page gets the document through one. */
const CHROME_MESSAGE_MAX_BYTES = 64 * MiB

/**
 * Go's encoding/json (json.NewEncoder(w).Encode) escapes <, > and & as six
 * bytes each and ends with a newline; nothing it writes is longer per input
 * byte. This mirrors it for the ASCII fields built below.
 */
function goEncode(value: unknown): string {
  const slash = String.fromCharCode(92)
  return JSON.stringify(value).replace(/[<>&]/g, char => `${slash}u00${char.charCodeAt(0).toString(16).padStart(2, '0')}`) + '\n'
}

/**
 * The largest export the server can write, from the backend's own limits:
 * 5,000 saves per account (MaxPulseBookmarksPerPrincipal) with a 160-byte
 * label and 1,000-byte notes, 1,000 devices (maxExportDevices) with an
 * 80-character label, and 1,000 watched streams (HistoryMaxEntries) with a
 * 160-character title. Every free-text character is one Go escapes. Ids, keys
 * and timestamps take more room than the real ones do.
 */
function worstCaseExport() {
  const at = '2026-12-01T12:00:00.123456789-07:00'
  const id = (n: number) => `${'f'.repeat(56)}${String(n).padStart(8, '0')}`
  const login = 'a'.repeat(25)
  const number = '9'.repeat(20)
  return {
    schemaVersion: 1,
    exportedAt: at,
    account: { id: '33333333-3333-4333-8333-333333333333', email: `${'a'.repeat(64)}@${'b'.repeat(185)}.com`, createdAt: at, verifiedAt: at },
    devices: Array.from({ length: 1000 }, (_, n) => ({ id: id(n), label: '<'.repeat(80), createdAt: at, expiresAt: at, revokedAt: at, lastRefreshedAt: at })),
    devicesTruncated: false,
    bookmarks: Array.from({ length: 5000 }, (_, n) => ({
      id: id(n), login, streamId: number, vodId: number, offsetSeconds: 172_800,
      label: '<'.repeat(160), notes: '<'.repeat(1000), score: 2_147_483_647, source: 'extension', createdAt: at, updatedAt: at,
    })),
    bookmarksTruncated: false,
    historySettings: { syncEnabled: true, retentionDays: 365 },
    history: Array.from({ length: 1000 }, (_, n) => ({
      key: `${login}:${number}:${number}:${id(n)}`, login, streamId: number, vodId: number, offsetSeconds: 172_800,
      title: '<'.repeat(160), jumpedAt: at, expiresAt: at,
    })),
    billing: {
      environment: 'production', status: 'active', accessFrom: at, paidThrough: at, accessUntil: at, supportPeriods: 999,
      subscriptions: Array.from({ length: 10 }, () => ({ status: 'active', cancelAtPeriodEnd: true, cancelAt: at, currentPeriodEnd: at, createdAt: at })),
      cosmetics: { bannerEnabled: true, finish: 'f'.repeat(32), publicBadgeEnabled: true, updatedAt: at },
      chatBadge: { twitchLogin: login, wave: 'w'.repeat(32), consentVersion: 99, consentedAt: at },
    },
  }
}

describe('the export size cap', () => {
  // Tens of megabytes: build and encode it once, before the timed tests.
  let doc: ReturnType<typeof worstCaseExport>
  let encoded: string
  beforeAll(() => { doc = worstCaseExport(); encoded = goEncode(doc) }, 30_000)

  it('fits the largest export the server can write, with room left', () => {
    const wire = new TextEncoder().encode(encoded).byteLength
    // The doc comment on EXPORT_MAX_BYTES quotes this bound.
    expect(wire).toBeLessThan(40 * MiB)
    expect(wire).toBeLessThan(EXPORT_MAX_BYTES)
    // The page gets it re-encoded by the worker (no escapes), then saves it indented.
    const parsed = JSON.parse(encoded) as unknown
    const forPage = new TextEncoder().encode(JSON.stringify(parsed)).byteLength
    const saved = new TextEncoder().encode(JSON.stringify(parsed, null, 2)).byteLength
    expect(forPage).toBeLessThanOrEqual(wire)
    expect(saved).toBeLessThan(CHROME_MESSAGE_MAX_BYTES)
    expect(EXPORT_MAX_BYTES).toBeLessThan(CHROME_MESSAGE_MAX_BYTES)
  })

  it('turns the server\'s own row cap (10,000 saves) into a too-large answer, not a broken file', () => {
    const twice = { ...doc, bookmarks: [...doc.bookmarks, ...doc.bookmarks] }
    expect(new TextEncoder().encode(goEncode(twice)).byteLength).toBeGreaterThan(EXPORT_MAX_BYTES)
  })
})

describe('download and delete messages, switch on', () => {
  const type = 'TWITCH_SIGN_IN'
  it('accepts only the exact shapes', () => {
    expect(parseBackgroundRequest({ type, action: 'export_account' })).toEqual({ type, action: 'export_account' })
    expect(parseBackgroundRequest({ type, action: 'export_account', confirm: false })).toEqual({ type, action: 'export_account' })
    expect(parseBackgroundRequest({ type, action: 'export_account', confirm: true })).toEqual({ type, action: 'export_account', confirm: true })
    expect(parseBackgroundRequest({ type, action: 'delete_account', confirm: 'delete my account' })).toEqual({ type, action: 'delete_account', confirm: 'delete my account' })
    expect(parseBackgroundRequest({ type, action: 'delete_account_check' })).toEqual({ type, action: 'delete_account_check' })
  })

  it('refuses a delete without the exact phrase, and any extra field', () => {
    for (const bad of [
      { type, action: 'delete_account' },
      { type, action: 'delete_account', confirm: true },
      { type, action: 'delete_account', confirm: 'Delete my account' },
      { type, action: 'delete_account', confirm: ' delete my account' },
      { type, action: 'delete_account', confirm: 'delete my account', accountId: 'x' },
      { type, action: 'delete_account_check', confirm: 'delete my account' },
      { type, action: 'export_account', confirm: 'yes' },
      { type, action: 'export_account', url: 'https://example.com/v1/account/export' },
      { type, action: 'export_account', token: 'x' },
    ]) expect(parseBackgroundRequest(bad)).toBeNull()
  })

  it('takes them only from extension pages, never a Twitch tab', () => {
    const id = 'test-extension'
    const page = { id, url: `chrome-extension://${id}/options/index.html` }
    expect(isSenderAuthorizedForMessage(type, undefined, page, id)).toBe(true)
    for (const sender of [
      { id, frameId: 0, tab: { url: 'https://www.twitch.tv/testchannel' } },
      { id, frameId: 0, tab: { url: 'https://id.twitch.tv/oauth2/authorize' } },
      { id: 'other-extension', url: `chrome-extension://${id}/options/index.html` },
    ]) expect(isSenderAuthorizedForMessage(type, undefined, sender, id)).toBe(false)
  })
})
