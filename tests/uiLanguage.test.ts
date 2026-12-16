import { afterEach, describe, expect, it, vi } from 'vitest'
import { uiCatalog } from '../src/shared/uiCatalog.ts'
import { browserLanguage, LANGUAGE_KEY, languagePreference, type Translation } from '../src/shared/uiLanguage.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'
import { ROWS, searchRows, SECTIONS } from '../src/ui/settingsWindow/settingsIndex.ts'
import { t, uiLanguage } from '../src/ui/uiText.ts'
import { subscribeToLanguage } from '../src/ui/useUiLanguage.ts'

afterEach(() => { vi.unstubAllGlobals(); globalThis.__pulseUiText = undefined })

describe('display language', () => {
  it('uses supported browser variants with an English fallback', () => {
    expect(['en-GB', 'ES-mx', 'pt_BR', 'pt-PT', 'ja-JP', 'zh-Hant-TW', 'zh-HK', 'zh-CN', 'zh-Hans', 'fr'].map(browserLanguage))
      .toEqual(['en', 'es', 'pt-BR', 'pt-BR', 'ja', 'zh-TW', 'zh-TW', 'en', 'en', 'en'])
    for (const value of [undefined, null, '', 'auto', 'toString', '__proto__', 'ES', ['ja'], 123]) expect(languagePreference(value)).toBe('auto')
    expect(languagePreference('en')).toBe('en')
    expect(t('Viewers')).toBe('Viewers')
  })

  it('only asks the worker for a known, bundled language with no additional input', () => {
    for (const language of ['es', 'pt-BR', 'ja', 'zh-TW']) {
      const message = { type: 'UI_COPY', language }
      expect(parseBackgroundRequest(message)).toEqual(message)
      expect(parseBackgroundRequest({ ...message, text: 'not accepted' })).toBeNull()
    }
    for (const language of [undefined, null, 'en', 'auto', 'pt', 'zh', 'unknown']) expect(parseBackgroundRequest({ type: 'UI_COPY', language })).toBeNull()
  })

  it('ships the same complete, non-empty settings index and trial disclosures in every catalog', () => {
    const expected = Object.keys(uiCatalog('es')).sort()
    const required = [
      'Browser default', 'Search settings', 'Right now', 'Stream recap', 'Clip', 'Start 14-day trial',
      'Try these looks on Twitch for 14 days in this browser. No card or automatic renewal.', 'No renewal.',
      'Your 14-day trial ended. You can still preview looks here.', 'Try the looks', 'Looks trial ends',
      ...SECTIONS.flatMap(s => [s.name, s.intro, s.pageIntro]),
      ...Object.values(ROWS).flatMap(r => [r.label, 'hint' in r && r.hint]),
    ].filter((value): value is string => !!value && value !== 'GitHub' && value !== 'Discord')
    for (const language of ['es', 'pt-BR', 'ja', 'zh-TW'] as const) {
      const strings = uiCatalog(language)
      expect(Object.keys(strings).sort()).toEqual(expected)
      expect(Object.values(strings).every(value => value.trim() && !/[<>]/.test(value))).toBe(true)
      for (const key of required) expect(strings[key], language + ' / ' + key).toBeTruthy()
      globalThis.__pulseUiText = { language, strings }
      expect(t('A key not yet translated')).toBe('A key not yet translated')
      expect(searchRows(t('Refresh live data automatically'))).toContain('autoUpdate')
      expect(searchRows(t('Language'))[0]).toBe('language')
      expect(searchRows('Language')[0]).toBe('language')
      expect(t('constructor')).toBe('constructor')
    }
    for (const q of ['español', 'brasil', 'english', '日本語', '繁體中文']) expect(searchRows(q)[0]).toBe('language')
  })

  it('shares one watcher, ignores unrelated keys, and handles delayed loads and switching back to English', async () => {
    let value = 'auto'
    const get = vi.fn(async () => ({ [LANGUAGE_KEY]: value }))
    let changed!: (keys: Record<string, object>, area: string) => void
    const removeListener = vi.fn()
    const addListener = vi.fn(fn => { changed = fn })
    vi.stubGlobal('chrome', { i18n: { getUILanguage: () => 'es-AR' }, storage: { sync: { get }, onChanged: { addListener, removeListener } } })
    let resolve!: (value: object) => void
    const slow = new Promise<any>(done => { resolve = done })
    const load = vi.fn((language: Translation) => language === 'es' ? slow : uiCatalog(language))
    const notify = vi.fn()
    const subscribe = subscribeToLanguage(load)
    const one = subscribe(notify)
    const two = subscribe(vi.fn())
    try {
      await vi.waitFor(() => expect(load).toHaveBeenCalledWith('es'))
      expect(addListener).toHaveBeenCalledTimes(1)
      changed({ other: {} }, 'sync')
      changed({ [LANGUAGE_KEY]: {} }, 'local')
      expect(get).toHaveBeenCalledTimes(1)
      value = 'ja'
      changed({ [LANGUAGE_KEY]: {} }, 'sync')
      await vi.waitFor(() => expect(uiLanguage()).toBe('ja'))
      resolve(uiCatalog('es'))
      await slow
      expect(t('Language')).toBe('言語')
      value = 'en'
      changed({ [LANGUAGE_KEY]: {} }, 'sync')
      await vi.waitFor(() => expect(uiLanguage()).toBe('en'))
      expect(load).toHaveBeenCalledTimes(2)
      expect(notify).toHaveBeenCalledTimes(2)
    } finally { one(); two() }
    expect(removeListener).toHaveBeenCalledExactlyOnceWith(changed)
  })
})
