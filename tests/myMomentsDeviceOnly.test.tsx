// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { ACCOUNT_INTRO, DEVICE_ONLY_INTRO, HistorySyncCard, LibraryWorkspace, syncOffNotice } from '../src/ui/library/LibraryWorkspace.tsx'
import { renderToStaticMarkup } from 'react-dom/server'
import type { LibraryRepository } from '../src/ui/library/model.ts'
import type { MyMomentsSnapshot } from '../src/shared/myMoments.ts'
import type { BookmarksState } from '../src/shared/myMoments.ts'
import { TWITCH_SIGNIN_ENABLED } from '../src/shared/twitchSignIn.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * Release review 2026-10-09 (A-3): with Sign in with Twitch compiled off,
 * nobody can create a Pulse account, so My Moments never promises one and
 * never offers a button that loops to "sign-ups are not open". Builds with
 * sign-in on keep their account copy unchanged.
 */
function snapshot(bookmarksState: BookmarksState): MyMomentsSnapshot {
  return {
    scope: 'test|device', production: true, bookmarksState, bookmarksAvailable: bookmarksState === 'ready', localNotes: {}, deviceBookmarks: [],
    moments: [], collections: [], preferences: { captureHistory: true, retentionDays: 30 }, membership: 'free',
    storage: { usedBytes: 0, limitBytes: 25 * 1048576, persistence: 'unknown' }, sync: { kind: 'local' },
  }
}

afterEach(() => { document.body.replaceChildren() })

async function render(state: BookmarksState, accountsOpen?: boolean) {
  const repository: LibraryRepository = {
    load: async () => snapshot(state),
    execute: async () => snapshot(state),
    export: async () => '{}',
  }
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(createElement(LibraryWorkspace, { repository, onExport: () => {}, ...(accountsOpen === undefined ? {} : { accountsOpen }) })))
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)) })
  return { host, text: () => host.textContent ?? '', buttons: () => [...host.querySelectorAll('button, a.pl-button')].map(element => element.textContent), cleanup: () => act(() => root.unmount()) }
}

describe('My Moments with sign-in compiled off', () => {
  it('is what every store build ships today', () => {
    expect(TWITCH_SIGNIN_ENABLED).toBe(false)
  })

  it('says saves stay in this browser, promises no accounts, and has no account button and no Retry', async () => {
    const view = await render('not_linked')
    try {
      // The intro says it once; no box repeats it (F4).
      expect(view.text()).toContain(DEVICE_ONLY_INTRO)
      expect(view.host.querySelector('.pulse-section-card')).toBeNull()
      expect(view.text()).not.toContain('Accounts are coming')
      expect(view.text()).not.toMatch(/free Pulse account|Connect account|follow you to any device/)
      expect(view.buttons()).not.toContain('Connect account')
      expect(view.buttons()).not.toContain('Retry')
      expect(view.host.querySelector('a[href="#supporter"]')).toBeNull()
    } finally { view.cleanup() }
  })

  // An account linked before (F15): its intro speaks to the account, still without a sign-up to promise.
  it.each<BookmarksState>(['ready', 'error', 'expired'])('never promises a free account in the %s state', async state => {
    const view = await render(state)
    try {
      expect(view.text()).toContain(ACCOUNT_INTRO)
      expect(view.text()).not.toContain(DEVICE_ONLY_INTRO)
      expect(view.text()).not.toMatch(/free Pulse account/)
    } finally { view.cleanup() }
  })

  it('keeps Retry only where a retry can change something: the unreachable state', async () => {
    const view = await render('error')
    try {
      expect(view.text()).toContain('Could not reach StreamPulse')
      expect(view.buttons()).toContain('Retry')
      expect(view.buttons()).not.toContain('Connect account')
    } finally { view.cleanup() }
  })
})

describe('My Moments with sign-in on (tester and public builds)', () => {
  it('keeps its account copy and Connect account unchanged', async () => {
    const view = await render('not_linked', true)
    try {
      expect(view.text()).toContain('Connect a free Pulse account and new bookmarks follow you to any device.')
      expect(view.text()).not.toContain(DEVICE_ONLY_INTRO)
      expect(view.buttons()).toContain('Connect account')
      // A missing link is not a failure: no Retry beside Connect account.
      expect(view.buttons()).not.toContain('Retry')
    } finally { view.cleanup() }
  })
})

describe('History sync card (history sync builds)', () => {
  it('offers no account while sign-in is compiled off: Saved already says accounts are coming (F15)', () => {
    const html = renderToStaticMarkup(createElement(HistorySyncCard, { sync: { state: 'signed_out' }, busy: false, onChange: () => {} }))
    expect(html).toBe('')
  })

  it('keeps Connect account for a signed-out browser when sign-in is on', () => {
    const html = renderToStaticMarkup(createElement(HistorySyncCard, { sync: { state: 'signed_out' }, busy: false, onChange: () => {}, accountsOpen: true }))
    expect(html).toContain('Connect a free Pulse account to see this history in your other browsers')
    expect(html).toContain('href="#supporter"')
  })

  it('off says the account’s copy may still be there only until the account confirms', () => {
    const card = (sync: Parameters<typeof HistorySyncCard>[0]['sync']) => renderToStaticMarkup(createElement(HistorySyncCard, { sync, busy: false, onChange: () => {} }))
    const waiting = card({ state: 'off', deleting: true })
    expect(waiting).toContain('has not confirmed deleting your account’s copy yet')
    expect(waiting).toContain('role="status"')
    expect(waiting).not.toMatch(/checked=""/)
    expect(card({ state: 'off' })).not.toContain('has not confirmed')
    expect(syncOffNotice({ historySync: { state: 'off', deleting: true } })).toBe('History sync is off on this device, which kept its history. Your account’s copy is not deleted yet.')
    expect(syncOffNotice({ historySync: { state: 'off' } })).toBe('History sync is off. Your account’s copy was deleted; this device kept its history.')
  })
})
