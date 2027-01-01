import { readFileSync } from 'node:fs'
import { uiCatalog } from '../src/shared/uiCatalog.ts'
import type { Translation } from '../src/shared/uiLanguage.ts'
import { describe, expect, it } from 'vitest'
import {
  EXTENSION_LOCALES,
  MANIFEST_TEXT_LIMITS,
  listLocaleFolders,
  manifestEnglishText,
  readLocaleMessages,
  resolveManifestText,
} from '../scripts/lib/manifest-messages.mjs'

/**
 * The store name and summary in every language the package ships
 * (public/_locales, copied to dist/_locales by the build). Chrome, Edge and
 * Firefox show the browser's language and fall back to English.
 */
const LOCALES_DIR = 'public/_locales'
const MANIFESTS = ['manifest.json', 'manifests/cws.json', 'manifests/development.json', 'manifests/edge.json', 'manifests/firefox.json']
const ENGLISH_NAME = 'StreamPulse: Twitch Chat Stats & Top Moments'

const readManifest = (path: string) =>
  JSON.parse(readFileSync(path, 'utf8')) as { name: string; description: string; default_locale?: string; short_name?: string }

describe('extension languages', () => {
  it('ships exactly English, Spanish, Brazilian Portuguese, Japanese and Traditional Chinese', () => {
    expect(listLocaleFolders(LOCALES_DIR)).toEqual([...EXTENSION_LOCALES].sort())
  })

  it('defines the same keys in every language, each within the store limit and naming StreamPulse', () => {
    expect(MANIFEST_TEXT_LIMITS).toEqual({ extName: 45, extDescription: 132 })
    const englishKeys = Object.keys(readLocaleMessages(LOCALES_DIR, 'en')).sort()
    expect(englishKeys).toEqual(Object.keys(MANIFEST_TEXT_LIMITS).sort())
    for (const locale of EXTENSION_LOCALES) {
      const messages = readLocaleMessages(LOCALES_DIR, locale)
      expect(Object.keys(messages).sort(), locale).toEqual(englishKeys)
      for (const [key, limit] of Object.entries(MANIFEST_TEXT_LIMITS)) {
        const text = messages[key]
        expect(typeof text, `${locale} ${key}`).toBe('string')
        expect([...text].length, `${locale} ${key}`).toBeLessThanOrEqual(limit)
        expect(text.trim(), `${locale} ${key}`).toBe(text)
      }
      expect(messages.extName.startsWith('StreamPulse'), locale).toBe(true)
      expect(messages.extDescription, locale).toContain('7TV')
      expect(messages.extDescription, locale).toContain('Pulse')
    }
  })

  it('keeps one translation per language (no copy of English left behind)', () => {
    const english = readLocaleMessages(LOCALES_DIR, 'en')
    for (const locale of EXTENSION_LOCALES.filter((l) => l !== 'en')) {
      const messages = readLocaleMessages(LOCALES_DIR, locale)
      expect(messages.extName, locale).not.toBe(english.extName)
      expect(messages.extDescription, locale).not.toBe(english.extDescription)
    }
  })

  it('names the localized text in every manifest, with English as the default', () => {
    for (const path of MANIFESTS) {
      const manifest = readManifest(path)
      expect(manifest.default_locale, path).toBe('en')
      expect(manifest.name, path).toBe('__MSG_extName__')
      expect(manifest.description, path).toBe('__MSG_extDescription__')
      // The toolbar button keeps the short brand name in every language.
      expect(manifest.short_name, path).toBe('StreamPulse')
      expect(manifestEnglishText(manifest, LOCALES_DIR).name, path).toBe(ENGLISH_NAME)
    }
  })

  it('resolves message references like Chrome (case-insensitive) and refuses undefined ones', () => {
    const messages = { extName: 'Name' }
    expect(resolveManifestText('__MSG_extName__', messages)).toBe('Name')
    expect(resolveManifestText('__MSG_EXTNAME__', messages)).toBe('Name')
    expect(resolveManifestText('Plain text', messages)).toBe('Plain text')
    expect(() => resolveManifestText('__MSG_missing__', messages)).toThrow(/missing/)
  })

  it('keeps the four translated listing drafts in sync with package fields and actual feature names', () => {
    const draft = readFileSync('store/cws/listing-0.3.1-locales.md', 'utf8').replace(/\r\n/g, '\n')
    const blocks = draft.split(/^## /m).slice(1)
    const languages = EXTENSION_LOCALES.filter(l => l !== 'en')
    expect(blocks).toHaveLength(languages.length)
    for (const locale of languages) {
      const block = blocks.find(b => b.split('\n', 1)[0].endsWith('(' + locale + ')'))
      const fields = [...(block ?? '').matchAll(/^```\n([\s\S]*?)\n```$/gm)].map(m => m[1])
      expect(fields, locale).toHaveLength(3)
      const messages = readLocaleMessages(LOCALES_DIR, locale)
      expect(fields.slice(0, 2)).toEqual([messages.extName, messages.extDescription])
      const copy = uiCatalog(locale.replace('_', '-') as Translation)
      // The listing must send readers to the labels the chosen language actually displays.
      const labels = ['Language', 'Top moments', 'My Moments', 'Past streams', 'Clip', 'Catch up', 'Updates & help']
      for (const term of ['7TV', ...labels.map(key => copy[key]), 'https://streampulse.stream/privacy', 'https://streampulse.stream/support']) {
        expect(term, locale).toBeTruthy()
        expect(fields[2], locale).toContain(term)
      }
    }
  })
})
